import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createOriginCheck, previewPattern } = require('../../backend/utils/corsOrigin');

describe('API origin check', () => {
  const production = (previewSuffix?: string) =>
    createOriginCheck({ origins: 'https://kukkut.pages.dev, http://localhost:8080', previewSuffix, isProduction: true });

  it('admits the listed origins and requests without an origin', () => {
    const check = production();
    expect(check.isAllowed('https://kukkut.pages.dev')).toBe(true);
    expect(check.isAllowed('http://localhost:8080')).toBe(true);
    expect(check.isAllowed(undefined)).toBe(true);
    expect(check.isAllowed('https://evil.example')).toBe(false);
  });

  it('admits no preview deploy until the suffix is set', () => {
    expect(production().isAllowed('https://pr-42.kukkut.pages.dev')).toBe(false);
  });

  it('admits one-label https previews under the suffix and nothing that only looks like one', () => {
    const check = production('kukkut.pages.dev');
    expect(check.isAllowed('https://pr-42.kukkut.pages.dev')).toBe(true);
    expect(check.isAllowed('https://3f2a9c1b.kukkut.pages.dev')).toBe(true);
    expect(check.isAllowed('http://pr-42.kukkut.pages.dev')).toBe(false);
    expect(check.isAllowed('https://a.b.kukkut.pages.dev')).toBe(false);
    expect(check.isAllowed('https://pr-42.kukkut.pages.dev.evil.example')).toBe(false);
    expect(check.isAllowed('https://evilkukkut.pages.dev')).toBe(false);
    expect(check.isAllowed('https://-x.kukkut.pages.dev')).toBe(false);
  });

  it('ignores a suffix that is not a plain host name', () => {
    expect(previewPattern('*.pages.dev')).toBeNull();
    expect(previewPattern('pages')).toBeNull();
    expect(previewPattern('.kukkut.pages.dev')).not.toBeNull();
  });

  it('allows every origin in development when no list is set', () => {
    expect(createOriginCheck({ origins: '', isProduction: false }).isAllowed('http://localhost:5390')).toBe(true);
    expect(createOriginCheck({ origins: '', isProduction: true }).isAllowed('http://localhost:5390')).toBe(false);
  });
});
