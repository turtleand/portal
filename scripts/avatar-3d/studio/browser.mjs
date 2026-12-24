// The shared launcher verifies muted output before creating any page.
import { launch } from '../qa/shared.mjs';
export const openBrowser = () => launch('chromium');

export async function waitForStage(page, index) {
  await page.waitForFunction(
    (i) =>
      document.querySelector('.stage')?.getAttribute('aria-busy') === 'false' &&
      document.querySelector('canvas')?.dataset.frame === String(i),
    index,
  );
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
}
