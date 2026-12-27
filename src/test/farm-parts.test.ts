import { describe, expect, it } from 'vitest';
import { FARM_PARTS, isScenePart, partForSection, sectionForPart } from '@/lib/farmParts';
import { nextBirds } from '@/lib/flock';

describe('the parts of the farm', () => {
  it('are fourteen, of which land, space, water, manure and climate have no shape in 3D', () => {
    expect(FARM_PARTS).toHaveLength(14);
    expect(FARM_PARTS.filter((part) => !isScenePart(part))).toEqual(['land', 'space', 'water', 'manure', 'climate']);
  });

  it('gives every part an address, and every address a part', () => {
    for (const part of FARM_PARTS) expect(FARM_PARTS).toContain(partForSection(sectionForPart(part)));
    expect(partForSection('sheds')).toBe('size');
    expect(partForSection('money')).toBeNull();
  });
});

describe('a round step of birds', () => {
  it.each([
    [1054, 1, 1100],
    [1054, -1, 1050],
    [1050, -1, 1000],
    [10000, 1, 10500],
    [5, -1, 0],
  ] as const)('goes from %i birds in direction %i to %i', (birds, direction, expected) => {
    expect(nextBirds(birds, direction)).toBe(expected);
  });
});
