// End-to-end tests of the portable review, including the exact file: URL,
// isolated test selections and a mock clipboard. No persistent user profile.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { manifest } from '../qa/shared.mjs';
import { openBrowser, waitForStage } from './browser.mjs';
import { output } from './export.cjs';
import { markup } from './package.cjs';

const url = pathToFileURL(path.join(output, 'Turtleand-3D.html')).href;
const browser = await openBrowser();
const logs = [],
  files = [],
  errors = [];
const audit = { browser: browser.version(), muted: true, checks: logs };
const record = (name) => {
  logs.push(name);
  console.log('PASS', name);
};
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const root = process.env.PORTAL_QA_EVIDENCE;
if (root) await fs.mkdir(root, { recursive: true });
async function capture(page, name) {
  if (root) await page.screenshot({ path: path.join(root, name + '.png'), fullPage: true });
}

async function open({ mobile = false, disabled = false } = {}) {
  const size = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const page = await browser.newPage({
    viewport: size,
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    offline: true,
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(12000);
  page.on('request', (r) => {
    if (/^https?:/i.test(r.url())) files.push(r.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 300));
  });
  await page.addInitScript((disabled) => {
    const qa = (window.reviewQA = { draws: 0, buffers: 0, textures: 0, targetUpdates: 0, energy: 0 });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value) => {
          qa.text = value;
        },
      },
    });
    if (disabled) {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type.includes('webgl') ? null : original.call(this, type, ...args);
      };
      return;
    }
    const proto = WebGL2RenderingContext.prototype;
    for (const [method, counter, increment] of [
      ['drawElements', 'draws', 1],
      ['drawArrays', 'draws', 1],
      ['createBuffer', 'buffers', 1],
      ['deleteBuffer', 'buffers', -1],
      ['createTexture', 'textures', 1],
      ['deleteTexture', 'textures', -1],
      ['texStorage2D', 'targetUpdates', 1],
    ]) {
      const original = proto[method];
      proto[method] = function (...args) {
        qa[counter] += increment;
        return original.apply(this, args);
      };
    }
    const locations = new WeakSet();
    const get = proto.getUniformLocation,
      write = proto.uniform1f;
    proto.getUniformLocation = function (program, name) {
      const loc = get.apply(this, arguments);
      if (loc && name === 'energy') locations.add(loc);
      return loc;
    };
    proto.uniform1f = function (loc, val) {
      if (locations.has(loc)) qa.energy = Math.max(qa.energy, val);
      return write.apply(this, arguments);
    };
  }, disabled);
  await page.goto(url + (mobile ? '?lang=es' : ''));
  if (disabled) await page.waitForSelector('.flat .poster');
  else await waitForStage(page, manifest.length - 1);
  return page;
}

const read = (page) => page.evaluate(() => ({ ...window.reviewQA, text: undefined }));
async function noDraws(page, name) {
  await page.waitForTimeout(170);
  const start = await read(page);
  await page.waitForTimeout(350);
  const end = await read(page);
  assert.equal(end.draws, start.draws, name + ' is still rendering');
  record(name);
}
async function checkPage(page) {
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'Horizontal overflow',
  );
  assert.deepEqual(errors, []);
}
const shot = async (page) => hash(await page.locator('.stage').screenshot());
async function pickAndDownload(page, index, letter) {
  await page.click('[data-tab="' + letter + '"]');
  assert(await page.isVisible('#original'));
  assert.equal(await page.locator('article:visible').count(), 1);
  const card = page.locator('article:visible');
  await card.locator('.pick').click();
  assert.equal(await card.locator('.pick').getAttribute('aria-pressed'), 'true');
  const [download] = await Promise.all([page.waitForEvent('download'), card.locator('a').click()]);
  const file = 'turtleand-' + manifest[index].version.slice(1) + '.glb';
  assert.equal(download.suggestedFilename(), letter + '-' + file);
  assert(
    hash(await fs.readFile(await download.path())) ===
      hash(await fs.readFile(path.join(output, letter, file))),
  );
  await download.delete();
  await page.click('.return');
}
async function desktop() {
  const page = await open();
  assert.equal(await page.locator('article:visible').count(), 3);
  await capture(page, 'desktop');
  await noDraws(page, 'Reduced motion settles to zero WebGL submissions');
  const first = page.locator('.viewport-control').first();
  await first.focus();
  const original = await shot(page);
  await first.press('ArrowRight');
  assert.notEqual(await shot(page), original);
  await first.press('+');
  await page.click('#reset');
  const initial = await shot(page);
  const box = await first.boundingBox();
  const x = box.x + box.width * 0.5,
    y = box.y + box.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 136, y + 55, { steps: 7 });
  await page.mouse.up();
  const dragged = await shot(page);
  assert.notEqual(dragged, initial);
  await page.mouse.wheel(0, -210);
  await page.waitForTimeout(120);
  assert.notEqual(dragged, await shot(page));
  await page.click('#reset');
  record('Keyboard orbit, mouse drag, wheel zoom and reset with motion paused');
  const idle = await shot(page);
  await page.click('[data-angle=face]');
  assert.notEqual(await shot(page), idle);
  await capture(page, 'portrait');
  await page.click('[data-angle=shell]');
  const bright = await shot(page);
  await page.click('#lights');
  assert.notEqual(await shot(page), bright);
  await capture(page, 'twilight');
  await page.click('#lights');
  await page.click('[data-angle=body]');
  record('Body, portrait, shell and twilight lighting');
  await page.click('[data-tab=B]');
  await page.click('[data-angle=detail]');
  const before = (await read(page)).energy;
  const labels = new Set();
  for (const i of manifest.keys()) {
    await page.click('#timeline [data-index="' + i + '"]');
    await waitForStage(page, i);
    labels.add(await page.textContent('[data-angle=detail]'));
    const width = await page
      .locator('#original')
      .evaluate((img) => img.clientWidth / img.parentNode.clientWidth);
    assert(width > 1.3, 'The relevant area of the drawing is enlarged');
    if (i === 5 || i === 3) await capture(page, 'paired-' + i);
  }
  assert.equal(labels.size, manifest.length);
  assert.equal((await read(page)).energy, before);
  await noDraws(page, 'Six distinct detail cameras and matching vector close-ups work with motion stopped');
  await page.click('[data-angle=body]');
  await page.click('[data-tab=all]');
  for (const [i, stage] of manifest.entries()) {
    await page.click('#timeline [data-index="' + i + '"]');
    await waitForStage(page, i);
    assert.equal(await page.textContent('h1'), stage.title);
    assert.equal(await page.textContent('#version'), stage.version);
    assert(!(await page.locator('body').evaluate((b) => b.classList.contains('flat'))));
    await checkPage(page);
    await pickAndDownload(page, i, 'ABC'[i % 3]);
  }
  record('All six stages, solo reference comparisons and byte-identical GLB downloads');
  await page.click('#picks');
  await page.click('#copy');
  const selected = await page.evaluate(() => window.reviewQA.text);
  assert.equal(selected.split('\n').length, manifest.length);
  for (const [i, stage] of manifest.entries()) assert(selected.includes(stage.version + '  ' + 'ABC'[i % 3]));
  await page.click('[data-vote="B"][data-stage="0"]');
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw Error('Denied for this test');
    };
  });
  await page.click('#copy');
  assert.match(await page.inputValue('textarea'), /v0\.0\.1  B/);
  await page.keyboard.press('Escape');
  await page.click('#language');
  assert.equal(await page.textContent('h1'), manifest.at(-1).titleEs);
  assert.equal(await page.textContent('#picks b'), '6/6');
  await page.click('#language');
  record('Selection review, language change and clipboard success and denial paths');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.click('#motion');
  const initialCount = await read(page);
  await page.waitForFunction((n) => window.reviewQA.draws > n + 350, initialCount.draws);
  await page.click('[data-angle=detail]');
  await page.waitForFunction(() => window.reviewQA.energy > 0.65);
  record('The detail button activates a synchronized response with motion on');
  await page.click('[data-angle=face]');
  await page.waitForTimeout(850);
  await page.evaluate(() => {
    window.reviewQA.energy = 0;
  });
  await first.click();
  await page.waitForFunction(() => window.reviewQA.energy > 0.65);
  await page.click('[data-angle=shell]');
  await page.waitForTimeout(1100);
  await page.evaluate(() => {
    window.reviewQA.energy = 0;
  });
  await first.click();
  await page.waitForFunction(() => window.reviewQA.energy > 0.65);
  await page.click('#picks');
  await noDraws(page, 'Opening picks stops WebGL submissions');
  await page.click('#close');
  await page.click('#spin');
  assert.equal(await page.getAttribute('#spin', 'aria-pressed'), 'true');
  await page.waitForTimeout(360);
  const turning = await read(page);
  await page.waitForTimeout(360);
  const active = await read(page);
  assert(active.draws > turning.draws);
  assert.equal(active.targetUpdates, turning.targetUpdates);
  record('Animation, face and shell reactions, turntable and stable render targets');
  await page.click('#motion');
  await noDraws(page, 'Pause settles to zero WebGL submissions');
  await page.click('#spin');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => document.querySelector('#motion').dataset.icon === 'play');
  await noDraws(page, 'A live reduced-motion change stops the turntable and animation');
  await page.click('#reset');
  await page.evaluate(() => {
    for (let i = 0; i < 11; i++) document.querySelectorAll('#timeline button')[i % 6].click();
  });
  await waitForStage(page, 4);
  await page.waitForTimeout(440);
  assert.equal(await page.getAttribute('#viewport', 'data-frame'), '4');
  await page.keyboard.press(']');
  await waitForStage(page, 5);
  const snapshots = [];
  for (let k = 0; k < 2; k++) {
    for (const i of manifest.keys()) {
      await page.click('#timeline [data-index="' + i + '"]');
      await waitForStage(page, i);
    }
    snapshots.push(await read(page));
  }
  assert.equal(snapshots[0].textures, snapshots[1].textures);
  assert.equal(snapshots[0].buffers, snapshots[1].buffers);
  audit.revisitCounters = snapshots.map(({ textures, buffers }) => ({ textures, buffers }));
  record(
    'Rapid stage changes keep the latest selection and do not accumulate GL buffers or textures on repeat tours',
  );
  await page.setViewportSize({ width: 680, height: 940 });
  await page.waitForSelector('button[data-tab="2D"]');
  await page.waitForSelector('[data-tab="A"][aria-pressed="true"]');
  assert.equal(await page.locator('article:visible').count(), 1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForSelector('[data-tab="all"][aria-pressed="true"]');
  assert.equal(await page.locator('article:visible').count(), 3);
  await page.click('#motion');
  await page.evaluate(() =>
    document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(),
  );
  await page.waitForSelector('.flat .poster');
  await noDraws(page, 'Context loss stops rendering and shows static candidates');
  await checkPage(page);
  await page.close();
}

async function narrow() {
  const page = await open({ mobile: true });
  assert.equal(await page.locator('html').getAttribute('lang'), 'es');
  assert.equal(await page.locator('[data-tab][aria-pressed="true"]').getAttribute('data-tab'), 'A');
  await capture(page, 'mobile-es');
  for (const [i, stage] of manifest.entries()) {
    await page.tap('#timeline [data-index="' + i + '"]');
    await waitForStage(page, i);
    assert.equal(await page.textContent('h1'), stage.titleEs);
    for (const tab of ['B', 'C', '2D', 'A']) {
      await page.tap('[data-tab="' + tab + '"]');
      assert.equal(await page.locator('article:visible').count(), tab === '2D' ? 0 : 1);
      if (tab === '2D') assert(await page.isVisible('#original'));
      await checkPage(page);
    }
  }
  record('All 24 Spanish mobile tabs including all six drawings');
  await page.tap('[data-tab="2D"]');
  await page.tap('[data-angle=detail]');
  assert.equal(await page.textContent('[data-angle=detail]'), 'Brújula');
  assert(await page.isVisible('[data-macro] #original'));
  await noDraws(page, 'Mobile 2D inspection suspends the live viewer');
  await page.tap('[data-tab=A]');
  await page.tap('[data-angle=body]');
  const cdp = await page.context().newCDPSession(page);
  const box = await page.locator('.viewport-control:visible').boundingBox();
  const x = box.x + box.width * 0.5,
    y = box.y + box.height * 0.5;
  async function touch(type, offsets) {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: offsets.map((dx, id) => ({ x: x + dx, y, id: id + 1 })),
    });
  }
  for (const offsets of [
    [[-92], [-56], [-27], [8], [46], [93]],
    [
      [-37, 37],
      [-49, 49],
      [-65, 65],
      [-79, 79],
    ],
  ]) {
    const before = await shot(page);
    await touch('touchStart', offsets[0]);
    for (const move of offsets.slice(1)) await touch('touchMove', move);
    await touch('touchEnd', []);
    await page.waitForTimeout(130);
    assert.notEqual(await shot(page), before);
  }
  await cdp.detach();
  await noDraws(page, 'Touch orbit and pinch zoom work while automatic motion is off');
  await page.tap('#picks');
  assert.equal(await page.textContent('#picks b'), '0/6');
  await page.tap('[data-vote="C"][data-stage="2"]');
  await page.tap('#choices [data-index="2"]');
  await waitForStage(page, 2);
  await page.tap('#reset');
  await capture(page, 'mobile-es-selected');
  await checkPage(page);
  await page.close();
}

async function resolution() {
  const page = await open();
  const canvas = page.locator('canvas');
  const full = await canvas.evaluate((c) => c.width);
  // Supply a controlled slow clock only to this page. A pause must restore
  // fine detail and a second run must reuse the same number of GL objects.
  await page.evaluate(() => {
    const request = window.requestAnimationFrame.bind(window);
    let clock = performance.now();
    window.requestAnimationFrame = (fn) => request(() => fn((clock += 105)));
  });
  const checks = [];
  for (let pass = 0; pass < 2; pass++) {
    await page.click('#motion');
    await page.waitForFunction((w) => document.querySelector('canvas').width < w, full);
    await page.click('#motion');
    await page.waitForFunction((w) => document.querySelector('canvas').width === w, full);
    await waitForStage(page, manifest.length - 1);
    const { textures, buffers } = await read(page);
    checks.push({ textures, buffers });
    assert.equal(await canvas.evaluate((c) => c.getContext('webgl2').getError()), 0);
  }
  assert.deepEqual(checks[0], checks[1]);
  await checkPage(page);
  record(
    'A simulated slow display reduces live resolution and restores full detail on pause with stable resources',
  );
  await page.close();
}

async function literalMetadata(page) {
  const name = 'Wildwood <b>study</b> & "detail"';
  const version = 'v1 <em>draft</em>';
  const original = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E';
  const item = { ...manifest[0], version, original, sets: { B: { poster: 'data:image/webp;base64,!!!!' } } };
  await page.setContent(markup({ names: { B: name }, stages: [item] }));
  assert.equal(await page.textContent('#panels h2'), name);
  assert.equal(await page.textContent('#timeline small'), version);
  for (const selector of ['#timeline img', '#choices img', '#original', '.poster']) {
    assert.equal(await page.getAttribute(selector, 'src'), null);
  }
  await page.click('#language');
  await page.click('#picks');
  const vote = page.locator('[data-vote="B"]');
  assert.equal(await vote.getAttribute('aria-label'), item.titleEs + ' · ' + name);
  await vote.click();
  assert.equal(await vote.getAttribute('aria-pressed'), 'true');
  record('Labels remain literal across language and pick changes, and invalid image sources are omitted');
}

async function fallback() {
  const page = await open({ disabled: true });
  await capture(page, 'fallback');
  for (const i of manifest.keys()) {
    await page.click('#timeline [data-index="' + i + '"]');
    const drawing = await page.getAttribute('#original', 'src');
    assert.match(drawing, /^blob:/);
    for (const container of ['#timeline', '#choices']) {
      assert.equal(await page.getAttribute(container + ' [data-index="' + i + '"] img', 'src'), drawing);
    }
    const list = await page.locator('.poster').evaluateAll(async (images) => {
      await Promise.all(images.map((img) => img.decode()));
      return Promise.all(
        images.map(async (img) => {
          const blob = await (await fetch(img.src)).blob();
          return img.src.startsWith('blob:') && blob.type === 'image/webp' && img.naturalWidth >= 800;
        }),
      );
    });
    assert.deepEqual(list, [true, true, true]);
  }
  await pickAndDownload(page, 5, 'B');
  await checkPage(page);
  record('All 18 WebGL-disabled posters, picks and model download');
  await literalMetadata(page);
  await page.close();
}
try {
  await desktop();
  await narrow();
  await resolution();
  await fallback();
  assert.deepEqual(files, []);
  assert.deepEqual(errors, []);
  record('No remote requests or page errors');
  if (root) await fs.writeFile(path.join(root, 'offline-review.json'), JSON.stringify(audit, null, 2) + '\n');
} catch (error) {
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
