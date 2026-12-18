// Lists interactive elements under 44 px on a touch phone (390 px, hasTouch, so `pointer: coarse` applies).
import { chromium } from '@playwright/test';
const routes = process.argv.slice(2).length ? process.argv.slice(2) : ['/', '/demo', '/demo/money/earnings', '/login'];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, reducedMotion: 'reduce' });
for (const route of routes) {
  const page = await ctx.newPage();
  await page.goto('http://localhost:5390' + route, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=radio], [role=tab], [role=slider], [role=checkbox], [role=switch]')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(e).visibility === 'hidden') return false;
        if (e.tagName === 'A' && getComputedStyle(e).display === 'inline' && e.parentElement?.closest('p, li, dd, span')) return false;
        return r.width < 43.5 || r.height < 43.5;
      })
      .map((e) => {
        const r = e.getBoundingClientRect();
        const name = (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 36);
        return `${Math.round(r.width)}x${Math.round(r.height)} ${e.tagName.toLowerCase()} "${name}"` + (name ? '' : ` ${e.outerHTML.slice(0, 240)}`);
      })
  );
  console.log(`${route} (pointer coarse: ${coarse}): ${small.length} under 44 px`);
  for (const s of [...new Set(small)]) console.log('   ', s);
  await page.close();
}
await browser.close();
