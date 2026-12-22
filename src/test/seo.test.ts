import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { applyPageMeta, pageMetaFor } from '@/lib/pageMeta';
// @ts-expect-error -- a plain ES module build script without type declarations
import { buildStatePages } from '../../scripts/statePages.mjs';

const files = buildStatePages() as Record<string, string>;

describe('per-page meta', () => {
  it('gives each public page its own title, description and canonical link', () => {
    applyPageMeta('/demo/');
    expect(document.title).toBe('Demo farm: a broiler shed near Nagpur | Kukkut');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://kukkut.pages.dev/demo');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
    expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://kukkut.pages.dev/demo');
  });

  it('keeps signed-in pages and unknown paths out of search results', () => {
    for (const path of ['/start', '/dashboard', '/account', '/admin', '/no-such-page']) {
      expect(pageMetaFor(path).index, path).toBe(false);
    }
    applyPageMeta('/admin');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });
});

describe('farm section pages', () => {
  it('use the farm title and stay out of search results', () => {
    const section = pageMetaFor('/start/farm/water');
    expect(section.title).toBe(pageMetaFor('/start/farm').title);
    expect(section.index).toBe(false);
    expect(section.canonical).toBe('https://kukkut.pages.dev/start/farm/water');
  });
});

describe('files for search and AI answer engines', () => {
  it('robots.txt welcomes search and AI crawlers on public pages and points to the sitemap', () => {
    const robots = files['robots.txt'];
    for (const agent of ['*', 'GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) {
      expect(robots).toContain(`User-agent: ${agent}\nAllow: /\nDisallow: /admin`);
    }
    expect(robots).toContain('Sitemap: https://kukkut.pages.dev/sitemap.xml');
  });

  it('the sitemap lists the legal pages, including the cookie policy, with a date', () => {
    expect(files['sitemap.xml']).toMatch(/<loc>https:\/\/kukkut\.pages\.dev\/cookies<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  });

  it('llms.txt describes Kukkut and links every state page', () => {
    const llms = files['llms.txt'];
    expect(llms.startsWith('# Kukkut\n\n> Kukkut is a free poultry farm planner for India.')).toBe(true);
    const statePages = Object.keys(files).filter((f) => /^poultry-farm-cost\/[^/]+\/index\.html$/.test(f));
    for (const page of statePages) expect(llms).toContain(`https://kukkut.pages.dev/${page.replace('index.html', '')}`);
    expect(llms).toContain('not affiliated with NABARD');
  });

  it('index.html carries structured data and a summary for crawlers that do not run JavaScript', () => {
    const html = readFileSync('index.html', 'utf8');
    const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]);
    expect(ld.map((item: { '@type': string }) => item['@type'])).toEqual(['WebSite', 'WebApplication']);
    expect(ld[1].offers).toMatchObject({ price: '0', priceCurrency: 'INR' });
    expect(html).toMatch(/<noscript>[\s\S]*<a href="\/poultry-farm-cost\/">/);
  });
});
