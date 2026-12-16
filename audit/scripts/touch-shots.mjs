// Phone screenshots with touch on (pointer: coarse), for checking the 44 px controls in place.
import { chromium } from '@playwright/test';
import path from 'node:path';
const out = path.resolve(import.meta.dirname, '..', 'after');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'reduce' });
for (const route of process.argv.slice(2)) {
  const page = await ctx.newPage();
  await page.goto('http://localhost:5390' + route, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(800);
  const name = route === '/' ? 'home' : route.slice(1).replace(/\//g, '-');
  await page.screenshot({ path: path.join(out, `${name}-390-touch.png`) });
  await page.close();
}
await browser.close();
