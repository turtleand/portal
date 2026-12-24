import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const evidence = process.env.PORTAL_QA_EVIDENCE || path.join(repo, 'docs/avatar-3d-implementation/evidence');
export const base = process.env.PORTAL_QA_BASE_URL || 'http://127.0.0.1:4391';
export const label = process.env.PORTAL_QA_LABEL || 'candidate';
export const engines = (process.env.PORTAL_QA_ENGINES || 'chromium,firefox,webkit').split(',');
export const S = {
  trigger: '[data-open-avatar-gallery]', modal: '[data-avatar-modal]', panel: '[data-avatar-modal-panel]',
  root: '[data-avatar-evolution]', stage: '[data-evolution-stage]', meta: '[data-evolution-meta]',
  title: '[data-evolution-title]', description: '[data-evolution-description]',
  close: '[data-avatar-modal-close]', play: '[data-evolution-action="play"]',
  previous: '[data-evolution-action="previous"]', next: '[data-evolution-action="next"]',
  restart: '[data-evolution-action="restart"]', model: '[data-evolution-model-host] model-viewer',
  threeDMeta: '[data-evolution-3d-meta]', threeDTitle: '[data-evolution-3d-title]',
  threeDDescription: '[data-evolution-3d-description]',
  snapshot: '[data-evolution-3d-snapshot]',
  mode: value => `[data-evolution-mode="${value}"]`, version: index => `[data-evolution-select="${index}"]`,
  threeDVersion: index => `[data-evolution-3d-select="${index}"]`,
  action: value => `[data-evolution-3d-action="${value}"]`, status: '[data-evolution-3d-status]',
};
export const manifest = JSON.parse(await fs.readFile(path.join(repo, 'src/data/avatarVersions.json'), 'utf8'));
export const threeDResource = url => /(?:model-viewer|\.glb(?:\?|$)|\.gltf(?:\?|$)|\.hdr(?:\?|$)|\.ktx2(?:\?|$)|\.basis(?:\?|$)|draco|meshopt)/i.test(url);

export async function playwright() { return import(process.env.PLAYWRIGHT_MODULE || 'playwright'); }
export async function launch(name, performance = false) {
  const api = await playwright();
  const options = { headless: true };
  if (name === 'chromium' && process.env.PORTAL_QA_CHROMIUM) {
    options.executablePath = process.env.PORTAL_QA_CHROMIUM;
    options.args = ['--no-sandbox'];
  } else if (name === 'chromium' && (performance || process.env.PORTAL_QA_CHROME === '1')) {
    options.channel = 'chrome';
    if (process.platform === 'darwin') options.args = ['--use-angle=metal'];
  }
  if (name === 'chromium' && process.env.PORTAL_QA_SOFTWARE_GL === '1') {
    options.args = [...(options.args || []).filter(arg => !arg.startsWith('--use-angle=')), '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  }
  if (name !== 'chromium') return api[name].launch(options);
  options.args = [...(options.args || []), '--mute-audio', '--enable-automation'];
  const browser = await api.chromium.launch(options);
  try {
    const cdp = await browser.newBrowserCDPSession();
    const command = await cdp.send('Browser.getBrowserCommandLine');
    await cdp.detach();
    if (!command.arguments.includes('--mute-audio')) throw Error('Expected a silent Chromium session');
    return browser;
  } catch (error) {
    await browser.close();
    throw error;
  }
}
export async function sourceHashes() {
  const sourceRoot=process.env.PORTAL_QA_SOURCE_ROOT || repo;
  const files = [
    'scripts/avatar-3d/build-models.cjs', 'scripts/avatar-3d/build-environments.cjs',
    'scripts/avatar-3d/directions.json', 'scripts/avatar-3d/inventory.json',
    'src/components/avatar/three-d-controller.js', 'src/components/avatar/wildwood-model-viewer.js',
    'src/components/avatar/evolution-controller.js', 'src/components/avatar/AnimatedAvatarGallery.astro',
    'src/components/avatar/modal-controller.js', 'src/components/avatar/AvatarGalleryModal.astro',
    'src/data/avatar3d.ts', 'src/data/avatarVersions.json', 'src/content/i18n/en.json',
    'src/content/i18n/es.json', 'package.json', 'package-lock.json', 'src/images/avatar/3d/warm.hdr',
  ];
  for (const folder of ['src/components/avatar/studio', 'scripts/avatar-3d/studio']) {
    const names = await fs.readdir(path.join(sourceRoot, folder)).catch(() => []);
    for (const name of names.sort()) {
      if (/\.[cm]?js$/.test(name)) files.push(folder + '/' + name);
    }
  }
  for (const stage of manifest) {
    const filename = `turtleand-${stage.version.slice(1)}`;
    files.push(`src/images/avatar/3d/${filename}.glb`, `src/images/avatar/3d-thumbnails/${filename}.webp`);
  }
  return Object.fromEntries(await Promise.all(files.map(async file => {
    try { return [file, createHash('sha256').update(await fs.readFile(path.join(sourceRoot, file))).digest('hex')]; }
    catch { return [file, null]; }
  })));
}
export async function writeReport(name, data) {
  await fs.mkdir(evidence, { recursive: true });
  await fs.writeFile(path.join(evidence, name), `${JSON.stringify(data, null, 2)}\n`);
}
export function check(report, name, pass, details = {}) {
  report.checks.push({ name, pass: Boolean(pass), ...details });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`);
}
export async function openGallery(page) {
  await page.locator(S.trigger).first().click();
  await page.waitForFunction(selector => document.querySelector(selector)?.getAttribute('aria-hidden') === 'false', S.modal);
  await page.waitForFunction(selector => Boolean(document.querySelector(selector)?.textContent?.match(/v0\./)), S.meta);
  // The existing modal deliberately focuses its panel in a zero-delay task.
  // Wait for that focus handoff before issuing keyboard interactions.
  await page.waitForFunction(selector => document.activeElement === document.querySelector(selector), S.panel);
}
export async function ready(page, timeout = 45000) {
  await page.waitForFunction(selector => {
    const root = document.querySelector(selector);
    return root?.dataset.modelReady === 'true' && root.dataset.modelPending === undefined;
  }, S.root, { timeout });
}
export async function version(page, index) {
  const filmstrip = await page.locator(S.root).getAttribute('data-representation') === '3d'
    && await page.locator(S.threeDVersion(index)).count() > 0;
  await page.locator(filmstrip ? S.threeDVersion(index) : S.version(index)).click();
  await page.waitForFunction(({selector, expected}) => document.querySelector(selector)?.textContent.includes(expected), {
    selector: filmstrip ? S.threeDMeta : S.meta,
    expected: manifest[index].version,
  });
}
export async function state(page) {
  return page.evaluate(S => {
    const root = document.querySelector(S.root), modal = document.querySelector(S.modal), viewer = document.querySelector(S.model);
    const caption = (threeD, twoD) => (
      (root?.dataset.representation === '3d' && document.querySelector(threeD)) || document.querySelector(twoD)
    )?.textContent;
    const visible = element => { if (!element) return false; const style=getComputedStyle(element), bounds=element.getBoundingClientRect(); return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity)>0 && bounds.width>0 && bounds.height>0; };
    const canonical = [...document.querySelectorAll('[data-evolution-layer]')].filter(visible).map(layer=>({index:layer.dataset.evolutionLayer, svg:visible(layer.querySelector('svg')), pose:layer.querySelector('svg')?.dataset.walkPose}));
    const dimensions=viewer?.loaded?viewer.getDimensions():null;
    return { mode:root?.dataset.representation, ready:root?.dataset.modelReady, open:modal?.getAttribute('aria-hidden')==='false', version:caption(S.threeDMeta,S.meta), title:caption(S.threeDTitle,S.title), description:caption(S.threeDDescription,S.description), lang:document.documentElement.lang, viewers:document.querySelectorAll('model-viewer').length, modelSrc:viewer?.dataset.modelSource || viewer?.src, loaded:viewer?.loaded, dimensions:dimensions?{x:dimensions.x,y:dimensions.y,z:dimensions.z}:null, rotating:viewer?.hasAttribute('auto-rotate'), status:document.querySelector(S.status)?.textContent, canonical, overflow:document.documentElement.scrollWidth>innerWidth, panelOverflow:document.querySelector(S.panel)?.scrollWidth>document.querySelector(S.panel)?.clientWidth };
  }, Object.fromEntries(Object.entries(S).filter(([,value])=>typeof value==='string')));
}

// Count real WebGL draw calls. This intentionally does not count rAF callbacks.
// Used only in QA browser contexts, never included in production source.
export function installDrawProbe() {
  const contexts = [], draws = [];
  window.__avatarDrawProbe = { contexts, draws };
  for (const Type of [window.WebGLRenderingContext, window.WebGL2RenderingContext].filter(Boolean)) {
    for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const original = Type.prototype[method];
      if (typeof original !== 'function') continue;
      Type.prototype[method] = function(...args) {
        let index=contexts.indexOf(this); if(index<0){index=contexts.push(this)-1;draws[index]=0;}
        draws[index]++;
        return Reflect.apply(original,this,args);
      };
    }
  }
}
