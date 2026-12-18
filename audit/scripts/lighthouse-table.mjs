// Reads every Unlighthouse lighthouse.json under audit/raw/unlighthouse-<mode>/reports and prints a per-route table.
import fs from 'node:fs';
import path from 'node:path';
const mode = process.argv[2];
const base = path.resolve(import.meta.dirname, '..', 'raw', `unlighthouse-${mode}`, 'reports');
const rows = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else if (f.name === 'lighthouse.json') {
      const j = JSON.parse(fs.readFileSync(p, 'utf8'));
      const c = j.categories, a = j.audits;
      const route = '/' + path.relative(base, path.dirname(p)).split(path.sep).join('/');
      rows.push({
        route: route === '/_index' || route === '/' ? '/' : route,
        perf: Math.round(c.performance.score * 100), a11y: Math.round(c.accessibility.score * 100),
        bp: Math.round(c['best-practices'].score * 100), seo: Math.round(c.seo.score * 100),
        LCP: a['largest-contentful-paint'].displayValue, FCP: a['first-contentful-paint'].displayValue,
        TBT: a['total-blocking-time'].displayValue, CLS: a['cumulative-layout-shift'].displayValue,
        a11yFails: Object.values(a).filter((x) => j.categories.accessibility.auditRefs.some((r) => r.id === x.id) && x.score === 0).map((x) => x.id).join(' '),
      });
    }
  }
};
walk(base);
rows.sort((x, y) => x.route.localeCompare(y.route));
fs.writeFileSync(path.resolve(base, '..', 'scores.json'), JSON.stringify(rows, null, 2));
for (const r of rows) console.log(Object.values(r).join(' | '));
