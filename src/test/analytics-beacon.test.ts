/** @vitest-environment node */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Cloudflare Web Analytics can only fail on localhost (its CORS check refuses the origin), and those console
// errors fail the 3D scene sweep. The beacon must load on real hosts only, never as a static tag.
const SOURCES = ['index.html', 'scripts/statePages.mjs'];

describe('analytics beacon', () => {
  it.each(SOURCES)('%s loads the beacon only away from localhost', (file) => {
    const text = readFileSync(resolve(__dirname, '../..', file), 'utf8');
    expect(text).not.toMatch(/<script[^>]*src="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js"/);
    expect(text).toContain('static.cloudflareinsights.com/beacon.min.js');
    expect(text).toMatch(/localhost/);
    expect(text).toMatch(/127\.0\.0\.1/);
  });
});
