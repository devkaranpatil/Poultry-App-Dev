/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import limits from '../../shared/poultry-limits.json';
import loan from '../../shared/poultry-loan.json';
import norms from '../../shared/poultry-norms.json';
import { poultryLoanTerms } from '@/lib/loan';

const BIRDS = ['broiler', 'layer-cage', 'layer-floor', 'desi'] as const;
type Sourced = { source: string };

describe('farm plan data', () => {
  it('has the planner limits', () => {
    expect(limits.openShedRecommendedWidth).toBe(7.6);
    expect(limits.openShedMaxWidth).toBe(12);
    expect(limits.plannerMaxShedLength).toBe(60);
    expect(limits.plannerShedGap).toBe(10);
    expect(limits.shedCount).toEqual({ min: 1, max: 50 });
  });

  it('keeps one loan share table for backend and frontend', () => {
    for (const bird of BIRDS) expect(poultryLoanTerms(bird).loanSharePct).toBe(loan.loanSharePct[bird]);
  });

  it('gives every bird type sourced water, drinker and feeder figures', () => {
    const care = (norms as unknown as { care: Record<string, Record<string, Sourced>> }).care;
    const sources = norms.sources as Record<string, { verified: boolean }>;
    for (const block of ['water', 'drinkers', 'feeders']) {
      for (const bird of BIRDS) {
        const entry = care[block][bird];
        expect(entry, `${block}.${bird}`).toBeDefined();
        expect(sources[entry.source], `${block}.${bird} source`).toBeDefined();
        expect(typeof sources[entry.source].verified).toBe('boolean');
      }
    }
  });

  it('marks the non-Indian water source unverified', () => {
    const sources = norms.sources as Record<string, { verified: boolean }>;
    expect(sources['omafra-water-2023'].verified).toBe(false);
  });
});
