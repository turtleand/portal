import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { environment, finish, stageLighting } from '../../../../src/components/avatar/studio/lighting.js';
import { frameCamera, presets, closeUps } from '../../../../src/components/avatar/studio/camera.js';
import { reactions } from '../../../../src/components/avatar/studio/character.js';

const clamp = THREE.MathUtils.clamp;
const V = THREE.Vector3;
// Center and field width in canonical 1024-unit SVG coordinates. Zoom the
// unmodified drawing in the same place in both the live and printed views.
export const details = [
  [703, 318, 285],
  [308, 672, 594],
  [431, 732, 388],
  [586, 309, 377],
  [402, 680, 392],
  [521, 515, 276],
];
export function referenceFrame(i) {
  const [x, y, span] = details[i];
  return `--cx:${(-x * 100) / 1024}%;--cy:${(-y * 100) / 1024}%;--scale:${1024 / span}`;
}
export function bytes(data) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(data).buffer;
  const string = atob(data),
    buffer = new Uint8Array(string.length);
  for (let i = 0; i < string.length; i++) buffer[i] = string.charCodeAt(i);
  return buffer.buffer;
}

function retire(gltf) {
  const items = new Set();
  gltf.scene.traverse((node) => {
    if (!node.isMesh) return;
    items.add(node.geometry);
    items.add(node.material);
    for (const field of Object.values(node.material)) if (field?.isTexture) items.add(field);
  });
  for (const resource of items) {
    resource.dispose();
    resource.image?.close?.();
  }
  gltf.scene.removeFromParent();
}

export function player(gltf, direction) {
  const root = gltf.scene;
  const mixer = new THREE.AnimationMixer(root);
  const clip = gltf.animations.find((c) => c.name === 'Idle');
  mixer.clipAction(clip).play();
  const rig = reactions(root, direction);
  function pose(time, ...args) {
    rig.restore();
    mixer.setTime(time);
    rig.pose(time, ...args);
  }
  function dispose() {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    retire(gltf);
  }
  return { root, pose, dispose };
}

// One context and one reusable set of color, bloom and shadow buffers. Only
// the current stage's three players may live beyond an asynchronous decode.
export function createStage(canvas, items, light, failed) {
  const context = canvas.getContext('webgl2', { alpha: true, powerPreference: 'high-performance' });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true });
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const lightRig = stageLighting(scene, environment(bytes(light)));
  const draw = finish(renderer);
  const camera = new THREE.PerspectiveCamera(14, 1, 0.1, 55);
  const loader = new GLTFLoader();
  const group = [];
  const goal = { ...presets.body, zoom: 1 },
    orbit = { ...goal };
  let stage = 0,
    token = 0,
    last = 0,
    elapsed = 0,
    frame = 0,
    signal = -3,
    hover = -1;
  let playing = true,
    detail = false,
    spinning = false,
    dark = false,
    visible = true,
    suspended = false;
  let mx = 0,
    my = 0,
    drag = null,
    dirty = true,
    rects = [],
    lost = false;
  const ray = new THREE.Raycaster();
  const hit = { area: 'shell', point: new V(-1, 0.95, 0.1) };
  let pixelWidth = 1;
  // Keep the full-resolution source for still inspection. When animation
  // misses frames for a sustained interval, reduce only the live buffer.
  // Measure the comparison and single view independently. Don't identify
  // the GPU, or record or persist anything about the device.
  const limits = [2, 2];
  let view = 0;
  const intervals = [];
  function sampleInterval(ms) {
    if (!playing || !group.length || ms <= 0 || ms > 500) return;
    intervals.push(ms);
    if (intervals.length < 12) return;
    const typical = intervals.sort((a, b) => a - b)[5];
    intervals.length = 0;
    const next = typical > 54 ? 1 : typical > 38 ? 1.25 : 2;
    if (next < limits[view]) {
      limits[view] = next;
      dirty = true;
    }
  }
  const distance = (a, b) => THREE.MathUtils.euclideanModulo(b - a + 180, 360) - 180;
  const stopped = () => lost || suspended || document.hidden || !visible;
  const request = () => {
    if (!frame && !stopped()) frame = requestAnimationFrame(render);
  };
  function size() {
    const rect = canvas.getBoundingClientRect();
    const bounds = items.map((el) => el.getBoundingClientRect());
    view = bounds.filter((r) => r.width).length === 1 ? 1 : 0;
    intervals.length = 0;
    const ratio = Math.min(
      Math.max(1.5, devicePixelRatio || 1),
      playing ? limits[view] : 2,
      Math.sqrt(3810000 / Math.max(rect.width * rect.height, 1)),
    );
    const w = Math.round(rect.width * ratio),
      h = Math.round(rect.height * ratio);
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    rects = bounds.map((r) => {
      const x = Math.round((r.left - rect.left) * ratio),
        y = Math.round((rect.bottom - r.bottom) * ratio);
      const right = Math.round((r.right - rect.left) * ratio);
      return [x, y, right - x, Math.round(r.height * ratio)];
    });
    // Fractional CSS grid columns differ by one physical pixel. Use the same
    // offscreen target across all panels instead of reallocating every draw.
    pixelWidth = Math.max(1, ...rects.map((rect) => rect[2]));
    dirty = false;
  }
  function layout() {
    dirty = true;
    request();
  }
  const resizer = new ResizeObserver(layout);
  for (const item of [canvas, ...items]) resizer.observe(item);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    request();
  }).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    last = 0;
    request();
  });
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
    token++;
    for (const old of group.splice(0)) old.dispose();
    resizer.disconnect();
    failed();
  });
  function updateView(w, h) {
    frameCamera(camera, orbit, w, h, h * (canvas.clientHeight / canvas.height));
  }
  function render(now) {
    frame = 0;
    if (stopped()) return;
    if (last && !dirty) sampleInterval(now - last);
    if (dirty) size();
    const dt = last ? Math.min(0.18, (now - last) * 0.001) : 0;
    last = now;
    if (playing) elapsed += dt;
    if (playing && spinning && !drag)
      goal.yaw = THREE.MathUtils.euclideanModulo(goal.yaw - dt * 16.8 + 180, 360) - 180;
    const k = playing ? 1 - Math.exp(-dt * (drag ? 23 : 12)) : 1;
    let settling = false;
    for (const key in goal) {
      const delta = key === 'yaw' ? distance(orbit[key], goal[key]) : goal[key] - orbit[key];
      if (Math.abs(delta) > 0.00013) settling = true;
      orbit[key] += delta * k;
    }
    const age = elapsed - signal;
    const power =
      playing && age >= 0 && age < 1.84
        ? THREE.MathUtils.smoothstep(age, 0, 0.216) * (1 - THREE.MathUtils.smoothstep(age, 0.42, 1.84))
        : 0;
    const detailed = !playing || limits[view] > 1;
    lightRig(dark, power, stage, detailed);
    renderer.setRenderTarget(null);
    renderer.setScissorTest(false);
    renderer.clear();
    for (let i = 0; i < group.length; i++) {
      const instance = group[i];
      const rect = rects[i];
      if (!instance || rect[2] < 2 || rect[3] < 2) continue;
      updateView(rect[2], rect[3]);
      const looking = playing && Math.abs(distance(orbit.yaw, -27)) < 65 && !spinning;
      const h = looking && hover === i ? mx : 0,
        v = looking && hover === i ? my : 0;
      instance.pose(elapsed, h, v, playing ? dt : null, age, hit, power);
      scene.add(instance.root);
      draw(scene, camera, rect, dark, pixelWidth, detailed);
      scene.remove(instance.root);
    }
    canvas.dataset.frame = String(stage);
    if ((playing && group.length) || settling) request();
  }
  async function select(index, models) {
    const current = ++token;
    const ready = await Promise.allSettled(models.map((data) => loader.parseAsync(bytes(data), '')));
    const error = ready.find((result) => result.status === 'rejected');
    if (current !== token || error) {
      for (const result of ready) if (result.status === 'fulfilled') retire(result.value);
      if (current === token && error) throw error.reason;
      return;
    }
    for (const old of group.splice(0)) old.dispose();
    for (const [i, result] of ready.entries()) group.push(player(result.value, i));
    stage = index;
    elapsed = 0;
    signal = -3;
    if (detail) {
      cameraView('detail');
      Object.assign(orbit, goal);
    }
    last = 0;
    layout();
  }
  function cameraView(name) {
    detail = name === 'detail';
    Object.assign(goal, detail ? closeUps[stage] : presets[name], { zoom: 1 });
    if (detail && playing) {
      hit.point.set(goal.x, goal.y, goal.z);
      hit.area = stage === 0 || stage === 3 ? 'face' : 'shell';
      signal = elapsed + 0.334;
    } else {
      signal = -3;
    }
    mx = my = 0;
    request();
  }
  function zoom(factor) {
    goal.zoom = clamp(goal.zoom * factor, 0.77, 1.994);
    request();
  }
  function rotate(x, y) {
    goal.yaw = THREE.MathUtils.euclideanModulo(goal.yaw + x + 180, 360) - 180;
    goal.pitch = clamp(goal.pitch + y, -10, 50);
    request();
  }
  function interact(i, event) {
    if (!playing || !group[i]) return;
    const r = items[i].getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = event ? ((event.clientX - r.left) * 2) / r.width - 1 : 0;
    const y = event ? 1 - ((event.clientY - r.top) * 2) / r.height : 0;
    // The ray hits real moving geometry. Propagate one world-space contact
    // point to all three variants for a synchronized A/B/C comparison.
    updateView(r.width, r.height);
    camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(x, y), camera);
    const surface = ray.intersectObject(group[i].root, true)[0];
    hit.area = 'shell';
    if (surface) {
      hit.point.copy(surface.point);
      const rig = surface.object.parent.name;
      if (rig === 'HeadRig') hit.area = 'face';
      if (rig === 'TailRig') hit.area = 'tail';
    } else {
      hit.point.set(-0.754, 1.367, 0.449);
    }
    signal = elapsed;
    request();
  }
  for (const [i, el] of items.entries()) {
    const pointers = new Map();
    let spread = 0,
      wasPinch = false;
    const span = () => {
      const [p, q] = [...pointers.values()];
      return Math.hypot(p.x - q.x, p.y - q.y);
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size >= 2) {
        wasPinch = true;
        spread = span();
        return;
      }
      wasPinch = false;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, travel: 0 };
      mx = my = 0;
      el.classList.add('dragging');
    });
    el.addEventListener('pointermove', (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size >= 2) {
        const next = span();
        if (spread > 1) zoom(next / spread);
        spread = next;
        return;
      }
      if (drag?.id === e.pointerId && !wasPinch) {
        const x = e.clientX - drag.x,
          y = e.clientY - drag.y;
        drag.travel += Math.hypot(x, y);
        drag.x = e.clientX;
        drag.y = e.clientY;
        rotate((-x * 196) / el.clientWidth, (y * 108) / el.clientHeight);
      } else if (!drag && e.pointerType === 'mouse' && playing) {
        const r = el.getBoundingClientRect();
        hover = i;
        mx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
        my = clamp(1 - ((e.clientY - r.top) / r.height) * 2, -1, 1);
      }
    });
    const end = (e) => {
      pointers.delete(e.pointerId);
      if (drag?.id !== e.pointerId) return;
      if (drag.travel < 6 && !wasPinch && e.type === 'pointerup') interact(i, e);
      el.classList.remove('dragging');
      drag = null;
    };
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(name, end);
    el.addEventListener('pointerleave', () => {
      mx = my = 0;
    });
    el.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey || document.documentElement.scrollHeight <= innerHeight + 1 || el.matches(':focus')) {
          e.preventDefault();
          zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.009 : 0.0014)));
        }
      },
      { passive: false },
    );
    el.addEventListener('keydown', (e) => {
      const inputs = {
        ArrowRight: () => rotate(12, 0),
        ArrowLeft: () => rotate(-12, 0),
        ArrowDown: () => rotate(0, -6),
        ArrowUp: () => rotate(0, 6),
        '+': () => zoom(1.12),
        '-': () => zoom(0.89),
        Enter: () => interact(i),
        ' ': () => interact(i),
      };
      if (Object.hasOwn(inputs, e.key)) {
        e.preventDefault();
        inputs[e.key]();
      }
    });
  }
  return {
    select,
    cameraView,
    zoom,
    set(play, spin, night, blocked) {
      playing = play;
      spinning = spin;
      dark = night;
      suspended = blocked;
      if (!playing) {
        mx = my = 0;
        signal = -3;
      }
      last = 0;
      layout();
    },
  };
}
