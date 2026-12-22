import { beforeEach, describe, expect, it } from 'vitest';
import { createDayClock, dayPhase, HOURS_PER_SECOND, hourLabel, readDayConditions, stormStage } from '@/lib/dayClock';
import { ENVIRONMENTS } from '@/lib/sceneEnvironment';
import { LANDSCAPE_LOOKS } from '@/components/farm/scene/environmentLooks';
import { skyAt } from '@/components/farm/scene/skyState';

const at = (hour: number, storm = 0, veil: 'none' | 'fog' | 'snow' = 'none') => skyAt({ hour, storm, veil }, LANDSCAPE_LOOKS.deccan);
const luma = (c: { r: number; g: number; b: number }) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

describe('day clock', () => {
  beforeEach(() => window.localStorage.clear());

  it('names the hour and the weather', () => {
    expect([2, 6, 9, 12, 16, 18, 22].map(dayPhase)).toEqual(['night', 'dawn', 'morning', 'midday', 'afternoon', 'dusk', 'night']);
    expect([0, 0.3, 0.5, 0.7, 1].map(stormStage)).toEqual(['clear', 'cloudy', 'drizzle', 'rain', 'storm']);
    expect(hourLabel(17.5, 'en').toLowerCase()).toMatch(/5:30\s?pm/);
    expect(hourLabel(23.99, 'en').toLowerCase()).toMatch(/12:00\s?am/);
  });

  it('plays round midnight, and only while playing', () => {
    const clock = createDayClock({ hour: 23.95, storm: 0, veil: 'none', playing: false });
    clock.tick(0.4);
    expect(clock.get().hour).toBe(23.95);
    clock.set({ playing: true });
    clock.tick(0.4);
    expect(clock.get().hour).toBeCloseTo((23.95 + 0.4 * HOURS_PER_SECOND) % 24, 5);
    // A tab that was asleep does not skip half the day.
    const before = clock.get().hour;
    clock.tick(3600);
    expect(clock.get().hour - before).toBeLessThan(0.2);
  });

  it('remembers a pick, ignores rubbish, and carries over the old buttons', () => {
    const clock = createDayClock();
    clock.set({ hour: 18.25, storm: 0.7, veil: 'fog' });
    clock.save();
    expect(readDayConditions()).toMatchObject({ hour: 18.25, storm: 0.7, veil: 'fog', playing: false });
    window.localStorage.setItem('farm.scene.hour', 'late');
    window.localStorage.setItem('farm.scene.veil', 'lava');
    expect(readDayConditions()).toMatchObject({ hour: 10, veil: 'none' });
    window.localStorage.clear();
    window.localStorage.setItem('farm.scene.sky', 'night');
    window.localStorage.setItem('farm.scene.weather', 'rain');
    expect(readDayConditions()).toMatchObject({ hour: 22, storm: 0.7 });
  });
});

describe('sky through the day', () => {
  it('raises the sun in the east, sets it in the west, and hands over to the moon', () => {
    expect(at(7).sun.x).toBeGreaterThan(0.5);
    expect(at(17).sun.x).toBeLessThan(-0.5);
    expect(at(12).sun.y).toBeGreaterThan(0.85);
    expect(at(0).sun.y).toBeLessThan(0);
    expect(at(0).key.direction.distanceTo(at(0).moon)).toBeLessThan(0.01);
    expect(at(0).stars).toBe(1);
    expect(at(12).stars).toBe(0);
  });

  it('moves smoothly: no jump in light or fog between any two neighbouring steps', () => {
    for (const environment of ENVIRONMENTS) {
      for (let h = 0; h < 24; h += 0.05) {
        const a = skyAt({ hour: h, storm: 0, veil: 'none' }, LANDSCAPE_LOOKS[environment]);
        const b = skyAt({ hour: h + 0.05, storm: 0, veil: 'none' }, LANDSCAPE_LOOKS[environment]);
        const label = `${environment} ${h.toFixed(2)}`;
        expect(Math.abs(a.key.intensity - b.key.intensity), label).toBeLessThan(0.12);
        expect(Math.abs(luma(a.fog) - luma(b.fog)), label).toBeLessThan(0.05);
        // The key light may only swing across the sky while it is nearly out.
        if (a.key.direction.distanceTo(b.key.direction) > 0.1) expect(Math.max(a.key.intensity, b.key.intensity), label).toBeLessThan(0.1);
      }
    }
  });

  it('greys and darkens with the storm, wets the ground, and thunders only at the end', () => {
    expect(at(12, 0.3).rain).toBe(0);
    expect(at(12, 0.5).rain).toBeGreaterThan(0);
    expect(at(12, 1).key.intensity).toBeLessThan(at(12).key.intensity / 2);
    expect(luma(at(12, 1).fog)).toBeLessThan(luma(at(12, 0.3).fog));
    expect(at(12, 1).wet).toBe(1);
    expect(at(12, 0.7).thunder).toBe(0);
    expect(at(12, 1).thunder).toBe(1);
    expect(at(12, 1).wind).toBeGreaterThan(at(12).wind);
    expect(at(0, 1).stars).toBe(0);
  });

  it('keeps fog close and snow dry', () => {
    expect(at(10, 0, 'fog').fogFar).toBeLessThan(at(10).fogFar / 2);
    expect(at(10, 1, 'snow')).toMatchObject({ rain: 0, wet: 0, thunder: 0, snow: 1 });
  });

  it('lights the bulbs in the evening and before dawn, and in a dark storm, but not while the birds sleep', () => {
    expect(at(20).lamps).toBeGreaterThan(0.9);
    expect(at(5).lamps).toBeGreaterThan(0.5);
    expect(at(23).lamps).toBe(0);
    expect(at(12).lamps).toBe(0);
    expect(at(12, 1).lamps).toBeGreaterThan(0.4);
  });
});
