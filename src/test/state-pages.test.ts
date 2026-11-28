/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- a plain ES module build script without type declarations
import { buildStatePages, loadStateData, parseCsv, renderStatePage, slugify } from '../../scripts/statePages.mjs';

describe('parseCsv', () => {
  it('handles quoted fields with commas, doubled quotes and CRLF', () => {
    const rows = parseCsv('a,b,c\r\n1,"x, y","say ""hi"""\r\n2,,z\r\n');
    expect(rows).toEqual([
      { a: '1', b: 'x, y', c: 'say "hi"' },
      { a: '2', b: '', c: 'z' },
    ]);
  });
});

describe('state pages', () => {
  const data = loadStateData();

  it('has a page for every state with NABARD unit costs (28)', () => {
    expect(data.states.length).toBe(28);
    expect(slugify('Andhra Pradesh')).toBe('andhra-pradesh');
  });

  it('shows only sourced figures, each NABARD row with its document and link', () => {
    const page = renderStatePage('Maharashtra', data);
    const rows = data.costs.filter((row: { state: string }) => row.state === 'Maharashtra');
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(page).toContain(`₹${Number(row.unit_cost_inr).toLocaleString('en-IN')}`);
    expect(page).toContain(rows[0].source_url);
    expect(page).toMatch(/<h1>[^<]*Maharashtra/);
  });

  it('lists the national schemes and the state’s own, and no other state’s', () => {
    const page = renderStatePage('Bihar', data);
    const scheme = (id: string) => data.schemes.find((s: { scheme_id: string }) => s.scheme_id === id).scheme;
    expect(page).toContain(escapeHtml(scheme('br-broiler-farm')));
    expect(page).toContain(escapeHtml(scheme('nlm-edp-rural-poultry')));
    expect(page).not.toContain(escapeHtml(scheme('od-pssy-broiler')));
  });

  it('is findable: title, description, canonical link and structured data', () => {
    const page = renderStatePage('Kerala', data);
    expect(page).toContain('<title>Poultry farm cost in Kerala');
    expect(page).toContain('<link rel="canonical" href="https://kukkut.pages.dev/poultry-farm-cost/kerala/">');
    expect(page).toContain('"@type":"BreadcrumbList"');
    expect(page).toMatch(/<meta name="description" content="[^"]{60,}/);
  });

  it('builds 28 state pages, an index page, a sitemap and robots.txt', () => {
    const files = buildStatePages(data);
    const paths = Object.keys(files);
    expect(paths.filter((p) => /^poultry-farm-cost\/[a-z-]+\/index\.html$/.test(p)).length).toBe(28);
    expect(paths).toContain('poultry-farm-cost/index.html');
    expect(files['sitemap.xml']).toContain('<loc>https://kukkut.pages.dev/poultry-farm-cost/tamil-nadu/</loc>');
    expect(files['robots.txt']).toContain('Sitemap: https://kukkut.pages.dev/sitemap.xml');
  });
});

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
