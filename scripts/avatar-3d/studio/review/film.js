import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { player, bytes } from './scene.js';
import { environment, finish, stageLighting } from '../../../../src/components/avatar/studio/lighting.js';
const art = JSON.parse(document.querySelector('#assets').textContent);
document.querySelector('#assets').remove();
const surface = document.querySelector('#film');
surface.width = 1920;
surface.height = 1080;
const ctx = surface.getContext('2d', { alpha: false });
ctx.imageSmoothingQuality = 'high';
const W = 602,
  H = 624;
const stage = document.createElement('canvas');
const renderer = new T.WebGLRenderer({ canvas: stage, alpha: true, powerPreference: 'high-performance' });
renderer.setSize(W * 1.5 * 3, H * 1.5, false);
renderer.autoClear = false;
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const camera = new T.PerspectiveCamera(14, W / H, 0.1, 55);
const scene = new T.Scene();
const lightRig = stageLighting(scene, environment(bytes(art.light)));
const draw = finish(renderer);
const loader = new GLTFLoader();
let cast = [],
  reference,
  mark;
const letters = ['A', 'B', 'C'];
const names = Object.values(art.names);
const hues = ['#f5c785', '#b5e6aa', '#93d8fa'];
const dim = '#a4bcbb',
  white = '#fcf9ee',
  mint = '#8ce6d2';
const sans = '-apple-system,BlinkMacSystemFont,Arial,sans-serif';
const serif = 'Georgia,serif';
const mono = 'ui-monospace,Menlo,monospace';
const vector = (...a) => new T.Vector3(...a);
const radians = T.MathUtils.degToRad;
const smooth = T.MathUtils.smoothstep;
const lerp = T.MathUtils.lerp;
const ease = (x, a, b) => {
  const q = T.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return q * q * q * (10 + q * (-15 + q * 6));
};
const rect = (x, y, w, h, color, r = 0) => {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
};
const text = (str, x, y, f, c, align = 'left') => {
  ctx.font = f;
  ctx.fillStyle = c;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
};
const img = async (src) => {
  const view = new Image();
  view.src = src;
  await view.decode();
  return view;
};
let k = 0;
window.selectStage = async (index) => {
  for (const actor of cast) actor.dispose();
  k = index;
  const models = art.stages[k].sets;
  const ready = await Promise.all(letters.map((letter) => loader.parseAsync(bytes(models[letter].data), '')));
  cast = ready.map((model, i) => player(model, i));
  reference = await img(art.stages[k].original);
  mark ??= await img(document.querySelector('#logo').src);
};
const home = [-46.5, 7.8, 0, 0.958, 0.11, 4.34];
const shots = [
  [-36, 1.4, 0, 1.52, 1.49, 1.777],
  [-98, 29, 0, 1.31, -0.13, 3.55],
  [-55, 7, -0.913, 0.461, 1.014, 1.373],
  [-66, 5, -0.14, 1.515, 1.514, 1.794],
  [-61, 3, -0.865, 0.448, 0.87, 1.395],
  [-106, 39, -0.31, 1.427, -0.25, 3.132],
];
const hits = [
  ['face', -0.367, 1.446, 1.91],
  ['shell', -0.986, 1.33, -0.21],
  ['shell', -1.021, 0.401, 1.109],
  ['face', -0.694, 1.58, 1.233],
  ['shell', -1.106, 0.312, 1],
  ['shell', -0.982, 1.32, -0.097],
];
function choreograph(t) {
  const move = ease(t, 0.79, 3.28) * (1 - ease(t, 4.75, 7.15));
  const drift = smooth(t, 1.52, 6.11) - 0.5;
  const [yaw, pitch, x, y, z, width] = home.map((v, i) => lerp(v, shots[k][i], move));
  const a = yaw + move * drift * [16, -15, 21, 22, 22, -19][k] - Math.sin((t * Math.PI) / 4) * 4;
  const p = pitch + move * drift * [1.1, 9, 0, 2, 3, 12][k];
  const target = vector(x, y, z);
  const span = (width * (1 - 0.027 * Math.sin((t * Math.PI) / 8)) * H) / W;
  const rad = (0.5 * span) / Math.tan(radians(camera.fov * 0.5));
  camera.position.setFromSphericalCoords(rad, Math.PI * 0.5 - radians(p), radians(a)).add(target);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  const area = hits[k][0],
    point = vector(...hits[k].slice(1));
  const age = t - [3.49, 3.08, 3.27, 3.49, 3.32, 3.14][k];
  const power = age > 0 && age < 1.84 ? smooth(age, 0, 0.216) * (1 - smooth(age, 0.42, 1.84)) : 0;
  const dark = k === 1 || k === 5;
  lightRig(dark, power, k);
  renderer.setRenderTarget(null);
  renderer.setScissorTest(false);
  renderer.clear();
  for (let i = 0; i < 3; i++) {
    const actor = cast[i];
    actor.pose(
      t,
      move * drift * 0.66,
      move * Math.sin(Math.PI * t * 0.5) * 0.235,
      null,
      age < 0 ? 4 : age,
      { area, point },
      power,
    );
    scene.add(actor.root);
    draw(scene, camera, [i * W * 1.5, 0, W * 1.5, H * 1.5], dark, W * 1.5);
    scene.remove(actor.root);
  }
}
const base = document.createElement('canvas');
base.width = 1920;
base.height = 1080;
const saved = base.getContext('2d', { alpha: false });
let last = -1;
function frame(t) {
  if (last !== k) {
    const bg = ctx.createRadialGradient(902, 150, 60, 905, 275, 995);
    bg.addColorStop(0, '#112728');
    bg.addColorStop(1, '#071214');
    rect(0, 0, 1920, 1080, bg);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(mark, 57, 34, 39, 39);
    ctx.restore();
    text('Turtleand', 108, 56, '35px ' + serif, white);
    rect(282, 40, 1, 30, '#365653');
    text('3D character review', 307, 57, '500 23px ' + sans, dim);
    text(art.stages[k].title, 54, 136, '67px ' + serif, white);
    text(art.stages[k].version, 1435, 61, '25px ' + mono, mint, 'right');
    text('0' + (k + 1) + '   /   06', 1435, 131, '25px ' + mono, dim, 'right');
    rect(1485, 32, 1, 129, '#335350');
    text('2D', 1553, 77, '22px ' + mono, mint, 'center');
    text('Original', 1553, 114, '500 21px ' + sans, dim, 'center');
    ctx.drawImage(reference, 1614, -16, 233, 233);
    const rail = 1826 / 6;
    for (let i = 0; i < 6; i++) {
      const x = 47 + rail * i;
      text(
        art.stages[i].version,
        x + rail / 2,
        1030,
        '500 20px ' + mono,
        k === i ? mint : i < k ? '#94a8a5' : '#607b79',
        'center',
      );
      rect(x + 5, 987, rail - 10, 4, k > i ? '#5faea2' : '#1b3536', 2);
    }
    saved.drawImage(surface, 0, 0);
    last = k;
  } else ctx.drawImage(base, 0, 0);
  const rail = 1826 / 6;
  rect(52 + rail * k, 987, ((rail - 10) * t) / 8, 4, mint, 2);
  for (let i = 0; i < 3; i++) {
    const x = 39 + i * 620,
      y = 211;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, W, 725, 26);
    ctx.clip();
    const top = ctx.createLinearGradient(0, y, 0, y + 222);
    top.addColorStop(0, '#122527');
    top.addColorStop(0.457, k === 1 || k === 5 ? '#071724' : '#102122');
    rect(x, y, W, 725, top);
    ctx.drawImage(stage, i * W * 1.5, 0, W * 1.5, H * 1.5, x, y + 101, W, H);
    ctx.save();
    const fade = ctx.createLinearGradient(0, y + 101, 0, y + 164);
    fade.addColorStop(0, k === 1 || k === 5 ? '#071724' : '#102122');
    fade.addColorStop(1, '#10212200');
    rect(x, y + 101, W, 63, fade);
    ctx.restore();
    ctx.restore();
    ctx.strokeStyle = '#bee9df2d';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x + 0.5, y + 0.5, W - 1, 724, 26);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 58, y + 59, 25, 0, 2 * Math.PI);
    ctx.strokeStyle = hues[i] + '9a';
    ctx.stroke();
    text(letters[i], x + 58, y + 60, '24px ' + mono, hues[i], 'center');
    text(names[i], x + 101, y + 61, '45px ' + serif, white);
    text(
      ['Warm enamel', 'Natural scales', 'Polished bevels'][i],
      x + W - 32,
      y + 62,
      '500 21px ' + sans,
      dim,
      'right',
    );
  }
}
window.renderFilm = (t) => {
  choreograph(t);
  frame(t);
  return surface.toDataURL('image/png').split(',')[1];
};
