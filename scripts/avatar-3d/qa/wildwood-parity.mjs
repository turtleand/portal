// Compare two independently loaded WebGL views within the same browser.
// Use the signed-off portable review if available. No reference image,
// review script or file from misc/ is included in Portal.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  base,
  evidence,
  manifest,
  openGallery,
  ready,
  repo,
  S,
  sourceHashes,
  version,
  writeReport,
} from './shared.mjs';
import { openBrowser, waitForStage } from '../studio/browser.mjs';

const source =
  process.env.PORTAL_QA_REVIEW_HTML || path.join(repo, 'misc/turtleand-studio/Turtleand-3D.html');
const html = await fs.readFile(source, 'utf8');
const prefix = '<script type="application/json" id="assets">';
const start = html.indexOf(prefix);
assert(start >= 0, 'Expected the self-contained Turtleand review');
const assets = JSON.parse(html.slice(start + prefix.length, html.indexOf('</script>', start)));
assert.equal(assets.names.B, 'Wildwood');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const layout = process.env.PORTAL_QA_LAYOUT || 'approval';
assert(['approval', 'desktop', 'mobile'].includes(layout));
const natural = layout !== 'approval';
const mobile = layout === 'mobile';
if (natural && process.env.PORTAL_QA_APPROVED_FRAMES) {
  throw Error('Archived frame digests apply only to the original approval size.');
}
// This optional check uses a capture of the original review, independent of
// the current studio sources. RGB digests are specific to the browser/GPU.
const approved = process.env.PORTAL_QA_APPROVED_FRAMES
  ? JSON.parse(await fs.readFile(process.env.PORTAL_QA_APPROVED_FRAMES, 'utf8'))
  : null;
const report = {
  at: new Date().toISOString(),
  reference: hash(html),
  approved: approved?.reference,
  layout,
  measured:
    'Decoded RGB, two live WebGL canvases, DPR 2, reduced motion, first frame of Idle. UI excluded. No resampling or image alignment after capture.',
  sourceHashes: await sourceHashes(),
  files: {},
  frames: [],
  errors: [],
};

async function match(file, encoded) {
  const production = hash(await fs.readFile(path.join(repo, 'src/images/avatar/3d', file)));
  const reference = hash(Buffer.from(encoded, 'base64'));
  assert.equal(production, reference, 'Asset mismatch for ' + file);
  report.files[file] = { production, reference };
}

await match('warm.hdr', assets.light);
for (const [i, stage] of manifest.entries()) {
  assert.equal(assets.stages[i].id, stage.id);
  const { file, data } = assets.stages[i].sets.B;
  assert.equal(file, `turtleand-${stage.version.slice(1)}.glb`);
  await match(file, data);
}

const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      ),
  );
let width = 600,
  height = 530;
const decode = async (png) => {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [width * 2, height * 2, 3]);
  return data;
};

async function capture(page, target) {
  const clip = await page.locator(target).boundingBox();
  assert.equal(Math.round(clip.width), width);
  assert.equal(Math.round(clip.height), height);
  return page.screenshot({ clip: { x: Math.round(clip.x), y: Math.round(clip.y), width, height } });
}

async function compare(reference, production, stage, view) {
  const before = await decode(reference);
  const after = await decode(production);
  let different = 0,
    peak = 0,
    sum = 0;
  for (let i = 0; i < before.length; i += 3) {
    const dr = Math.abs(before[i] - after[i]);
    const dg = Math.abs(before[i + 1] - after[i + 1]);
    const db = Math.abs(before[i + 2] - after[i + 2]);
    if (dr || dg || db) different++;
    peak = Math.max(peak, dr, dg, db);
    sum += dr + dg + db;
  }
  const { channels } = await sharp(production).stats();
  assert(channels[1].stdev > 13, 'Blank render');
  const sample = approved?.frames.find((frame) => frame.id === stage.id && frame.view === view);
  if (approved) assert(sample?.digest, 'Missing approved frame for ' + stage.id + ' ' + view);
  report.frames.push({
    id: stage.id,
    view,
    reference: hash(before),
    production: hash(after),
    approved: sample?.digest,
    pixels: before.length / 3,
    different,
    peak,
    meanAbsoluteError: sum / before.length,
  });
  console.log(`${stage.version} ${view} · ${different} different pixels`);
  if (different || process.env.PORTAL_QA_CAPTURES === '1') {
    const directory = path.join(evidence, natural ? 'renders-' + layout : 'renders');
    await fs.mkdir(directory, { recursive: true });
    const stem = path.join(directory, stage.version + '-' + view);
    await fs.writeFile(stem + '-portal.png', production);
    if (different) await fs.writeFile(stem + '-reference.png', reference);
  }
}

const browser = await openBrowser();
try {
  report.browser = browser.version();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1280 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  const review = await context.newPage();
  const portal = await context.newPage();
  for (const page of [review, portal]) {
    page.on('pageerror', (error) => report.errors.push(error.message));
    await page.route(/^https?:/, (route) => {
      if (page === portal && new URL(route.request().url()).origin === new URL(base).origin)
        return route.continue();
      return route.abort();
    });
  }
  await review.setContent(html);
  await waitForStage(review, manifest.length - 1);
  if (natural) {
    await portal.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 });
  }
  await portal.goto(base + (mobile ? '/?lang=es' : ''));
  await openGallery(portal);
  await portal.locator(S.mode('3d')).click();
  await ready(portal);
  await portal.addStyleTag({
    content: `
    .evolution-3d-help,.evolution-3d-count,.evolution-3d-feedback{visibility:hidden!important}
    .evolution-frame{border-radius:0!important}
  `,
  });
  if (natural) {
    const box = await portal.locator(S.model).boundingBox();
    width = Math.round(box.width);
    height = Math.round(box.height);
  } else {
    await portal.addStyleTag({
      content: `
      [data-evolution-canvas] {width:${width}px!important; height:${height}px!important}
      [data-avatar-modal-panel]{max-height:none!important;position:absolute!important;top:0;left:0}
    `,
    });
  }
  report.viewport = portal.viewportSize();
  report.stage = { width, height };
  report.galleryBox = await portal.locator(S.model).boundingBox();
  // Match the same single-view raster grid. The 3-up preview shares a pixel
  // budget between columns and its exported WebPs also have lossy compression.
  await review.addStyleTag({
    content: `
    html,body { margin:0; padding:0; overflow:hidden; }
    .stage,main.wrap { width:${width}px; height:${height}px; border-radius:0; }
    header,.heading,.toolbar,.footer,.set-head,.set-footer,.stage::after,article::before,#reference,.return {display:none!important}
    .stage article {border:0!important}
  `,
  });
  await review.locator('[data-tab="B"]').evaluate((el) => el.click());
  await settle(review);
  await settle(portal);
  const control = (name) => portal.locator(`[data-evolution-view="${name}"]`);
  for (const [index, stage] of manifest.entries()) {
    if (index) {
      await version(portal, index);
      await ready(portal);
    }
    await review
      .locator('#timeline button')
      .nth(index)
      .evaluate((el) => el.click());
    await waitForStage(review, index);
    for (const view of ['body', 'face', 'shell', 'detail', 'night']) {
      const camera = view === 'night' ? 'body' : view;
      await review.locator(`[data-angle="${camera}"]`).evaluate((el) => el.click());
      await control(camera).click();
      if (view === 'night') {
        await review.locator('#lights').evaluate((el) => el.click());
        await control('night').click();
      }
      await settle(portal);
      await settle(review);
      assert.equal(await control(view).getAttribute('aria-pressed'), 'true');
      const reference = await capture(review, '#viewport');
      const production = await capture(portal, S.model);
      await compare(reference, production, stage, view);
      if (view === 'night') {
        await review.locator('#lights').evaluate((el) => el.click());
        await control('night').click();
      }
    }
  }
  assert.deepEqual(report.errors, []);
  assert.equal(report.frames.length, manifest.length * 5);
  assert(
    report.frames.every((frame) => frame.different === 0),
    'Pixel mismatches. Inspect the paired PNGs in the capture directory.',
  );
  if (approved) {
    assert.equal(approved.frames.length, report.frames.length);
    for (const frame of report.frames) {
      assert.equal(frame.production, frame.approved, 'Changed from approval at ' + frame.id + ' ' + frame.view);
    }
    console.log('All frames match the archived approval digests.');
  }
} finally {
  await writeReport(natural ? 'wildwood-parity-' + layout + '.json' : 'wildwood-parity.json', report);
  await browser.close();
}
