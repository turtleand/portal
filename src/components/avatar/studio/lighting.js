import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

export function environment(bytes) {
  const { data, width, height, type } = new HDRLoader().parse(bytes);
  const env = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, type);
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.colorSpace = THREE.LinearSRGBColorSpace;
  env.minFilter = env.magFilter = THREE.LinearFilter;
  env.generateMipmaps = false;
  env.flipY = true;
  env.needsUpdate = true;
  return env;
}

const vertexShader = /* glsl */ `
  varying vec2 st;
  void main(){
    st=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;

function pass(fragmentShader, uniforms) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader: 'varying vec2 st;\n' + fragmentShader,
    uniforms,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  return scene;
}

// A small linear HDR bloom chain. Only the high end of the light response
// contributes. Keep the soft glints on the irises and engraved traces sharp.
export function finish(renderer, { transparent = false } = {}) {
  const supportsHDR = renderer.extensions.has('EXT_color_buffer_float');
  const type = supportsHDR ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const beauty = new THREE.WebGLRenderTarget(1, 1, { type, samples: 4 });
  const horizontal = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const vertical = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const deltaX = { value: new THREE.Vector2() },
    deltaY = { value: new THREE.Vector2() };
  const exposure = { value: 1 },
    bloom = { value: 0.22 };
  const liveTexel = { value: new THREE.Vector2() };
  const fragment = /* glsl */ `
    uniform sampler2D inputMap;
    uniform vec2 delta;
    uniform float cutoff;
    vec3 tap(vec2 xy){
      vec3 c=texture2D(inputMap,xy).rgb;
      float brightness=max(c.r,max(c.g,c.b));
      return min(c,vec3(4.0))*smoothstep(cutoff-.13,cutoff+.17,brightness);
    }
    void main(){
      vec3 color=tap(st)*.202;
      for(int i=1;i<=6;i++){
        float u=float(i);
        color+=(tap(st+delta*u)+tap(st-delta*u))*.2*exp(-.124*u*u);
      }
      gl_FragColor=vec4(color,1.);
    }
  `;
  const a = pass(fragment, {
    inputMap: { value: beauty.texture },
    delta: deltaX,
    cutoff: { value: supportsHDR ? 0.736 : 0.64 },
  });
  const b = pass(fragment, { inputMap: { value: horizontal.texture }, delta: deltaY, cutoff: { value: -1 } });
  // For a straight-alpha filmstrip canvas, separate MSAA coverage from
  // radiance before tone mapping. The opaque gallery keeps its normal path.
  const sample = transparent
    ? `vec4 covered=texture2D(imageMap,st);
      if(covered.a<=0.) { gl_FragColor=vec4(0.); return; }
      vec3 c=covered.rgb/covered.a;`
    : 'vec3 c=texture2D(imageMap,st).rgb;';
  const compose = pass(
    THREE.ShaderChunk.tonemapping_pars_fragment +
      /* glsl */ `
    uniform sampler2D imageMap, veil;
    uniform float bloom;
    uniform vec2 liveTexel;
    // One directional reconstruction on contrasting edges when the live
    // buffer runs at one sample. Leave fine low-contrast markings alone.
    float lightness(vec3 c) { return sqrt(dot(max(c,vec3(0.)), vec3(.24,.68,.08))); }
    vec3 smoothEdge(vec3 center){
      vec2 dx=vec2(liveTexel.x,0.),dy=vec2(0.,liveTexel.y);
      vec3 n=texture2D(imageMap,st+dy).rgb, s=texture2D(imageMap,st-dy).rgb;
      vec3 e=texture2D(imageMap,st+dx).rgb, w=texture2D(imageMap,st-dx).rgb;
      vec2 along=vec2(lightness(n)-lightness(s),lightness(w)-lightness(e));
      float strength=length(along);
      if(strength<.08) return center;
      vec2 offset=along*liveTexel*(.916/strength);
      vec3 pair=(texture2D(imageMap,st-offset).rgb+texture2D(imageMap,st+offset).rgb)*.5;
      vec3 aa=mix(pair,(n+s+e+w)*.25,.29);
      return mix(center,aa,.61*smoothstep(.08,.334,strength));
    }
    void main(){
      ${sample}
      if(liveTexel.x>0.) c=smoothEdge(c);
      c+=texture2D(veil,st).rgb*bloom;
      vec3 graded=mix(NeutralToneMapping(c),ACESFilmicToneMapping(c*.879),.51);
      gl_FragColor=vec4(graded,${transparent ? 'covered.a' : '1.'});
      #include <colorspace_fragment>
      float d=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      gl_FragColor.rgb+=(d-.5)/255.;
    }
  `,
    {
      imageMap: { value: beauty.texture },
      veil: { value: vertical.texture },
      toneMappingExposure: exposure,
      liveTexel,
      bloom,
    },
  );
  function render(target, scene, view) {
    renderer.setRenderTarget(target);
    renderer.clear();
    if (target === beauty && draw.prepareModel) {
      // Queue all new shaders before the first mesh asks for a linked
      // program. Use the HDR target so the compiled color space matches.
      draw.prepareModel = false;
      renderer.compile(scene, view);
    }
    renderer.render(scene, view);
  }
  function draw(scene, view, rect, night, width, detailed = true, height = rect[3]) {
    const [x, y, w, h] = rect;
    const samples = detailed ? 4 : 0;
    if (beauty.samples !== samples) {
      beauty.dispose();
      beauty.samples = samples;
    }
    beauty.setSize(width, height);
    liveTexel.value.set(detailed ? 0 : 1 / width, detailed ? 0 : 1 / height);
    horizontal.setSize(Math.ceil(width / 3), Math.ceil(height / 3));
    vertical.setSize(horizontal.width, horizontal.height);
    const separation = Math.min(w, h) * 0.0042;
    deltaX.value.set(separation / w, 0);
    deltaY.value.set(0, separation / h);
    exposure.value = night ? 0.956 : 1;
    bloom.value = night ? 0.406 : 0.224;
    renderer.setScissorTest(false);
    render(beauty, scene, view);
    render(horizontal, a, camera);
    render(vertical, b, camera);
    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.render(compose, camera);
  }
  draw.release = () => {
    beauty.dispose();
    horizontal.dispose();
    vertical.dispose();
  };
  return draw;
}

export function stageLighting(scene, env, { transparent = false } = {}) {
  scene.environment = env;
  const night = { value: 0 },
    signal = { value: 0 },
    boots = { value: 0 };
  const backdrop = pass(
    /* glsl */ `
    uniform float night, signal;
    void main() {
      vec2 p=st-.5;
      float pool=exp(-3.1*dot(p,p));
      float top=exp(-6.8*dot(p+vec2(.17,-.25),p+vec2(.17,-.25)));
      float horizon=exp(-11.*pow(abs(st.y-.245),2.));
      vec3 c=mix(vec3(.006,.013,.017),vec3(.0018,.0031,.009),night);
      c+=top*mix(vec3(.026,.042,.037),vec3(.01,.016,.043),night);
      c+=horizon*pool*mix(vec3(.048,.066,.054),vec3(.011,.028,.041),night);
      c+=signal*pool*vec3(.004,.012,.009);
      c*=.77+.23*smoothstep(0.,.32,st.y);
      gl_FragColor=vec4(c,1.);
    }
  `,
    { night, signal },
  ).children[0];
  backdrop.renderOrder = -50;
  if (!transparent) scene.add(backdrop);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 16),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { night, signal, boots },
      vertexShader: /* glsl */ `
      varying vec2 world;
      void main() {
        world=(modelMatrix*vec4(position,1.)).xz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      varying vec2 world;
      uniform float night,signal,boots;
      float ellipse(vec2 center,vec2 size){
        vec2 p=(world-center)/size;
        return exp(-dot(p,p));
      }
      void main(){
        vec2 p=abs(world-vec2(0.,.11));
        float shade=.68*ellipse(vec2(-.04,-.14),vec2(1.32,1.59));
        shade+=.29*ellipse(vec2(.31,-.29),vec2(1.58,1.96));
        vec2 foot=p-vec2(.77,.835);
        float contact=exp(-dot(foot,foot)*11.);
        shade+=min(1.,contact*1.37);
        float a=clamp(shade,0.,.969);
        vec2 spill=foot-vec2(.326,.032);
        float reflection=exp(-dot(spill*vec2(.71,1.),spill)*19.);
        vec3 c=vec3(.0011,.0027,.0031)+vec3(.012,.157,.15)*boots*reflection*(.167+night*.337+signal*.527);
        gl_FragColor=vec4(c,a);
      }
    `,
    }),
  );
  floor.rotation.x = -Math.PI * 0.5;
  floor.position.y = -0.003;
  if (!transparent) scene.add(floor);
  const sun = new THREE.DirectionalLight(0xffeed2, 2.2);
  sun.position.set(-0.3, 4.15, 3.95);
  sun.target.position.set(0, 0.91, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {
    left: -2.29,
    right: 2.29,
    bottom: -2.29,
    top: 2.29,
    near: 0.95,
    far: 9.5,
  });
  sun.shadow.normalBias = 0.009;
  sun.shadow.bias = -0.00048;
  sun.shadow.radius = 4;
  const rim = new THREE.DirectionalLight(0xaaf1fd, 2.26);
  rim.position.set(-1.42, 2.04, -3.63);
  const edge = new THREE.DirectionalLight(0xffc484, 1.2);
  edge.position.set(4.76, 1.96, -0.4);
  const fill = new THREE.HemisphereLight(0xd4dfff, 0xefbc86, 0.31);
  const bounce = new THREE.PointLight(0x1ff8e3, 0.14, 1.37, 1.8);
  bounce.position.set(-1.091, 0.49, -0.038);
  scene.add(sun, sun.target, rim, edge, fill, bounce);
  function illuminate(dark, intensity, progress, shadows = true) {
    // On a slow live view retain the baked contact shading and floor
    // shadows, leaving out the three additional moving depth passes.
    sun.castShadow = shadows;
    night.value = dark ? 1 : 0;
    boots.value = progress >= 4 ? 1 : 0;
    signal.value = intensity;
    scene.environmentIntensity = dark ? 0.291 : 0.53;
    sun.intensity = dark ? 1.13 : 1.62;
    sun.color.set(dark ? 0xb8dafa : 0xffedd5);
    rim.intensity = (dark ? 3.28 : 1.52) + 0.27 * intensity;
    edge.intensity = dark ? 1.74 : 0.922;
    fill.intensity = dark ? 0.177 : 0.334;
    bounce.intensity = progress ? (dark ? 0.169 : 0.071) + intensity * 0.54 : 0;
    bounce.color.set(progress === 1 ? 0x54ff8c : 0x1ff8e3);
  }
  illuminate.release = () => {
    sun.shadow.dispose();
    sun.shadow.map = null;
  };
  return illuminate;
}

// Give only screens and lenses a local coordinate system. The hardware is
// batched by material in the GLB. Reconstruct its dial axes at rest so that
// a sweep stays on the glass when the head turns or the shell rises.
function instruments(model) {
  const head = model.getObjectByName('HeadRig');
  const screen = head.children.find((n) => n.material?.name === 'screen');
  const center = new THREE.Vector3();
  if (screen) {
    screen.geometry.computeBoundingBox();
    screen.geometry.boundingBox.getCenter(center).applyMatrix4(screen.matrix).add(head.position);
    // The inset display on the later headset extends below the circular dial.
    center.z = 1.493;
  }
  const id = head.parent.userData.avatarId;
  const terminal = id === 'tech-nomad' || id === 'network-visitor';
  const p = new THREE.Vector3();
  return (node) => {
    const geo = node.geometry,
      positions = geo.getAttribute('position');
    const out = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3);
    for (let i = 0; i < positions.count; i++) {
      p.fromBufferAttribute(positions, i).applyMatrix4(node.matrix).add(node.parent.position);
      if (node.parent === head) {
        p.sub(center);
        out.setXYZ(i, 0.431 * p.x + 0.902 * p.z, p.y, 3);
      } else if (node.parent.name === 'ShellRig') {
        if (p.z > 0.987 && p.x < -0.65 && p.y > 0.7) {
          out.setXYZ(i, 0.717 * (p.x + 0.813) + 0.697 * (p.z - 1.133), p.y - 0.821, 5);
        } else out.setXYZ(i, p.z, p.y, 1);
      } else if (terminal) {
        out.setXYZ(i, 0.644 * (p.x + 1.005) + 0.765 * (p.z - 1.109), p.y - 0.417, 2);
      } else {
        out.setXYZ(i, p.z, p.y, 4);
      }
    }
    geo.setAttribute('instrument', out);
  };
}

// Illuminate the original symbols. A charge crosses the underside, the
// terminal reads left to right, the uplink radiates outward, the pistons
// energize in sequence and the compass makes one clockwise sweep.
const dialShader = /* glsl */ `
  vec2 q=dial.xy;
  float t=sweep*.34542;
  float phase;
  float flash;
  if(dial.z<1.5) {
    phase=abs(q.x+.06)-.957*t;
    flash=exp(-phase*phase*114.);
  } else if(dial.z<2.5) {
    phase=q.x+.193-.463*t+.12*q.y;
    flash=exp(-phase*phase*1060.);
    flash+=.42*exp(-pow(abs((q.y+.172-.19*t)*31.),2.));
  } else if(dial.z<3.5) {
    phase=length(q+vec2(0.,.018))-.294*t+.035;
    flash=exp(-phase*phase*1830.)+.716*exp(-pow(abs((phase+.158)*41.),2.));
  } else if(dial.z<4.5) {
    phase=q.y-.05-.652*t+.09*q.x;
    flash=exp(-phase*phase*183.);
  } else {
    float angle=6.283185*smoothstep(0.,1.23,t);
    float ray=dot(vec2(sin(angle),cos(angle)),q/max(length(q),.0001));
    flash=smoothstep(.827,1.,ray)*smoothstep(.002,.045,length(q));
    flash+=.86*exp(-pow(abs((length(q)-.30*(t-.921))*52.),2.));
  }
  float peak=energy*flash;
  totalEmissiveRadiance *= .93+.082*cos(clock*1.57)+energy*(.174+band*1.14)+1.68*peak;
  totalEmissiveRadiance += vec3(.26,1.,.89)*peak*.254;
`;

// Texture decodes can finish in different orders and model-viewer clones
// materials. Resolve coincident samples along the eyelids and scute edges
// in the same order in the review, filmstrip and interactive gallery.
const surfaceOrder = ['eyes', 'throat', 'skin', 'face', 'scutes'];

// Use the model's actual eye map and surface emission masks. The GLB stays
// self-contained when viewed in a renderer without these interactive passes.
export function responses(model, direction) {
  model.updateMatrixWorld(true);
  const project = instruments(model);
  const gaze = { value: new THREE.Vector2() },
    clock = { value: 0 },
    energy = { value: 0 },
    sweep = { value: -1 };
  const origin = { value: new THREE.Vector3() };
  const tint = { value: new THREE.Color([0xffbc67, 0x94edc4, 0x77deff][direction]) };
  const materials = new Set();
  // All character surfaces are opaque. Three shares its depth material
  // across draws. Sampling albedo there would retain a disposed ImageBitmap
  // when a newly selected model begins its shadow pass.
  function opaqueShadow(renderer, object, camera, shadowCamera, geometry, depthMaterial) {
    depthMaterial.map = null;
  }
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = node.receiveShadow = true;
    node.onBeforeShadow = opaqueShadow;
    const m = node.material;
    node.renderOrder = 1 + surfaceOrder.indexOf(m.name);
    const jewel = ['light', 'underlight', 'map', 'screen'].includes(m.name);
    if (jewel) project(node);
    if (materials.has(m)) return;
    materials.add(m);
    const eye = m.name === 'eyes',
      shell = m.name === 'scutes';
    const organic = ['skin', 'face', 'throat'].includes(m.name);
    const hard = ['metal', 'brass', 'chrome', 'rim', 'housing'].includes(m.name);
    if (!eye && !shell && !jewel && !organic && !hard) return;
    // Three keys the map, vertex and lighting features itself. Only the
    // injected shader code differs here. Share it across matching finishes.
    const effect = eye ? 'iris' : shell ? 'shell' : jewel ? 'instrument' : hard ? 'metal' : 'skin';
    m.customProgramCacheKey = () => 'studio-' + effect;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { gaze, clock, energy, sweep, origin, tint });
      s.vertexShader =
        'varying vec3 studioPoint;\n' +
        s.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nstudioPoint=(modelMatrix*vec4(transformed,1.)).xyz;',
        );
      s.fragmentShader =
        'varying vec3 studioPoint;\nuniform vec3 origin,tint;\nuniform vec2 gaze;\nuniform float clock,energy,sweep;\n' +
        s.fragmentShader;
      s.fragmentShader = s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        float radius=distance(studioPoint,origin);
        float front=radius-sweep;
        float narrow=exp(-163.*front*front);
        float band=narrow+.183*exp(-18.*front*front)+.22*exp(-180.*(front+.296)*(front+.296));
      `,
      );
      if (eye) {
        s.fragmentShader = s.fragmentShader.replace(
          '#include <map_fragment>',
          /* glsl */ `
            vec2 uvEye=clamp(vMapUv-gaze,vec2(.008),vec2(.992));
            diffuseColor*=texture2D(map,uvEye);
            vec2 iris=(uvEye-.5)*vec2(3.18,-2.545);
            vec2 sun=iris-vec2(.51-.25*sweep,-.737);
            float sparkle=exp(-dot(sun*vec2(6.,15.),sun*vec2(6.,15.)));
            totalEmissiveRadiance+=sparkle*energy*vec3(.538,.418,.254);
          `,
        );
      }
      if (shell)
        s.fragmentShader = s.fragmentShader.replace(
          '#include <lights_physical_fragment>',
          /* glsl */ `
        float breath=.949+.095*sin(3.14159*clock*.5-studioPoint.z*4.+studioPoint.x*2.);
        totalEmissiveRadiance*=breath+energy*(.625+band*4.08);
        totalEmissiveRadiance+=tint*energy*band*.551;
        #include <lights_physical_fragment>
      `,
        );
      if (jewel) {
        s.vertexShader =
          'attribute vec3 instrument; varying vec3 dial;\n' +
          s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ndial=instrument;');
        s.fragmentShader = 'varying vec3 dial;\n' + s.fragmentShader;
        s.fragmentShader = s.fragmentShader.replace(
          '#include <lights_physical_fragment>',
          dialShader + '\n#include <lights_physical_fragment>',
        );
      }
      if (hard)
        s.fragmentShader = s.fragmentShader.replace(
          '#include <opaque_fragment>',
          /* glsl */ `
        outgoingLight+=tint*energy*band*.257;
        float lift=studioPoint.y-.97+.82*sweep*.34542;
        float brushed=exp(-lift*lift*349.)*smoothstep(.79,.972,abs(studioPoint.x));
        outgoingLight+=vec3(.193,.57,.604)*energy*brushed*(1.-smoothstep(.69,.82,studioPoint.y));
        #include <opaque_fragment>
      `,
        );
      if (organic)
        s.fragmentShader = s.fragmentShader.replace(
          '#include <opaque_fragment>',
          /* glsl */ `
        float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.7);
        vec3 bounce=vec3(.994,.608,.162)*rim*(.103+.061*energy);
        bounce+=vec3(.283,.107,.034)*energy*exp(-radius*radius*4.3);
        outgoingLight += bounce*sqrt(max(vec3(0.),diffuseColor.rgb));
        #include <opaque_fragment>
      `,
        );
    };
  });
  return (dx, dy, t, power, age, contact) => {
    gaze.value.set(dx * 0.042, dy * 0.031);
    clock.value = t;
    energy.value = power;
    origin.value.copy(contact);
    sweep.value = power ? age * 2.895 : -1;
  };
}
