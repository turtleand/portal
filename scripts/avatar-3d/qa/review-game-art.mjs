// Inspect the actual gallery at its native aspect ratio. The comparison
// sheet removes empty horizontal space only after checking the full frame.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  base,
  evidence,
  launch,
  manifest,
  openGallery,
  ready,
  repo,
  S,
  sourceHashes,
  version,
} from './shared.mjs';
import { firstBlink } from '../studio/motion.cjs';

const out = path.join(evidence, 'game-art');
await fs.mkdir(out, { recursive: true });
const browser = await launch('chromium', true);
const report = {
  browser: browser.version(),
  sourceHashes: await sourceHashes(),
  method:
    'Live gallery at rest. Physical mesh vertices projected into the visible canvas at each view. Margins in CSS px. Manual sampling of the real embedded Idle clip with a fixed camera.',
  views: [],
  motion: [],
  errors: [],
};
const angles = [
  ['Opening', null],
  ['Front', '0deg 78deg'],
  ['Right', '90deg 78deg'],
  ['Rear', '180deg 78deg'],
  ['Left', '-90deg 78deg'],
  ['Above', '-46.5deg 40deg'],
  ['Low', '-46.5deg 100deg'],
];
const bg = '#0a1820';
const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      ),
  );

async function sheet(rows, labels, name) {
  const w = 326,
    h = 256,
    head = 47,
    layers = [];
  const width = (w + 2) * labels.length + 2,
    height = (h + 2) * rows.length + head + 2;
  const headings = labels
    .map((text, i) => `<text x="${w * 0.5 + i * (w + 2)}" y="31">${text}</text>`)
    .join('');
  layers.push({
    input: Buffer.from(
      `<svg width="${width}" height="${head}"><g font-family="sans-serif" fill="#d7efe9" font-size="18" text-anchor="middle">${headings}</g></svg>`,
    ),
    left: 0,
    top: 0,
  });
  for (const [j, row] of rows.entries()) {
    for (const [i, input] of row.entries()) {
      const { width: pixelWidth, height: pixelHeight } = await sharp(input).metadata();
      const crop = Math.min(pixelWidth, Math.round((pixelHeight * w) / h));
      const tile = await sharp(input)
        .extract({ left: Math.floor((pixelWidth - crop) / 2), top: 0, width: crop, height: pixelHeight })
        .resize(w, h, { fit: 'contain', background: bg })
        .png()
        .toBuffer();
      layers.push({ input: tile, left: i * (w + 2) + 2, top: j * (h + 2) + head });
    }
  }
  await sharp({ create: { width, height, channels: 3, background: bg } })
    .composite(layers)
    .webp({ quality: 92, smartSubsample: true, effort: 5 })
    .toFile(path.join(out, name + '.webp'));
}

function inspectFrame(el) {
  const { camera, model } = el.studio;
  const { width, height } = el.getBoundingClientRect();
  let left = width,
    right = width,
    top = height,
    bottom = height,
    vertices = 0;
  const point = model.position.clone();
  model.traverse((node) => {
    if (!node.isMesh || !node.visible) return;
    const n = node.geometry.attributes.position.count;
    vertices += n;
    for (let i = 0; i < n; i++) {
      node.getVertexPosition(i, point).applyMatrix4(node.matrixWorld).project(camera);
      const x = ((point.x + 1) * width) / 2,
        y = ((1 - point.y) * height) / 2;
      left = Math.min(left, x);
      right = Math.min(right, width - x);
      top = Math.min(top, y);
      bottom = Math.min(bottom, height - y);
    }
  });
  const margins = [left, right, top, bottom].map((n) => +n.toFixed(2));
  return { width, height, vertices, margins, minimum: Math.min(...margins) };
}

async function original(stage) {
  const file = path.join(repo, 'src/images/avatar/evolution', `turtleand-${stage.version.slice(1)}.svg`);
  const ink = await sharp(file, { density: 150 }).resize(700).trim().png().toBuffer();
  return sharp(ink)
    .resize(600, 450, { fit: 'contain', background: bg })
    .extend({ top: 31, bottom: 31, left: 26, right: 26, background: bg })
    .flatten({ background: bg })
    .png()
    .toBuffer();
}

async function review(mobile) {
  const profile = mobile ? 'mobile-es' : 'desktop-en';
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
    deviceScaleFactor: 2,
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: 'reduce',
  });
  page.on('pageerror', (error) => report.errors.push(error.message));
  await page.goto(base + (mobile ? '/?lang=es' : '/'));
  await openGallery(page);
  await page.locator(S.mode('3d')).click();
  await ready(page);
  const viewer = page.locator(S.model);
  const opening = await viewer.evaluate((el) => el.cameraOrbit);
  const contact = [],
    motion = [];
  for (const [i, stage] of manifest.entries()) {
    if (i) {
      await version(page, i);
      await ready(page);
    }
    await settle(page);
    const frames = [await original(stage)];
    for (const [name, angle] of angles) {
      const orbit = angle ? angle + ' 100%' : opening;
      await viewer.evaluate((el, orbit) => {
        el.cameraOrbit = orbit;
        el.jumpCameraToGoal();
      }, orbit);
      await settle(page);
      const geometry = await viewer.evaluate(inspectFrame);
      report.views.push({ profile, version: stage.version, name, orbit, ...geometry });
      if (name === 'Opening') {
        const screenshot = await page.screenshot();
        await sharp(screenshot)
          .webp({ quality: 94, smartSubsample: true })
          .toFile(path.join(out, profile + '-' + stage.version + '.webp'));
      }
      frames.push(await viewer.screenshot());
    }
    contact.push(frames);
    if (!mobile) {
      await viewer.evaluate((el, opening) => {
        el.cameraOrbit = opening;
        el.jumpCameraToGoal();
        el.pause();
      }, opening);
      const poses = [],
        observations = [];
      for (const [name, time] of [
        ['Rest', 0],
        ['Blink', firstBlink[i] + 0.008],
        ['Breath', 1.875],
        ['Settle', 4.48],
        ['Loop', 8],
      ]) {
        await viewer.evaluate((el, time) => {
          el.currentTime = time;
        }, time);
        await settle(page);
        const rig = await viewer.evaluate((el) => {
          const get = (name) => el.studio.model.getObjectByName(name);
          return {
            head: get('HeadRig').position.toArray(),
            turn: get('HeadRig').quaternion.toArray(),
            shell: get('ShellRig').position.toArray(),
            tail: get('TailRig').quaternion.toArray(),
            lids: ['L', 'R'].map((side) => [...get('EyeRig_' + side).morphTargetInfluences]),
          };
        });
        observations.push({ name, time, rig });
        if (name !== 'Loop') poses.push(await viewer.screenshot());
      }
      report.motion.push({ id: stage.id, poses: observations });
      const [rest, blink, breath, settlePose, loop] = observations.map((row) => row.rig);
      assert(
        blink.lids.every((weights) => weights[1] > 0.99),
        'Both eyelids must fully close',
      );
      assert(
        rest.lids.every((weights) => weights[1] === 0),
        'Both eyes must open at rest',
      );
      assert(breath.shell[1] > rest.shell[1] && breath.head[1] > rest.head[1]);
      assert.notDeepEqual(rest.turn, settlePose.turn);
      assert.deepEqual(rest, loop, 'The Idle seam must return to the original pose');
      motion.push(poses);
    }
    console.log(
      profile,
      stage.version,
      'minimum margin',
      Math.min(...report.views.slice(-angles.length).map((row) => row.minimum)),
    );
  }
  await page.close();
  await sheet(contact, ['Original', ...angles.map(([name]) => name)], profile + '-orbits');
  if (!mobile) await sheet(motion, ['Rest', 'Blink', 'Breath', 'Head turn'], 'idle-poses');
}

try {
  await review(false);
  await review(true);
  assert.deepEqual(report.errors, []);
  assert.equal(report.views.length, 2 * manifest.length * angles.length);
  assert(
    report.views.every((row) => row.vertices > 0 && row.minimum > 0),
    'A full-body orbit is clipped',
  );
} finally {
  await fs.writeFile(path.join(out, 'visual-review.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
