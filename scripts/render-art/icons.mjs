// Writes the app icons in public/icons from public/favicon.svg, with the installed Chrome: node scripts/render-art/icons.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const svg = readFileSync(new URL('../../public/favicon.svg', import.meta.url), 'utf8');
// Phones cut their own shape out of these two, so the yolk runs to the edges; the maskable one keeps the hen in the safe middle.
const fullBleed = svg.replace(' rx="17"', '');
const safe = fullBleed.replace(/(<rect[^>]*>)([\s\S]*)<\/svg>/, '$1<g transform="translate(8 8) scale(.75)">$2</g></svg>');
const ICONS = [
  ['icon-192.png', 192, svg],
  ['icon-512.png', 512, svg],
  ['icon-maskable-512.png', 512, safe],
  ['apple-touch-icon-180.png', 180, fullBleed],
];
const browser = await chromium.launch({ channel: 'chrome' });
for (const [name, size, source] of ICONS) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
  await page.screenshot({ path: fileURLToPath(new URL(`../../public/icons/${name}`, import.meta.url)), omitBackground: true });
  await page.close();
}
await browser.close();
