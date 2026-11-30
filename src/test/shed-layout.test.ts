/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { layoutSheds, landAreaSqm } = require('../../backend/services/poultry/shedLayout');
const { flockSize } = require('../../backend/services/flock');

const housed = (l: { length: number; width: number }, birdType: string, housing: string) =>
  flockSize({ length: l.length, width: l.width, birdType, housing });

describe('layoutSheds', () => {
  it('puts 100 floor layers in one small shed that houses at least 100', () => {
    const l = layoutSheds({ birds: 100, birdType: 'layer-floor', housingSystem: 'open-sided' });
    expect(l.shedCount).toBe(1);
    expect(l.width).toBeLessThanOrEqual(7.6);
    expect(l.birds).toBeGreaterThanOrEqual(100);
    expect(housed(l, 'layer-floor', 'open-sided')).toBe(l.birdsPerShed);
  });

  it('never suggests an open shed wider than 7.6 m', () => {
    expect(layoutSheds({ birds: 20000, birdType: 'broiler', housingSystem: 'open-sided' }).width).toBeLessThanOrEqual(7.6);
  });

  it('splits into several sheds when one would be longer than 60 m', () => {
    const l = layoutSheds({ birds: 10000, birdType: 'broiler', housingSystem: 'open-sided' });
    expect(l.length).toBeLessThanOrEqual(60);
    expect(l.shedCount).toBeGreaterThan(1);
    expect(l.birds).toBeGreaterThanOrEqual(10000);
    expect(l.maxLengthSource).toBe('planner-default');
  });

  it('lets a long plot set the shed length', () => {
    const l = layoutSheds({ birds: 3000, birdType: 'broiler', housingSystem: 'open-sided', land: { lengthM: 30, widthM: 50 } });
    expect(l.length).toBeLessThanOrEqual(40);
    expect(l.maxLengthSource).toBe('land');
  });

  it('gives the same answer whichever way round the plot sides are given', () => {
    const a = layoutSheds({ birds: 3000, birdType: 'broiler', housingSystem: 'open-sided', land: { lengthM: 30, widthM: 100 } });
    const b = layoutSheds({ birds: 3000, birdType: 'broiler', housingSystem: 'open-sided', land: { lengthM: 100, widthM: 30 } });
    expect(a.shedCount).toBe(b.shedCount);
    expect(a.length).toBe(b.length);
    expect(a.land.fits).toBe(b.land.fits);
  });

  it('never exceeds 150 m or 50 sheds, and says when it is capped', () => {
    const l = layoutSheds({ birds: 5000000, birdType: 'broiler', housingSystem: 'open-sided' });
    expect(l.length).toBeLessThanOrEqual(150);
    expect(l.shedCount).toBeLessThanOrEqual(50);
    expect(l.capped).toBe(true);
    expect(layoutSheds({ birds: 100, birdType: 'layer-floor', housingSystem: 'open-sided' }).capped).toBe(false);
  });

  it('treats a plot with only one side as unknown land', () => {
    const l = layoutSheds({ birds: 3000, birdType: 'broiler', housingSystem: 'open-sided', land: { lengthM: 30 } });
    expect(l.land).toBeNull();
    expect(l.maxLengthSource).toBe('planner-default');
  });

  it('says a plot is too small, without negative lengths', () => {
    const l = layoutSheds({ birds: 1000, birdType: 'broiler', housingSystem: 'open-sided', land: { lengthM: 8, widthM: 8 } });
    expect(l.land.fits).toBe(false);
    expect(l.length).toBeGreaterThan(0);
    expect(l.footprint.areaSqm).toBeGreaterThan(64);
  });

  it('fits a small flock on one acre', () => {
    const l = layoutSheds({ birds: 500, birdType: 'broiler', housingSystem: 'open-sided', land: { acres: 1 } });
    expect(l.land.availableSqm).toBeCloseTo(4046.86, 1);
    expect(l.land.fits).toBe(true);
  });

  it('returns null for a bird and shed the sources do not cover', () => {
    expect(layoutSheds({ birds: 100, birdType: 'broiler', housingSystem: 'backyard' })).toBeNull();
  });
});

describe('landAreaSqm', () => {
  it('converts acres, guntha and metres', () => {
    expect(landAreaSqm({ acres: 1 })).toBeCloseTo(4046.86, 2);
    expect(landAreaSqm({ guntha: 10 })).toBeCloseTo(1011.7, 1);
    expect(landAreaSqm({ lengthM: 60, widthM: 40 })).toBe(2400);
    expect(landAreaSqm({})).toBeNull();
  });
});
