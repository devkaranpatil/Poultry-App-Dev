import { describe, expect, it } from 'vitest';
import { ASSUMPTION_LIMITS, clampAssumption, clampAssumptions, parseWithin } from '@/lib/inputLimits';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { BIRD_OPTIONS, DEFAULT_CONFIG, DIMENSION_LIMITS, INDIAN_STATES, STOCKING_DENSITY_LIMITS, normalizeFarmConfig } from '@/types/farm';

describe('input limits', () => {
  it('starts every bird, farming model and state inside the limits', () => {
    const outside: string[] = [];
    for (const { value: bird } of BIRD_OPTIONS) {
      for (const model of ['independent', 'contract'] as const) {
        for (const state of [undefined, ...INDIAN_STATES]) {
          const defaults = defaultPoultryAssumptions(bird, model, state) as unknown as Record<string, unknown>;
          for (const [field, value] of Object.entries(defaults)) {
            const range = ASSUMPTION_LIMITS[field];
            if (typeof value !== 'number' || !range) continue;
            if (value < range.min || value > range.max) outside.push(`${bird}/${model}/${state ?? '-'}: ${field}=${value}`);
          }
        }
      }
    }
    expect([...new Set(outside)]).toEqual([]);
  });

  it('keeps a typed figure within its range', () => {
    expect(clampAssumption('saleInrPerKg', 99_999_999)).toBe(400);
    expect(clampAssumption('saleInrPerKg', -5)).toBe(30);
    expect(clampAssumption('mortalityPct', 250)).toBe(60);
    expect(clampAssumption('fcr', Number.NaN)).toBe(1.2);
    expect(clampAssumption('unknownField', -3)).toBe(0);
    expect(clampAssumptions({ saleInrPerKg: 1e9, farmingModel: 'independent' })).toEqual({ saleInrPerKg: 400, farmingModel: 'independent' });
  });

  it('reads typed text, commas and all', () => {
    expect(parseWithin('1,00,000', { min: 0, max: 50_000 })).toBe(50_000);
    expect(parseWithin(' 12 ', { min: 0, max: 50 })).toBe(12);
    expect(parseWithin('', { min: 0, max: 50 })).toBeNull();
    expect(parseWithin('abc', { min: 0, max: 50 })).toBeNull();
  });

  it('keeps a shared or saved shed within the size limits', () => {
    const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, length: 99_999_999, width: 0.1, eavesHeight: 50, ridgeHeight: 1e9, stockingDensity: 1e6 });
    expect(config.length).toBe(DIMENSION_LIMITS.length.max);
    expect(config.width).toBe(DIMENSION_LIMITS.width.min);
    expect(config.eavesHeight).toBe(DIMENSION_LIMITS.eavesHeight.max);
    expect(config.ridgeHeight).toBe(DIMENSION_LIMITS.ridgeHeight.max);
    expect(config.ridgeHeight).toBeGreaterThanOrEqual(config.eavesHeight);
    expect(config.stockingDensity).toBe(STOCKING_DENSITY_LIMITS.max);
  });
});
