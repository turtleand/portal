// Render Portal's selected GLBs at the first frame of Idle. Use an isolated,
// offline WebGL canvas so no observer, tour or input can advance the pose.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import sharp from 'sharp-avatar';
import { validateAvatar3dAssets } from '../../validate-avatar-3d.mjs';
import { repo } from '../qa/shared.mjs';
import { openBrowser } from './browser.mjs';
import { sets } from './looks.cjs';

const width = 248,
  height = 208,
  padding = 5;
const source = path.join(repo, 'src/images/avatar/3d');
const output = path.join(repo, 'src/images/avatar/3d-thumbnails');
const read = (file) => fs.readFile(path.join(source, file), 'base64');

async function capture({ light, models, w, h }) {
  const { THREE, GLTFLoader, reactions, frameCamera, presets, environment, finish, stageLighting } =
    globalThis.studio;
  const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    premultipliedAlpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setSize(w, h, false);
  renderer.autoClear = false;
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(14, 1, 0.1, 55);
  frameCamera(camera, { ...presets.body, zoom: 1 }, w, h);
  const setLighting = stageLighting(scene, environment(bytes(light)), { transparent: true });
  const draw = finish(renderer, { transparent: true });
  const loader = new GLTFLoader();
  const frames = [];
  for (const [index, { data, direction }] of models.entries()) {
    const { scene: root, animations } = await loader.parseAsync(bytes(data), '');
    const mixer = new THREE.AnimationMixer(root);
    mixer.clipAction(THREE.AnimationClip.findByName(animations, 'Idle')).play();
    const rig = reactions(root, direction);
    mixer.setTime(0);
    rig.pose(0, 0, 0, null, 3, { area: 'shell', point: new THREE.Vector3(-1, 0.95, 0.1) }, 0);
    setLighting(false, 0, index);
    scene.add(root);
    draw(scene, camera, [0, 0, w, h], false, w);
    frames.push(canvas.toDataURL('image/png').split(',')[1]);
    scene.remove(root);
  }
  renderer.dispose();
  return frames;
}

async function render() {
  const { models } = await validateAvatar3dAssets();
  const bundle = await build({
    stdin: {
      resolveDir: repo,
      contents: `
        export * as THREE from 'three';
        export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
        export { frameCamera, presets } from './src/components/avatar/studio/camera.js';
        export { reactions } from './src/components/avatar/studio/character.js';
        export { environment, finish, stageLighting } from './src/components/avatar/studio/lighting.js';
      `,
    },
    bundle: true,
    format: 'iife',
    globalName: 'studio',
    write: false,
    target: 'es2022',
  });
  const inputs = await Promise.all(
    models.map(async ({ filename, direction }) => {
      const key = Object.values(sets).findIndex((set) => set.name === direction);
      assert(key >= 0, 'Unknown studio direction for ' + filename);
      return { data: await read(filename), direction: key };
    }),
  );
  const browser = await openBrowser();
  try {
    const context = await browser.newContext({
      offline: true,
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 250));
    });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    // Match the 600 × 530 review framing at double density.
    const frames = await page.evaluate(capture, {
      models: inputs,
      light: await read('warm.hdr'),
      w: 1200,
      h: 1060,
    });
    assert.deepEqual(errors, []);
    return models.map(({ filename }, i) => ({
      file: filename.replace(/\.glb$/, '.webp'),
      frame: Buffer.from(frames[i], 'base64'),
    }));
  } finally {
    await browser.close();
  }
}

// Fit one crop around the whole lineup. Keep the feet aligned, including
// the earliest, smaller head and the later stages with additional equipment.
async function commonCrop(frames) {
  let left = Infinity,
    top = Infinity,
    right = 0,
    bottom = 0;
  for (const { file, frame } of frames) {
    const { data, info } = await sharp(frame)
      .extractChannel('alpha')
      .raw()
      .toBuffer({ resolveWithObject: true });
    let visible = 0;
    for (let i = 0; i < data.length; i++) {
      if (!data[i]) continue;
      const x = i % info.width,
        y = Math.floor(i / info.width);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
      visible++;
    }
    assert(left && top && right < info.width && bottom < info.height, 'Clipped avatar in ' + file);
    assert(visible > 0.2 * data.length, 'Blank or undersized avatar in ' + file);
  }
  return { left, top, width: right - left, height: bottom - top };
}

const frames = await render();
const crop = await commonCrop(frames);
const background = '#0000';
const thumbnails = await Promise.all(
  frames.map(async ({ file, frame }) => {
    const data = await sharp(frame)
      .extract(crop)
      .resize(width - 2 * padding, height - 2 * padding, { fit: 'contain', background })
      .extend({ top: padding, bottom: padding, left: padding, right: padding, background })
      .webp({ quality: 91, alphaQuality: 100, smartSubsample: true, effort: 6 })
      .toBuffer();
    return { file, data };
  }),
);
await fs.mkdir(output, { recursive: true });
for (const { file, data } of thumbnails) {
  await fs.writeFile(path.join(output, file), data);
  console.log(file, data.length, 'bytes');
}
