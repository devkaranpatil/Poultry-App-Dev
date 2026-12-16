// Lists the JS/CSS each route downloads on first load (production build on :5390) with transfer sizes.
import { chromium } from '@playwright/test';
const routes = ['/', '/start', '/login', '/demo', '/demo/money/cost'];
const browser = await chromium.launch();
for (const route of routes) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const sizes = [];
  page.on('response', async (r) => {
    const u = new URL(r.url());
    if (!/\/assets\/.+\.(js|css)$/.test(u.pathname)) return;
    const body = await r.body().catch(() => Buffer.alloc(0));
    sizes.push([u.pathname.replace('/assets/', ''), body.length]);
  });
  await page.goto('http://localhost:5390' + route, { waitUntil: 'networkidle' }).catch(() => {});
  const total = sizes.reduce((s, [, n]) => s + n, 0);
  const big = sizes.filter(([, n]) => n > 250_000).map(([f, n]) => `${f} ${(n / 1000).toFixed(0)}kB`);
  console.log(`${route}: ${sizes.length} files, ${(total / 1000).toFixed(0)} kB raw JS+CSS; over 250 kB: ${big.join(', ') || 'none'}`);
  await page.close();
}
await browser.close();
