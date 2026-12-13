import { describe, expect, it } from 'vitest';
import { shouldReloadForStaleChunk } from '@/lib/staleChunks';

describe('reloading after a deploy removed the old lazy pages', () => {
  it('reloads the first time', () => {
    expect(shouldReloadForStaleChunk(1_000_000, null, true)).toBe(true);
  });

  it('does not reload again within a minute, so it never loops', () => {
    expect(shouldReloadForStaleChunk(1_030_000, 1_000_000, true)).toBe(false);
    expect(shouldReloadForStaleChunk(1_061_000, 1_000_000, true)).toBe(true);
  });

  it('does not reload while offline', () => {
    expect(shouldReloadForStaleChunk(1_000_000, null, false)).toBe(false);
  });
});
