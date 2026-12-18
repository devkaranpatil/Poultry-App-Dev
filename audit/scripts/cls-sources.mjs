// Records every layout shift (value and the elements that moved) on a route at phone width, throttled like
// Lighthouse mobile (4x CPU, slow network), so late-arriving content shows up as it does for a real phone.
import { chromium, devices } from '@playwright/test';
const route = process.argv[2] || '/demo/money/report';
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 412, height: 823 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
await page.addInitScript(() => {
  window.__shifts = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue;
      window.__shifts.push({
        t: Math.round(e.startTime), value: +e.value.toFixed(4),
        sources: (e.sources || []).map((s) => {
          const n = s.node;
          const desc = n ? `${n.nodeName.toLowerCase()}${n.id ? '#' + n.id : ''}.${String(n.className || '').split(' ').slice(0, 3).join('.')} "${(n.textContent || '').trim().slice(0, 40)}"` : '(gone)';
          return `${desc} y ${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)} h ${Math.round(s.previousRect.height)}→${Math.round(s.currentRect.height)}`;
        }),
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
});
await page.goto('http://localhost:5390' + route, { waitUntil: 'load', timeout: 90_000 });
await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
await page.waitForTimeout(3000);
const shifts = (await page.evaluate(() => window.__shifts)) ?? [];
console.log('url', page.url());
const total = shifts.reduce((s, x) => s + x.value, 0);
console.log(`${route}: total ${total.toFixed(3)} from ${shifts.length} shifts`);
for (const s of shifts.filter((x) => x.value >= 0.005)) console.log(`  t=${s.t}ms +${s.value}\n    ${s.sources.join('\n    ')}`);
await browser.close();
