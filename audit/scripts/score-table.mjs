// Builds the per-route score table for FINDINGS.md / REPORT.md from the raw audit output.
// Usage: node audit/scripts/score-table.mjs [rawDir=audit/raw]
import fs from 'node:fs';
import path from 'node:path';
const raw = path.resolve(process.argv[2] || 'audit/raw');
const read = (p) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null);
const lh = {};
for (const mode of ['mobile', 'desktop']) {
  for (const r of read(path.join(raw, `unlighthouse-${mode}`, 'scores.json')) || []) (lh[r.route] ??= {})[mode] = r;
  const home = read(path.join(raw, 'lighthouse-home', `${mode}.json`));
  if (home) {
    const c = home.categories, a = home.audits;
    (lh['/'] ??= {})[mode] = { perf: Math.round(c.performance.score * 100), a11y: Math.round(c.accessibility.score * 100), bp: Math.round(c['best-practices'].score * 100), seo: Math.round(c.seo.score * 100), CLS: a['cumulative-layout-shift'].displayValue, tool: 'lighthouse' };
  }
}
const axe = {};
for (const [scheme, file] of [['light', 'axe-summary.json'], ['dark', 'dark/axe-summary.json']]) {
  for (const x of read(path.join(raw, file)) || []) {
    const n = (x.violations || []).reduce((s, v) => s + v.nodes, 0);
    const key = x.route + (x.label.endsWith('answered') ? ' (answered)' : '');
    ((axe[key] ??= {})[scheme] ??= {})[x.width] = n;
  }
}
const routes = [...new Set([...Object.keys(lh), ...Object.keys(axe)])].sort();
const fmt = (r) => (r ? `${r.perf} / ${r.a11y} / ${r.bp} / ${r.seo}` : '–');
const ax = (o) => (o ? `${o[1440] ?? '–'} · ${o[390] ?? '–'}` : '–');
console.log('| Route | Lighthouse mobile P / A / BP / SEO | CLS mobile | Lighthouse desktop P / A / BP / SEO | axe light (1440 · 390) | axe dark (1440 · 390) |');
console.log('|---|---|---|---|---|---|');
for (const r of routes) {
  const l = lh[r] || {};
  console.log(`| \`${r}\` | ${fmt(l.mobile)} | ${l.mobile?.CLS ?? '–'} | ${fmt(l.desktop)} | ${ax(axe[r]?.light)} | ${ax(axe[r]?.dark)} |`);
}
