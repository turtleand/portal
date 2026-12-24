// Optional silent comparison reel. Stream lossless browser captures into
// FFmpeg, avoiding a folder of intermediate stills or a site dependency.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { once } from 'node:events';
import { build } from 'esbuild';
import { openBrowser } from './browser.mjs';
import { repo } from '../qa/shared.mjs';
import { assets, signature } from './package.cjs';
import { output } from './export.cjs';

const fps = 30;
const seconds = 8;
const dest = path.join(output, 'Showreel.mp4');
const scratch = path.join(output, `.showreel-${process.pid}.mp4`);
const signatureAtStart = signature();
const art = assets();
if (art.stages.length !== 6) throw Error('Choreograph a camera path for each stage before rendering');
const source = await build({
  entryPoints: [path.join(import.meta.dirname, 'review/film.js')],
  format: 'iife',
  target: 'es2022',
  bundle: true,
  write: false,
});
const icon = await fs.readFile(path.join(repo, 'public/favicon.svg'), 'base64');
const browser = await openBrowser();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, offline: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 250));
  });
  await page.setContent(`<!doctype html><meta charset="utf-8">
    <img hidden id="logo" src="data:image/svg+xml;base64,${icon}">
    <canvas id="film"></canvas>
    <script type="application/json" id="assets">${JSON.stringify(art).replaceAll('<', '\\u003c')}</script>`);
  await page.addScriptTag({ content: source.outputFiles[0].text });
  async function* render() {
    for (const [k, avatar] of art.stages.entries()) {
      await page.evaluate((i) => window.selectStage(i), k);
      for (let n = 0; n < seconds * fps; n++) {
        const frame = await page.evaluate((t) => window.renderFilm(t), n / fps);
        if (errors.length) throw Error(errors.join('\n'));
        yield Buffer.from(frame, 'base64');
      }
      console.log('Rendered', avatar.version, seconds * fps, 'frames');
    }
  }
  const ffmpeg = spawn(
    process.env.FFMPEG_PATH || 'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-n',
      '-f',
      'image2pipe',
      '-framerate',
      String(fps),
      '-vcodec',
      'png',
      '-i',
      'pipe:0',
      '-an',
      '-vf',
      'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-c:v',
      'libx264',
      '-threads',
      '6',
      '-preset',
      'slow',
      '-crf',
      '14',
      '-g',
      '60',
      '-profile:v',
      'high',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-movflags',
      '+faststart',
      scratch,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  );
  try {
    const [[status]] = await Promise.all([once(ffmpeg, 'close'), pipeline(render(), ffmpeg.stdin)]);
    if (status !== 0) throw Error('FFmpeg failed. Check that your installation includes libx264.');
    if (signature() !== signatureAtStart) throw Error('Models or lighting changed during capture');
    await fs.rename(scratch, dest);
  } finally {
    if (ffmpeg.exitCode === null) ffmpeg.kill();
    await fs.rm(scratch, { force: true });
  }
} finally {
  await browser.close();
}
