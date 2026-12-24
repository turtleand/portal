// Freeze the actual, neutral WebGL view. The fallback pictures and lineup
// are never used as surfaces, sprites or production filmstrip thumbnails.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp-avatar';
import { manifest, repo } from '../qa/shared.mjs';
import { openBrowser, waitForStage } from './browser.mjs';
import { output } from './export.cjs';
import { sets } from './looks.cjs';
import { markup, pack, signature } from './package.cjs';
import { referenceFrame } from './review/scene.js';

const letters = Object.keys(sets);
const width = 600,
  height = 530,
  dpr = 2;
const base = (stage) => 'turtleand-' + stage.version.slice(1);
const data = (bytes, format = 'webp') => 'data:image/' + format + ';base64,' + bytes.toString('base64');
const html = (string) => string.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

async function posters(context) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 250));
  });
  // Render from the current source even if an older review is still on disk.
  // Publish the new file atomically when all 18 poster frames are available.
  await page.setContent(markup());
  await waitForStage(page, manifest.length - 1);
  await page.addStyleTag({
    content: `
    html,body { margin:0; padding:0; overflow:hidden; }
    .stage,main.wrap { width:${width * letters.length}px; height:${height}px; border-radius:0; }
    header,.heading,.toolbar,.footer,.set-head,.set-footer,.stage::after,article::before { display:none!important; }
    .stage article { border:0!important; }
  `,
  });
  const rows = [];
  for (const [index, stage] of manifest.entries()) {
    await page.evaluate((i) => document.querySelectorAll('#timeline button')[i].click(), index);
    await waitForStage(page, index);
    assert.deepEqual(errors, []);
    const clip = { x: 0, y: 0, width: width * letters.length, height };
    const frame = await page.screenshot({ clip });
    await page.evaluate(() => document.querySelector('[data-angle=detail]').click());
    await waitForStage(page, index);
    const closeUp = await page.screenshot({ clip });
    await page.evaluate(() => document.querySelector('[data-angle=body]').click());
    await waitForStage(page, index);
    assert.deepEqual(errors, []);
    const original = path.join(repo, 'src/images/avatar/evolution', base(stage) + '.svg');
    const ink = await sharp(original, { density: 230 }).resize(900).trim().png().toBuffer();
    const row = {
      stage,
      ref: data(ink, 'png'),
      vector: data(await fs.readFile(original), 'svg+xml'),
      views: [],
      details: [],
    };
    for (const [i, letter] of letters.entries()) {
      const tile = (image) =>
        sharp(image)
          .extract({ left: i * width * dpr, top: 0, width: width * dpr, height: height * dpr })
          .webp({ quality: 93, smartSubsample: true, effort: 5 })
          .toBuffer();
      const picture = await tile(frame);
      const detail = await tile(closeUp);
      const { channels } = await sharp(picture).stats();
      assert(channels[1].stdev > 13, 'Blank render for ' + stage.version + ' ' + letter);
      assert(!detail.equals(picture) && (await sharp(detail).stats()).channels[1].stdev > 13);
      await fs.writeFile(path.join(output, letter, base(stage) + '.webp'), picture);
      row.views.push(data(picture));
      row.details.push(data(detail));
    }
    rows.push(row);
    console.log('Rendered', stage.version, letters.join(' / '));
  }
  await page.close();
  return rows;
}

async function lineup(context, rows, detail = false) {
  const page = await context.newPage();
  const label = { A: 'Warm enamel', B: 'Natural scales', C: 'Polished bevels' };
  const cols = letters
    .map(
      (letter) => `<div class="name ${letter}"><b>${letter}</b><div>${sets[letter].name}
    <small>${label[letter]}</small></div></div>`,
    )
    .join('');
  const strips = rows
    .map(
      ({ stage, ref, vector, views, details }, i) => `
    <section>
      <div class="source">
        <div><code>${stage.version}</code>${html(stage.title)}</div>
        ${detail ? `<div class="detail"><img src="${vector}" style="${referenceFrame(i)}"></div>` : `<img src="${ref}">`}
      </div>
      ${(detail ? details : views).map((img) => `<img class="render" src="${img}">`).join('')}
    </section>`,
    )
    .join('');
  await page.setContent(`<!doctype html><meta charset="utf-8">
  <style>
    * {box-sizing:border-box}
    body {margin:0;background:#091416;color:#f7f5e9;font:28px Georgia,serif}
    main {width:1558px;padding:0 32px 32px;background:radial-gradient(ellipse at 43% 0%,#162e2d,transparent 38%)}
    header,section {display:grid;grid-template-columns:345px repeat(3,382px);gap:1px}
    header {height:122px;align-items:center}
    section {margin-bottom:9px;overflow:hidden;border-radius:15px;background:#304140}
    .name {display:flex;align-items:center;gap:14px;padding-left:24px;letter-spacing:-.03em}
    b,code {font:500 15px ui-monospace,monospace;letter-spacing:.045em}
    b {border-radius:50%;display:grid;place-content:center;width:38px;height:38px;border:1px solid currentColor;color:var(--hue)}
    .A{--hue:#f5c585}.B{--hue:#b4df9f}.C{--hue:#a1e1f8}
    small {display:block;font:15px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;color:#adbfbd;letter-spacing:0;margin-top:4px}
    .brand{font-size:34px;letter-spacing:-.04em;padding-left:20px}
    .source {display:flex;flex-direction:column;background:radial-gradient(ellipse at 52% 56%,#fffaf0,#e4e2d0);color:#20372e;
      height:312px;padding:17px 21px 16px;font:500 18px/1.2 -apple-system,BlinkMacSystemFont,sans-serif}
    .source div {letter-spacing:-.025em}
    code {display:block;margin:0 0 3px;font-size:13px;color:#516a5e}
    .source img {width:100%;height:231px;object-fit:contain;align-self:center;margin-top:9px}
    .detail {position:relative;overflow:hidden;flex:1;margin:13px -21px -16px;border-top:1px solid #ccd2c1}
    .detail img {position:absolute;top:50%;left:50%;width:calc(335px * var(--scale));height:auto;margin:0;transform:translate(var(--cx),var(--cy))}
    .render {display:block;width:382px;height:312px;object-fit:cover}
  </style>
  <main><header><div class="brand">Turtleand<small>${detail ? 'Details from the drawings · 2D' : 'Original drawings · 2D'}</small></div>${cols}</header>${strips}</main>`);
  await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
  await page.locator('main').screenshot({ path: path.join(output, detail ? 'Details.png' : 'Lineup.png') });
  await page.close();
}
const browser = await openBrowser();
try {
  const context = await browser.newContext({
    viewport: { width: 1800, height: 780 },
    deviceScaleFactor: dpr,
    reducedMotion: 'reduce',
    offline: true,
    serviceWorkers: 'block',
  });
  const stamp = signature();
  const rows = await posters(context);
  await lineup(context, rows);
  await lineup(context, rows, true);
  assert.equal(signature(), stamp, 'Model or renderer changed during capture');
  await fs.writeFile(
    path.join(output, 'renders.json'),
    JSON.stringify({ signature: stamp, views: letters.length * rows.length }) + '\n',
  );
  pack();
} finally {
  await browser.close();
}
