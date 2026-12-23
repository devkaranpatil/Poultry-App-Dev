import { describe, expect, it } from 'vitest';
import { shouldPlayIntro, type IntroConditions } from '@/app/intro/intro';

const visit = (change: Partial<IntroConditions> = {}) =>
  shouldPlayIntro({ pathname: '/', search: '', reducedMotion: false, slow: false, automated: false, ...change });

describe('loading screen', () => {
  it.each(['/', '/privacy', '/privacy/', '/terms', '/cookies', '/support'])('plays on a full load of %s', (pathname) => {
    expect(visit({ pathname })).toBe(true);
  });
  it.each(['/farm', '/start', '/login', '/demo/money/cost'])('stays out of the way on %s', (pathname) => {
    expect(visit({ pathname })).toBe(false);
  });
  it('never plays for people who ask for less motion, even when asked for in the address', () => {
    expect(visit({ reducedMotion: true, search: '?intro' })).toBe(false);
  });
  it('does not add to the wait on a data saver or 2G connection', () => {
    expect(visit({ slow: true })).toBe(false);
  });
  it('is skipped by test browsers unless asked for', () => {
    expect(visit({ automated: true })).toBe(false);
    expect(visit({ automated: true, search: '?intro' })).toBe(true);
  });
});
