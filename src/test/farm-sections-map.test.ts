import { describe, expect, it } from 'vitest';
import { DESIGN_TABS } from '@/components/farm/designTabs';
import { SECTION_ORDER } from '@/components/farm/sections/sectionContent';
import { SECTION_TABS, SECTION_VIEW, sectionOfPart, sectionOfTab } from '@/lib/farmSections';

describe('the farm section map', () => {
  it('gives every designer tab to exactly one section', () => {
    const all = SECTION_ORDER.flatMap((id) => SECTION_TABS[id]);
    expect([...all].sort()).toEqual([...DESIGN_TABS].sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it('puts the shed in Sheds & land, the birds in Chickens, feeding in Feed and the place in Climate', () => {
    expect(SECTION_TABS.sheds).toEqual(['size', 'housing', 'roof', 'frame', 'roofSheet', 'sideWalls', 'entry']);
    expect(SECTION_TABS.chickens).toEqual(['birds']);
    expect(SECTION_TABS.feed).toEqual(['feeding']);
    expect(SECTION_TABS.climate).toEqual(['location']);
    expect(SECTION_TABS.water).toEqual([]);
    expect(SECTION_TABS.manure).toEqual([]);
    expect(SECTION_TABS.money).toEqual([]);
  });

  it('points the camera at each section with views the 3D panel has', () => {
    expect(SECTION_VIEW).toMatchObject({ sheds: 'auto', chickens: 'inside', feed: 'focus-feeding', water: 'inside', climate: 'focus-fans', manure: 'inside', money: 'auto' });
  });

  it('finds the section of a designer tab and of a 3D part', () => {
    expect(sectionOfTab('location')).toBe('climate');
    expect(sectionOfTab('roof')).toBe('sheds');
    expect(sectionOfPart('feeding')).toBe('feed');
    expect(sectionOfPart('birds')).toBe('chickens');
    expect(sectionOfPart('sideWalls')).toBe('sheds');
  });
});
