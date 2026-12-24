// Loaded on the first 3D request. Compose the model-viewer features used by
// Portal against the same Three instance as the studio's rendering passes.
import { AnimationMixin } from '@google/model-viewer/lib/features/animation.js';
import { ControlsMixin } from '@google/model-viewer/lib/features/controls.js';
import { EnvironmentMixin } from '@google/model-viewer/lib/features/environment.js';
import { LoadingMixin } from '@google/model-viewer/lib/features/loading.js';
import { SceneGraphMixin } from '@google/model-viewer/lib/features/scene-graph.js';
import { StagingMixin } from '@google/model-viewer/lib/features/staging.js';
import ModelViewerElementBase from '@google/model-viewer/lib/model-viewer-base.js';
import {
  MathUtils,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { closeUps, frameCamera, presets } from './studio/camera.js';
import { reactions } from './studio/character.js';
import { finish, stageLighting } from './studio/lighting.js';

const Base = SceneGraphMixin(
  StagingMixin(EnvironmentMixin(ControlsMixin(LoadingMixin(AnimationMixin(ModelViewerElementBase))))),
);
const { clamp, radToDeg, smoothstep, euclideanModulo } = MathUtils;
const WILDWOOD = 1;
const REACTION_MS = 1950;

// An effect composer runs inside model-viewer's single WebGL context and
// visibility scheduler. Render only while a frame is actually changing.
class WildwoodStage {
  camera = new PerspectiveCamera(14, 1, 0.1, 55);
  viewport = new Vector4();
  ray = new Raycaster();
  pointer = new Vector2();
  hit = { area: 'shell', point: new Vector3(-1, 0.95, 0.1) };
  orbit = { ...presets.body };
  goal = presets.body;
  night = false;
  signal = -Infinity;
  settle = 0;
  reduced = false;
  retiring = new Set();

  setRenderer(renderer) {
    this.renderer = renderer;
    this.draw = finish(renderer);
  }

  setMainCamera(camera) {
    this.controls = camera;
  }

  setMainScene(scene) {
    this.scene = scene;
    this.lighting = stageLighting(scene, scene.environment);
  }

  // The viewport includes model-viewer's live resolution scale. Size the
  // intermediate textures from that viewport at draw time.
  setSize() {}

  beforeRender() {
    if (!this.settle) return;
    if (performance.now() >= this.settle) this.settle = 0;
    this.scene.queueRender();
  }

  setReducedMotion(reduced) {
    this.reduced = reduced;
    this.signal = -Infinity;
    this.settle = 0;
    this.press = null;
    this.pointer.set(0, 0);
    this.request();
  }

  reset() {
    if (this.model) {
      // Keep the outgoing material references through the next first draw.
      // Three can then reuse matching shaders instead of deleting their last
      // reference and synchronously recompiling them at every transition.
      this.model.traverse((node) => {
        if (node.isMesh) this.retiring.add(node.material);
      });
    }
    this.model = this.rig = this.press = null;
    this.failed = false;
    this.signal = -Infinity;
    this.settle = 0;
    this.pointer.set(0, 0);
  }

  retireMaterials() {
    for (const material of this.retiring) material.dispose();
    this.retiring.clear();
  }

  release() {
    this.reset();
    this.retireMaterials();
    this.draw.release();
    this.lighting.release();
  }

  snapshot() {
    // An idle model can return to full resolution while the global motion
    // scale is still reduced. Capture exactly the last presented viewport.
    const source = this.renderer.domElement;
    const [x, y, width, height] = this.viewport.toArray();
    let canvas = source;
    if (source.width !== width || source.height !== height) {
      canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas
        .getContext('2d')
        .drawImage(source, x, source.height - y - height, width, height, 0, 0, width, height);
    }
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  request(duration = 0) {
    this.settle = Math.max(this.settle, performance.now() + duration);
    this.scene.queueRender();
  }

  frame(index, view, night, immediate) {
    this.index = index;
    this.goal = view === 'detail' ? closeUps[index] : presets[view];
    this.night = night;
    this.pointer.set(0, 0);
    this.signal = -Infinity;
    if (immediate || this.reduced) Object.assign(this.orbit, this.goal);
    this.request(immediate || this.reduced ? 0 : 850);
    if (view === 'detail' && !immediate && !this.reduced) {
      this.hit.point.set(this.goal.x, this.goal.y, this.goal.z);
      this.hit.area = index === 0 || index === 3 ? 'face' : 'shell';
      this.signal = performance.now() + 334;
      this.request(334 + REACTION_MS);
    }
  }

  surface(x, y) {
    if (!this.model) return null;
    this.ray.setFromCamera(this.scene.getNDC(x, y), this.camera);
    return this.ray.intersectObject(this.model, true)[0];
  }

  react(x, y) {
    if (!this.model || this.reduced) return;
    const contact = x == null ? null : this.surface(x, y);
    if (x != null && !contact) return;
    if (contact) this.hit.point.copy(contact.point);
    else this.hit.point.set(this.goal.x, this.goal.y, this.goal.z);
    const joint = contact?.object.parent.name;
    this.hit.area = joint === 'HeadRig' ? 'face' : joint === 'TailRig' ? 'tail' : 'shell';
    this.signal = performance.now();
    this.request(REACTION_MS);
    this.scene.element.dispatchEvent(
      new CustomEvent('avatar-reaction', { detail: { duration: REACTION_MS } }),
    );
  }

  look(event) {
    if (!this.model || this.reduced) return;
    if (event) this.pointer.copy(this.scene.getNDC(event.clientX, event.clientY));
    else this.pointer.set(0, 0);
    this.request(590);
  }

  render(delta) {
    const element = this.scene.element;
    if (this.failed || !element.src) return;
    try {
      this.renderFrame(delta);
    } catch {
      // Keep a failed asset or graphics pass from breaking the shared
      // animation loop. A newer selection owns its own recovery path.
      this.failed = true;
      const url = element.src;
      queueMicrotask(() => {
        if (this.failed && element.src === url) {
          element.dispatchEvent(new CustomEvent('error', { detail: { type: 'studiofailure' } }));
        }
      });
    }
  }

  renderFrame(delta) {
    const { scene, renderer, orbit, goal, camera, controls } = this;
    const model = scene.model;
    if (!model) return;
    if (this.model !== model) {
      const identity = model.getObjectByName('HeadRig')?.parent.userData;
      if (
        identity?.avatarId !== this.expected.id ||
        identity.avatarVersion !== this.expected.version ||
        identity.direction !== 'Wildwood'
      ) {
        throw new Error('The selected Turtleand model did not match its stage.');
      }
      // model-viewer changes shadow faces and texture filtering at import.
      // Restore the studio's GLTFLoader settings on this character only.
      model.traverse((node) => {
        if (!node.isMesh) return;
        node.material.shadowSide = null;
        for (const texture of Object.values(node.material)) {
          if (texture?.isTexture) texture.anisotropy = 1;
        }
      });
      this.rig = reactions(model, WILDWOOD);
      this.model = model;
      this.draw.prepareModel = true;
    }
    const [x, y, w, h] = renderer.getViewport(this.viewport).toArray();
    if (!w || !h) return;
    const dt = clamp(delta * 0.001, 0, 0.18);
    const now = performance.now();
    const snap = this.reduced || now >= this.settle;
    for (const key of ['x', 'y', 'z', 'width', 'height']) {
      orbit[key] += (goal[key] - orbit[key]) * (snap ? 1 : 1 - Math.exp(-dt * 12));
    }
    const { theta, phi } = scene.element.getCameraOrbit();
    orbit.yaw = radToDeg(theta);
    orbit.pitch = 90 - radToDeg(phi);
    // The studio lens stays at 14 degrees. Use the dolly alone so wheel
    // and pinch input are reversible all the way to the zoom stops.
    orbit.zoom = scene.idealCameraDistance() / controls.position.length();
    // Match the review canvas's integer clientHeight. The responsive
    // gallery's ResizeObserver can report a fractional CSS pixel here.
    frameCamera(camera, orbit, w, h, Math.round(scene.height));
    const age = this.reduced ? 3 : Math.min(3, (now - this.signal) * 0.001);
    const energy = smoothstep(age, 0, 0.216) * (1 - smoothstep(age, 0.42, 1.84));
    const looking = !this.reduced && Math.abs(euclideanModulo(orbit.yaw + 207, 360) - 180) < 65;
    this.rig.pose(
      scene.element.currentTime,
      looking ? this.pointer.x : 0,
      looking ? this.pointer.y : 0,
      snap ? null : dt,
      age,
      this.hit,
      energy,
    );
    this.lighting(this.night, energy, this.index);
    const { autoClear, toneMapping } = renderer;
    const { enabled, type } = renderer.shadowMap;
    try {
      renderer.autoClear = false;
      renderer.toneMapping = NoToneMapping;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      renderer.setScissorTest(false);
      renderer.clear();
      // Match the review's sampling range. Respect any live resolution
      // reduction from model-viewer and bound the multisampled HDR target.
      const dpr = devicePixelRatio || 1;
      const scale = Math.min(clamp(dpr, 1.5, 2) / dpr, Math.sqrt(3810000 / (w * h)));
      this.draw(scene, camera, [x, y, w, h], this.night, Math.round(w * scale), true, Math.round(h * scale));
    } finally {
      if (this.retiring.size) this.retireMaterials();
      // Leave the embedded Idle mixer in charge of the next base pose.
      this.rig.restore();
      renderer.setRenderTarget(null);
      renderer.setScissorTest(false);
      renderer.autoClear = autoClear;
      renderer.toneMapping = toneMapping;
      renderer.shadowMap.enabled = enabled;
      renderer.shadowMap.type = type;
    }
  }
}

class WildwoodViewer extends Base {
  constructor() {
    super();
    const stage = (this.studio = new WildwoodStage());
    this.registerEffectComposer(stage);
    this.addEventListener('pointerdown', (event) => {
      stage.press = event.isPrimary && event.button === 0 ? event : null;
      stage.look(null);
    });
    this.addEventListener('pointermove', (event) => {
      const start = stage.press;
      if (start && Math.hypot(start.clientX - event.clientX, start.clientY - event.clientY) > 6)
        stage.press = null;
      if (!event.buttons && event.pointerType !== 'touch') stage.look(event);
    });
    this.addEventListener('pointerup', (event) => {
      if (stage.press?.pointerId === event.pointerId) stage.react(event.clientX, event.clientY);
      stage.press = null;
    });
    this.addEventListener('pointercancel', () => {
      stage.press = null;
    });
    this.addEventListener('pointerleave', () => stage.look(null));
    this.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.repeat) stage.react();
    });
  }

  positionAndNormalFromPoint(x, y) {
    const hit = this.studio.surface(x, y);
    if (!hit) return null;
    return { position: hit.point, normal: hit.normal.transformDirection(hit.object.matrixWorld), uv: hit.uv };
  }

  showView(index, view, night, immediate = false) {
    this.studio.frame(index, view, night, immediate);
    const { yaw, pitch } = this.studio.goal;
    this.cameraOrbit = `${yaw}deg ${90 - pitch}deg 100%`;
    this.fieldOfView = '30deg';
    this.requestUpdate('cameraOrbit');
    this.requestUpdate('fieldOfView');
    if (immediate || this.studio.reduced) this.jumpCameraToGoal();
  }
}

if (!customElements.get('model-viewer')) customElements.define('model-viewer', WildwoodViewer);
