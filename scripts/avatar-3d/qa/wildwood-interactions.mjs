// Real input, model swaps and render-time poses in the production gallery.
// The pose probe runs before a mesh draw because the viewer removes expressive
// offsets after each frame to avoid accumulating changes on the Idle mixer.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  base,
  check,
  launch,
  manifest,
  openGallery,
  ready,
  repo,
  S,
  sourceHashes,
  state,
  version,
  writeReport,
} from './shared.mjs';

const browser = await launch('chromium', true);
const report = {
  at: new Date().toISOString(),
  browser: browser.version(),
  sourceHashes: await sourceHashes(),
  checks: [],
  errors: [],
};
const button = (page, name) => page.locator(`[data-evolution-view="${name}"]`);
const model = (page) => page.locator(S.model);
const orbit = (page) => model(page).evaluate((el) => ({ ...el.studio.orbit }));
const pause = (page, ms) => page.waitForTimeout(ms);

async function open(touch, reducedMotion = 'no-preference') {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: touch ? 2 : 1,
    reducedMotion,
  });
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => report.errors.push(error.message));
  await page.goto(base + (touch ? '/?lang=es' : '/'));
  await openGallery(page);
  await page.waitForFunction(() => document.querySelectorAll('[data-evolution-svg]').length === 6);
  return page;
}

async function select3D(page, index) {
  if (index) await version(page, index);
  await page.locator(S.mode('3d')).click();
  await ready(page);
}

async function target(page, name) {
  return model(page).evaluate((el, name) => {
    const { model, camera } = el.studio;
    const rect = el.getBoundingClientRect();
    const node = model.getObjectByName(name);
    const ndc = node.getWorldPosition(node.position.clone()).project(camera);
    return [rect.left + ((ndc.x + 1) * rect.width) / 2, rect.top + ((1 - ndc.y) * rect.height) / 2];
  }, name);
}

async function probe(page) {
  await model(page).evaluate((el) => {
    const root = el.studio.model;
    const head = root.getObjectByName('HeadRig');
    const eye = root.getObjectByName('EyeRig_L');
    const tail = root.getObjectByName('TailRig');
    window.poses = [];
    eye.onBeforeRender = () => {
      const [half, closed] = eye.morphTargetInfluences;
      window.poses.push([half * 0.5 + closed, head.position.y, head.rotation.z, tail.rotation.y]);
    };
    el.studio.request();
  });
}

async function response(page, description, part) {
  await page.waitForFunction(() => window.poses.length >= 3);
  await pause(page, 1200);
  const readings = await model(page).evaluate((el) => {
    const range = (i) => {
      const values = window.poses.map((row) => row[i]);
      return Math.max(...values) - Math.min(...values);
    };
    return {
      area: el.studio.hit.area,
      frames: window.poses.length,
      blink: range(0),
      lift: range(1),
      roll: range(2),
      tail: range(3),
    };
  });
  check(
    report,
    description,
    readings.area === part &&
      readings.blink > 0.7 &&
      readings.lift > 0.02 &&
      readings.roll > 0.02 &&
      readings.tail > 0.08,
    readings,
  );
}

async function pointerAndKeyboard() {
  const page = await open(false);
  await select3D(page, 5);
  const [x, y] = await target(page, 'HeadRig');
  await probe(page);
  await page.mouse.click(x, y);
  await response(page, 'A face tap blinks, lifts and tilts the head and moves the tail', 'face');
  await pause(page, 900);
  const start = await orbit(page);
  const before = await model(page).evaluate((el) => el.studio.signal);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 115, y + 20, { steps: 10 });
  await page.mouse.up();
  await pause(page, 520);
  const end = await orbit(page);
  check(
    report,
    'Dragging rotates without firing a tap',
    Math.abs(start.yaw - end.yaw) > 10 && (await model(page).evaluate((el) => el.studio.signal)) === before,
    { start, end },
  );
  await button(page, 'night').click();
  check(
    report,
    'Night preserves the inspected angle',
    Math.abs((await orbit(page)).yaw - end.yaw) < 0.3 &&
      (await model(page).evaluate((el) => el.studio.night)),
  );
  const input = model(page).locator('.userInput');
  await input.press('Home');
  await pause(page, 650);
  const home = await orbit(page);
  check(
    report,
    'Home restores the full starting pose',
    Math.abs(home.yaw - start.yaw) < 0.05 && Math.abs(home.zoom - 1) < 0.01,
    { home },
  );
  await probe(page);
  await input.press('Enter');
  await response(page, 'Enter replays a keyboard-accessible character response', 'shell');
  await page.mouse.move(x, y);
  const zoom = async (delta) => {
    await page.mouse.wheel(0, delta);
    await pause(page, 650);
    return (await orbit(page)).zoom;
  };
  const nearest = await zoom(-15000);
  const back = await zoom(125);
  const farthest = await zoom(15000);
  const forward = await zoom(-125);
  check(
    report,
    'Wheel zoom reverses immediately at both limits',
    nearest > 1.9 &&
      nearest < 2.03 &&
      back < nearest - 0.01 &&
      farthest > 0.74 &&
      farthest < 0.81 &&
      forward > farthest + 0.01,
    { nearest, back, farthest, forward },
  );
  await button(page, 'detail').click();
  await pause(page, 470);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await pause(page, 200);
  const fixed = await model(page).evaluate((el) => el.studio.renderer.info.render.frame);
  await page.mouse.move(x + 10, y);
  await input.press('Enter');
  await pause(page, 500);
  const still = await model(page).evaluate((el) => ({
    frames: el.studio.renderer.info.render.frame,
    paused: el.paused,
    quiet: !Number.isFinite(el.studio.signal),
  }));
  check(
    report,
    'Reduced motion cancels an active reaction and stays still on hover or Enter',
    still.quiet && still.paused && fixed === still.frames,
    { fixed, still },
  );
  await page.close();
}

async function touchAndDetails() {
  const page = await open(true);
  await select3D(page, 5);
  await probe(page);
  await page.touchscreen.tap(...(await target(page, 'ShellRig')));
  await response(page, 'Touch activates the shell on a 390px Spanish viewport', 'shell');
  await button(page, 'detail').tap();
  for (const i of [5, 0, 1, 2, 3, 4]) {
    if (i !== 5) {
      await version(page, i);
      await ready(page);
    }
    await pause(page, i === 0 ? 3200 : 200);
    const expected = ['Iris', 'Núcleo', 'Reloj', 'Enlace', 'Pistón', 'Brújula'][i];
    const info = await model(page).evaluate((el) => ({
      paused: el.paused,
      index: el.studio.index,
      center: [el.studio.goal.x, el.studio.goal.y, el.studio.goal.z],
    }));
    check(
      report,
      `${manifest[i].version} holds the ${expected} detail`,
      info.paused &&
        info.index === i &&
        (await button(page, 'detail').textContent()) === expected &&
        (await button(page, 'detail').getAttribute('aria-pressed')) === 'true',
      info,
    );
  }
  await button(page, 'body').tap();
  await page.waitForFunction((s) => !document.querySelector(s).paused, S.model);
  check(
    report,
    'Returning to the full body resumes Idle and the tour',
    (await state(page)).version.includes(manifest[4].version),
  );
  await page.close();
}

async function recovery() {
  for (const mismatch of [true, false]) {
    const page = await open(false, 'reduce');
    const file = 'turtleand-' + manifest[mismatch ? 5 : 0].version.slice(1) + '.glb';
    const invalid = await readFile(path.join(repo, 'src/images/avatar/3d', file));
    if (!mismatch) {
      const offset = invalid.indexOf('"TailRig"');
      assert(offset > 0);
      invalid.write('"OldTail"', offset);
    }
    await page.route(
      /\.glb(?:\?|$)/,
      (route) => route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: invalid }),
      { times: 1 },
    );
    await page.locator(S.mode('3d')).click();
    const retry = page.locator(S.action('retry'));
    await retry.waitFor({ state: 'visible' });
    const fallback = await state(page);
    await retry.click();
    await ready(page);
    const restored = await state(page);
    check(
      report,
      (mismatch ? 'Wrong-stage GLB' : 'Missing joint') +
        ' shows the matching 2D drawing and recovers on retry',
      fallback.ready === 'false' &&
        fallback.canonical.some((entry) => entry.index === '0' && entry.svg) &&
        restored.version.includes(manifest[0].version) &&
        restored.loaded &&
        restored.viewers === 1,
    );
    await page.close();
  }
}

async function materialHandoff() {
  const page = await open(false, 'reduce');
  await select3D(page, 2);
  await model(page).evaluate(({ studio }) => {
    const materials = new Set();
    studio.model.traverse((node) => {
      if (node.isMesh) materials.add(node.material);
    });
    const programs = studio.renderer.info.programs
      .filter((program) => program.cacheKey.includes('studio-'))
      .map((program) => program.id);
    window.handoff = { programs, materials: materials.size, disposed: 0 };
    for (const material of materials) {
      material.addEventListener('dispose', () => window.handoff.disposed++, { once: true });
    }
  });
  await version(page, 3);
  await ready(page);
  const result = await model(page).evaluate(({ studio }) => {
    const { programs, materials, disposed } = window.handoff;
    const reused = studio.renderer.info.programs.filter((program) => programs.includes(program.id)).length;
    return { reused, materials, disposed, pending: studio.retiring.size };
  });
  check(
    report,
    'The next model reuses studio shaders and releases every outgoing material',
    result.reused > 0 && result.materials > 0 && result.materials === result.disposed && result.pending === 0,
    result,
  );
  await page.close();
}

async function buffers() {
  const page = await open(false, 'reduce');
  const cycles = [];
  for (let i = 0; i < 5; i++) {
    await select3D(page, 5);
    await pause(page, 150);
    const before = await model(page).evaluate((el) => {
      window.stageProbe = el.studio;
      return el.studio.renderer.info.memory.textures;
    });
    await page.locator(S.close).click();
    await pause(page, 500);
    const after = await page.evaluate(() => {
      const { renderer, model, rig, retiring } = window.stageProbe;
      return {
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs.length,
        cleared: !model && !rig && retiring.size === 0,
      };
    });
    cycles.push({ before, ...after });
    if (i < 4) await openGallery(page);
  }
  check(
    report,
    'Repeated close releases the model and intermediate render targets',
    cycles.every((row) => row.cleared && row.textures <= row.before - 3) &&
      cycles.at(-1).programs <= cycles[1].programs,
    { cycles },
  );
  await page.close();
}

try {
  for (const run of [pointerAndKeyboard, touchAndDetails, recovery, materialHandoff, buffers]) {
    try {
      await run();
    } catch (error) {
      report.errors.push(run.name + ' · ' + error.message);
    }
    await writeReport('wildwood-interactions.json', report);
  }
  assert.deepEqual(report.errors, []);
  assert(report.checks.every((row) => row.pass));
} finally {
  await browser.close();
}
