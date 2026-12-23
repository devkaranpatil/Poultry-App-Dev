// Builds the state landing pages: /poultry-farm-cost/<state>/ for every state with NABARD unit costs, an index page,
// sitemap.xml and robots.txt. Static HTML written into dist/ after `vite build`, so search engines and slow phones get
// real content without running the app. Only sourced figures: NABARD unit costs with their documents, the scheme
// rules in datasets/csv, and NASA POWER district climate. Nothing is estimated here.
//
//   node scripts/statePages.mjs            (runs as part of npm run build)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://kukkut.pages.dev';
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const BIRD = { broiler: 'Broiler (meat)', 'layer-cage': 'Layer, cages', 'layer-floor': 'Layer, floor', desi: 'Desi / improved backyard' };

/** RFC 4180 CSV: quoted fields, commas and doubled quotes inside quotes, CRLF or LF. Returns one object per row. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  return body.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((key, i) => [key, r[i]])));
}

export const slugify = (state) => state.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const rupees = (value) => `₹${Math.round(Number(value)).toLocaleString('en-IN')}`;

function readCsv(name) {
  return parseCsv(fs.readFileSync(path.join(ROOT, 'datasets', 'csv', name), 'utf8'));
}

export function loadStateData() {
  const costs = readCsv('nabard_poultry_unit_costs.csv').filter((row) => Number(row.unit_cost_inr) > 0);
  const schemes = readCsv('poultry_scheme_rules.csv');
  const climateRows = readCsv('district_climate_monthly.csv');
  const climate = {};
  for (const row of climateRows) {
    const month = MONTHS.indexOf(row.month);
    if (month < 0) continue;
    const state = (climate[row.state] ??= { districts: new Set(), meanByMonth: Array.from({ length: 12 }, () => []), rainByMonth: Array.from({ length: 12 }, () => []) });
    state.districts.add(row.district);
    // t2m_max_c is NASA POWER's highest HOURLY reading of the month (datasets/README.md), not a daily maximum:
    // the mean temperature is the honest figure to show.
    state.meanByMonth[month].push(Number(row.t2m_mean_c));
    state.rainByMonth[month].push(Number(row.precip_mm_per_day));
  }
  const states = [...new Set(costs.map((row) => row.state))].sort((a, b) => a.localeCompare(b));
  return { costs, schemes, climate, states };
}

const mean = (values) => (values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null);

function climateSummary(state, data) {
  const c = data.climate[state];
  if (!c) return null;
  const means = c.meanByMonth.map(mean);
  const hottest = means.reduce((best, value, i) => (value !== null && (best === -1 || value > means[best]) ? i : best), -1);
  const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const rain = c.rainByMonth.map(mean).reduce((sum, perDay, i) => sum + (perDay ?? 0) * daysInMonth[i], 0);
  return { districts: c.districts.size, hottestMonth: MONTH_NAMES[hottest], hottestMean: means[hottest], rainMm: rain };
}

const STYLE = `
  :root { --green: #1d5b44; --ink: #1c2b24; --muted: #55645c; --line: #dfe9e2; --bg: #f7faf4; --gold: #e6ac2d; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', 'Noto Sans', sans-serif; color: var(--ink); background: var(--bg); line-height: 1.55; }
  a { color: var(--green); }
  header, main, footer { max-width: 980px; margin: 0 auto; padding: 0 16px; }
  header { display: flex; align-items: center; justify-content: space-between; padding-top: 16px; padding-bottom: 16px; }
  header a.brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 20px; text-decoration: none; color: var(--ink); }
  nav.crumbs { font-size: 14px; color: var(--muted); margin-top: 8px; }
  h1 { font-size: clamp(28px, 5vw, 40px); line-height: 1.15; margin: 12px 0; }
  h2 { font-size: 22px; margin: 36px 0 8px; }
  .lead { font-size: 18px; color: var(--muted); max-width: 46em; }
  .facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 20px 0; }
  .fact { background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 14px; }
  .fact b { display: block; font-size: 22px; }
  .fact span { font-size: 13px; color: var(--muted); }
  .table { overflow-x: auto; background: #fff; border: 1px solid var(--line); border-radius: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 15px; min-width: 560px; }
  th, td { padding: 10px 12px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
  th { font-size: 13px; color: var(--muted); font-weight: 600; background: #fbfdf9; }
  td.n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .cta { display: flex; flex-wrap: wrap; gap: 10px; margin: 24px 0; }
  .btn { display: inline-block; padding: 12px 18px; border-radius: 10px; font-weight: 700; text-decoration: none; }
  .btn.primary { background: var(--green); color: #fff; }
  .btn.ghost { border: 1.5px solid var(--green); }
  ul.schemes li { margin: 10px 0; }
  .note { font-size: 14px; color: var(--muted); }
  .states { columns: 3 180px; padding-left: 18px; }
  footer { margin-top: 48px; padding-top: 16px; padding-bottom: 40px; border-top: 1px solid var(--line); font-size: 13px; color: var(--muted); }
`;

const LOGO = `<svg width="32" height="32" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="17" fill="#FFC21F"/><g transform="translate(2.6 1.2) scale(.92)"><g fill="#E0301E"><circle cx="38.6" cy="13.6" r="3.7"/><circle cx="44.2" cy="10.4" r="4.2"/><circle cx="49.8" cy="13.4" r="3.5"/><ellipse cx="53.2" cy="33.2" rx="2.9" ry="4.2"/></g><path d="M53 21.2 61 25.6 53 29.6Z" fill="#F07A13"/><path d="M27 52v7.2M37.5 52v7.2" stroke="#F07A13" stroke-width="3.2" stroke-linecap="round"/><path d="M8 22C7 42 16 55 32.5 55 46.5 55 54 45.5 54 33V24.5C54 17.6 49.6 13.5 44 13.5 38 13.5 34.300 17.5 33.6 23 32.800 29 28.5 32 22 29.5 17 27.5 13.5 23 8 22Z" fill="#0B3B26"/><path d="M19.5 41.6C19.5 37 23.800 33.800 29 33.800 35.6 33.800 41.800 37.6 41.800 41.6 41.800 45.6 35.6 49.200 29 49.200 23.800 49.200 19.5 46.200 19.5 41.6Z" fill="#FFF8E7"/><circle cx="46.6" cy="22.6" r="2.5" fill="#FFF8E7"/></g></svg>`;

function page({ title, description, canonical, body, jsonLd }) {
  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta name="theme-color" content="#1d5b44">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${SITE}/og-image.jpg">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>
<style>${STYLE}</style>
</head>
<body>
<header><a class="brand" href="/">${LOGO}Kukkut</a><a href="/start">Free estimate</a></header>
<main>${body}</main>
<footer>Kukkut is a free planning tool. Figures here are copied from the cited official documents; your own costs will differ. Not financial advice: check current rates and scheme rules with your bank and the state animal husbandry department. <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/cookies">Cookies</a></footer>
<script>(function(){var h=location.hostname;if(h==='localhost'||h==='127.0.0.1'||h==='[::1]')return;var s=document.createElement('script');s.defer=true;s.src='https://static.cloudflareinsights.com/beacon.min.js';s.setAttribute('data-cf-beacon','{"token": "d3e05acdfc694a8da3adda04d4393df0"}');document.body.appendChild(s);})();</script>
</body>
</html>
`;
}

export function renderStatePage(state, data) {
  const slug = slugify(state);
  const canonical = `${SITE}/poultry-farm-cost/${slug}/`;
  const rows = data.costs
    .filter((row) => row.state === state)
    .sort((a, b) => b.year.localeCompare(a.year) || a.bird_type.localeCompare(b.bird_type) || Number(a.birds) - Number(b.birds));
  const perBird = rows.filter((row) => Number(row.birds) > 0).map((row) => Number(row.unit_cost_inr) / Number(row.birds));
  const years = [...new Set(rows.map((row) => row.year))];
  const climate = climateSummary(state, data);
  const schemes = data.schemes.filter((s) => !s.state || s.state === state);
  const stateSchemes = schemes.filter((s) => s.state === state);

  const facts = [
    [`${rows.length}`, 'NABARD unit cost models'],
    perBird.length ? [`${rupees(Math.min(...perBird))} – ${rupees(Math.max(...perBird))}`, 'unit cost per bird, all models'] : null,
    [years.join(', '), 'NABARD cost year'],
    climate ? [`${climate.hottestMean.toFixed(1)} °C`, `mean temperature in ${climate.hottestMonth}, the hottest month (${climate.districts} districts)`] : null,
  ]
    .filter(Boolean)
    .map(([value, label]) => `<div class="fact"><b>${esc(value)}</b><span>${esc(label)}</span></div>`)
    .join('');

  const table = `<div class="table"><table><thead><tr><th>Birds</th><th>System</th><th class="n">Flock</th><th class="n">Unit cost</th><th class="n">Per bird</th><th class="n">Repay</th><th>Source</th></tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr><td>${esc(BIRD[row.bird_type] ?? row.bird_type)}</td><td>${esc(row.system)}</td><td class="n">${Number(row.birds).toLocaleString('en-IN')}</td><td class="n">${rupees(row.unit_cost_inr)}</td><td class="n">${Number(row.birds) > 0 ? rupees(Number(row.unit_cost_inr) / Number(row.birds)) : '–'}</td><td class="n">${esc(row.repayment_years ? `${row.repayment_years} yr` : '–')}</td><td class="n">${row.source_url ? `<a href="${esc(row.source_url)}" rel="nofollow noopener" title="${esc(row.source_document)}">NABARD ${esc(row.year)}</a>` : `<span title="${esc(row.source_document)}">NABARD ${esc(row.year)}</span>`}</td></tr>`
    )
    .join('')}</tbody></table></div>`;

  const schemeList = `<ul class="schemes">${schemes
    .map((s) => {
      const share = s.percent_general ? `${s.percent_general}% subsidy${s.percent_sc_st && s.percent_sc_st !== s.percent_general ? ` (${s.percent_sc_st}% for SC/ST)` : ''}` : '';
      const cap = Number(s.cap_inr) > 0 ? `, up to ${rupees(s.cap_inr)}` : '';
      const where = s.state ? state : 'all India';
      const verified = s.verified === 'true' ? '' : ' <em>(rule not yet verified against the latest notification)</em>';
      return `<li><strong>${esc(s.scheme)}</strong> (${esc(where)}): ${esc(s.unit)}${share ? `. ${esc(share)}${esc(cap)}` : ''}.${verified} ${s.source_url ? `<a href="${esc(s.source_url)}" rel="nofollow noopener">Source</a>` : ''}</li>`;
    })
    .join('')}</ul>`;

  const climateText = climate
    ? `<h2>Climate</h2><p>Across ${climate.districts} districts of ${esc(state)}, the hottest month is ${esc(climate.hottestMonth)}, with a mean temperature of ${climate.hottestMean.toFixed(1)} °C, and the average yearly rainfall is about ${Math.round(climate.rainMm).toLocaleString('en-IN')} mm (NASA POWER, district averages). Afternoons are much hotter than the mean, and heat stress cuts broiler growth and egg output, so shed orientation, roof insulation and ventilation matter; Kukkut checks heat stress month by month for your district.</p>`
    : '';

  const body = `
<nav class="crumbs"><a href="/">Kukkut</a> › <a href="/poultry-farm-cost/">Poultry farm cost by state</a> › ${esc(state)}</nav>
<h1>Poultry farm cost in ${esc(state)}</h1>
<p class="lead">What NABARD's ${esc(state)} regional office allows for a poultry unit when banks finance it, the schemes that can pay part of the cost, and the local climate. Then plan your own shed, with your own prices, in a few minutes.</p>
<div class="facts">${facts}</div>
<div class="cta"><a class="btn primary" href="/start">Plan your own farm, free</a><a class="btn ghost" href="/demo/money/cost">See a worked example</a></div>
<h2>NABARD unit costs for ${esc(state)}</h2>
<p class="note">The unit cost is what a bank accepts as the project cost for a loan: shed, equipment and the first batch. Each row is copied from the NABARD document linked beside it.</p>
${table}
<h2>Schemes that can apply</h2>
<p class="note">${stateSchemes.length ? `${stateSchemes.length} ${esc(state)} scheme${stateSchemes.length === 1 ? '' : 's'} and the national ones.` : `No ${esc(state)}-specific poultry scheme is in Kukkut's data yet; the national ones are below.`} Kukkut checks each rule against your farm and tells you which you qualify for.</p>
${schemeList}
${climateText}
<h2>Plan a farm in ${esc(state)}</h2>
<p>Kukkut works out the shed size for your flock, the cost against these NABARD norms, the subsidy you qualify for, returns, the bank loan and repayment, and a report you can take to the bank, in English, Hindi or Marathi.</p>
<div class="cta"><a class="btn primary" href="/start">Start a free estimate</a></div>`;

  const minPerBird = perBird.length ? rupees(Math.min(...perBird)) : null;
  const description = `NABARD unit costs for poultry farms in ${state} (${years.join(', ')}): ${rows.length} models${minPerBird ? ` from ${minPerBird} a bird` : ''}, the subsidy schemes that apply${climate ? `, and ${state}'s climate` : ''}. Plan your own farm free.`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', name: `Poultry farm cost in ${state}`, url: canonical, description, inLanguage: 'en-IN', isPartOf: { '@type': 'WebSite', name: 'Kukkut', url: `${SITE}/` } },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Kukkut', item: `${SITE}/` },
          { '@type': 'ListItem', position: 2, name: 'Poultry farm cost by state', item: `${SITE}/poultry-farm-cost/` },
          { '@type': 'ListItem', position: 3, name: state, item: canonical },
        ],
      },
    ],
  };
  return page({ title: `Poultry farm cost in ${state}: NABARD unit costs and schemes | Kukkut`, description, canonical, body, jsonLd });
}

function renderIndex(data) {
  const canonical = `${SITE}/poultry-farm-cost/`;
  const body = `
<nav class="crumbs"><a href="/">Kukkut</a> › Poultry farm cost by state</nav>
<h1>Poultry farm cost by state</h1>
<p class="lead">NABARD unit costs, subsidy schemes and climate for ${data.states.length} states, each figure with its source. Pick your state.</p>
<ul class="states">${data.states.map((state) => `<li><a href="/poultry-farm-cost/${slugify(state)}/">${esc(state)}</a></li>`).join('')}</ul>
<div class="cta"><a class="btn primary" href="/start">Plan your own farm, free</a></div>`;
  const jsonLd = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Poultry farm cost by state', url: canonical };
  return page({
    title: 'Poultry farm cost by state in India: NABARD unit costs | Kukkut',
    description: `NABARD poultry unit costs, subsidy schemes and climate for ${data.states.length} Indian states, with sources. Plan your own poultry farm free.`,
    canonical,
    body,
    jsonLd,
  });
}

// Search engines and AI answer engines are welcome on the public pages; signed-in pages are not for indexing. The AI
// crawlers are named so the choice is explicit (they are allowed by "*" anyway).
const AI_CRAWLERS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot-Extended', 'CCBot'];
const PRIVATE_PATHS = ['/admin', '/account', '/dashboard'];

export function renderRobots() {
  const rules = ['Allow: /', ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`)].join('\n');
  const groups = ['*', ...AI_CRAWLERS].map((agent) => `User-agent: ${agent}\n${rules}`).join('\n\n');
  return `${groups}

Sitemap: ${SITE}/sitemap.xml
`;
}

/** /llms.txt: a plain-text summary for AI answer engines, which mostly read pages without running JavaScript. */
export function renderLlmsTxt(data) {
  const states = data.states.map((state) => `- [${state}](${SITE}/poultry-farm-cost/${slugify(state)}/): NABARD unit costs, schemes and climate`);
  return `# Kukkut

> Kukkut is a free poultry farm planner for India. It designs a broiler or layer shed in 3D, costs it against NABARD's 2023-24 unit costs, shows the yearly profit, payback and break-even price, checks the NLM-EDP, AHIDF and state subsidy schemes and the bank loan, runs a Monte Carlo risk check, and prints a bank-ready report in English, Hindi or Marathi.

Every figure in Kukkut carries its official source, unverified prices are marked "verify", and a project that loses money is shown as a loss. Kukkut is independent and is not affiliated with NABARD or any government. Its figures are planning aids, not financial advice.

## Use it

- [Plan your farm](${SITE}/start): answer a few questions and see the farm that fits (free account)
- [Demo farm](${SITE}/demo): a finished broiler farm near Nagpur, open without signing up
- [Home](${SITE}/): what Kukkut does, for farmers, contract growers, consultants and bank officers

## Poultry farm cost by state

- [All states](${SITE}/poultry-farm-cost/)
${states.join('\n')}

## What it covers

- Birds: broilers, layers in cages or on litter, improved desi breeds
- Sheds: open-sided, environment-controlled (tunnel fans and cooling pads), backyard
- Cost: NABARD 2023-24 unit costs scaled to the shed, equipment per bird, first batch's working capital
- Earnings: batches a year or the layer cycle, feed, running costs, profit, payback, break-even price; independent or contract farming
- Schemes: NLM-EDP, AHIDF and state schemes, each with why it applies or not; bank loan up to 90% with EMI and debt cover
- Site and rules: CPCB consent and siting distances above 5,000 birds, district heat-stress months from NASA POWER climate data
- AI advisor: answers from about 34 official documents and the farm's own figures, citing them

## Policies

- [Privacy](${SITE}/privacy)
- [Terms](${SITE}/terms)
- [Cookies](${SITE}/cookies): none are set

## For developers

- [API reference](https://kukkut-api.duckdns.org/api/docs)
- [Source code and case study](https://github.com/devkaranpatil/Poultry-App-Dev)
`;
}

/** Every file to write, by path inside dist/. */
export function buildStatePages(data = loadStateData()) {
  const files = { 'poultry-farm-cost/index.html': renderIndex(data) };
  for (const state of data.states) files[`poultry-farm-cost/${slugify(state)}/index.html`] = renderStatePage(state, data);
  const urls = ['/', '/demo', '/poultry-farm-cost/', ...data.states.map((s) => `/poultry-farm-cost/${slugify(s)}/`), '/privacy', '/terms', '/cookies', '/support'];
  const lastmod = new Date().toISOString().slice(0, 10);
  files['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
  files['robots.txt'] = renderRobots();
  files['llms.txt'] = renderLlmsTxt(data);
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(dist)) {
    console.error('dist/ is missing: run vite build first');
    process.exit(1);
  }
  const files = buildStatePages();
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(dist, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  console.log(`state pages: wrote ${Object.keys(files).length} files`);
}
