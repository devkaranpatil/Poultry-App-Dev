import { describe, expect, it } from 'vitest';
import { createPauseWatch } from '@/lib/recorder';

/** Feeds a level every 100 ms and says when the watch ended, and how. */
function run(levels: Array<[number, number]>) {
  const watch = createPauseWatch();
  let now = 0;
  for (const [seconds, level] of levels) {
    for (let i = 0; i < seconds * 10; i += 1) {
      now += 100;
      // Speech dips between the syllables.
      const verdict = watch(level > 0.05 && i % 4 === 3 ? level / 8 : level, now);
      if (verdict !== 'wait') return { verdict, at: now / 1000 };
    }
  }
  return { verdict: 'wait', at: now / 1000 };
}

describe('createPauseWatch', () => {
  it('ends a little after the farmer stops talking', () => {
    const { verdict, at } = run([[1, 0.002], [2, 0.2], [5, 0.002]]);
    expect(verdict).toBe('done');
    expect(at).toBeGreaterThan(4);
    expect(at).toBeLessThan(5);
  });
  it('does not end at a breath', () => expect(run([[1, 0.002], [1, 0.2], [0.8, 0.002], [1, 0.2]]).verdict).toBe('wait'));
  it('hears someone who talks at once', () => expect(run([[2, 0.2], [3, 0.002]]).verdict).toBe('done'));
  it('hears a voice over the fans of a shed, and its end', () => expect(run([[1, 0.02], [2, 0.3], [3, 0.02]]).verdict).toBe('done'));
  it('gives up when nobody speaks', () => expect(run([[12, 0.002]])).toEqual({ verdict: 'silent', at: 8 }));
  it('ends at thirty seconds', () => {
    const { verdict, at } = run([[40, 0.2]]);
    expect(verdict).toBe('done');
    expect(at).toBeLessThanOrEqual(30);
  });
});
