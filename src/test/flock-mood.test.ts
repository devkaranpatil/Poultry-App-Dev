import { describe, expect, it } from 'vitest';
import type { DayConditions } from '@/lib/dayClock';
import type { EnvironmentId } from '@/lib/sceneEnvironment';
import type { BirdType, HousingSystem } from '@/types/farm';
import { LANDSCAPE_LOOKS } from '@/components/farm/scene/environmentLooks';
import { moodAt } from '@/components/farm/scene/flockMood';
import { createFlock, floorWorld, Mode, startleFlock, stepFlock, type FlockState, type FlockWorld } from '@/components/farm/scene/flockSim';
import { skyAt } from '@/components/farm/scene/skyState';

interface Setting { hour: number; storm?: number; veil?: DayConditions['veil']; environment?: EnvironmentId; bird?: BirdType; housing?: HousingSystem }
function mood({ hour, storm = 0, veil = 'none', environment = 'deccan', bird = 'layer-floor', housing = 'open-sided' }: Setting) {
  const sky = skyAt({ hour, storm, veil }, LANDSCAPE_LOOKS[environment]);
  return moodAt({ hour, storm, veil, playing: false, daylight: sky.daylight, lamps: sky.lamps, environment, bird, housing });
}

const WORLD: FlockWorld = floorWorld({
  halfWidth: 3.5,
  halfLength: 6,
  feeders: [[-1.5, -3], [1.5, 0], [-1.5, 3]],
  drinkers: [[1.5, -3], [-1.5, 0], [1.5, 3]],
  pans: [],
  nipples: [],
});
const flock = () =>
  createFlock(Array.from({ length: 120 }, (_, i) => ({ x: -3 + (i % 10) * 0.66, z: -5.5 + Math.floor(i / 10) * 1, yaw: i, scale: 1 })), 7);
const run = (state: FlockState, setting: Setting, seconds: number, world = WORLD) => {
  const m = mood(setting);
  for (let t = 0; t < seconds; t += 0.05) stepFlock(state, world, 0.05, null, m);
  return state;
};
const share = (state: FlockState, ...modes: number[]) => Array.from(state.mode).filter((mode) => modes.includes(mode)).length / state.count;
/** How many birds stand within 40 cm of each bird, on average. */
const company = (state: FlockState) => {
  let near = 0;
  for (let i = 0; i < state.count; i += 1)
    for (let j = 0; j < state.count; j += 1) if (i !== j && Math.hypot(state.x[i] - state.x[j], state.z[i] - state.z[j]) < 0.4) near += 1;
  return near / state.count;
};

describe('the flock through the day', () => {
  it('sleeps in the dark and wakes with the light', () => {
    const state = run(flock(), { hour: 23.5 }, 60);
    expect(share(state, Mode.Rest)).toBeGreaterThan(0.9);
    run(state, { hour: 8 }, 25);
    expect(share(state, Mode.Rest)).toBeLessThan(0.35);
  });

  it('stays up under the bulbs in the evening', () => {
    expect(mood({ hour: 20 }).asleep).toBeLessThan(0.1);
    expect(mood({ hour: 22 }).asleep).toBe(1);
  });

  it('eats most in the morning and evening, rests at midday, and bathes in the litter in the early afternoon', () => {
    const [morning, noon, evening] = [7, 12.5, 17.5].map((hour) => mood({ hour, environment: 'coastal' }));
    expect(morning.feed).toBeGreaterThan(noon.feed * 2);
    expect(evening.feed).toBeGreaterThan(noon.feed * 2);
    expect(noon.rest).toBeGreaterThan(morning.rest);
    expect(mood({ hour: 14, environment: 'hills' }).scratch).toBeGreaterThan(mood({ hour: 9, environment: 'hills' }).scratch);
  });

  it('rests more as a broiler than as a layer', () => {
    expect(mood({ hour: 10, bird: 'broiler' }).rest).toBeGreaterThan(mood({ hour: 10 }).rest * 1.5);
  });
});

describe('the flock in the weather', () => {
  it('pants, drinks more and eats less on a hot afternoon, and a cool shed or a cloudy sky eases it', () => {
    const hot = mood({ hour: 14.5, environment: 'arid' });
    const mild = mood({ hour: 14.5, environment: 'mountains' });
    expect(hot.heat).toBeGreaterThan(0.9);
    expect(hot.drink).toBeGreaterThan(mild.drink * 3);
    expect(hot.feed).toBeLessThan(mild.feed);
    expect(hot.pace).toBeLessThan(mild.pace);
    expect(mood({ hour: 14.5, environment: 'arid', storm: 0.6 }).heat).toBe(0);
    expect(mood({ hour: 14.5, environment: 'arid', housing: 'environment-controlled' }).heat).toBeLessThan(0.2);
  });

  it('huddles in the snow: birds end up packed together', () => {
    const cold = run(flock(), { hour: 12, veil: 'snow', environment: 'mountains' }, 120);
    const mild = run(flock(), { hour: 12, environment: 'mountains' }, 120);
    expect(company(cold), `mild ${company(mild)}`).toBeGreaterThan(company(mild) * 1.4);
  });

  it('keeps off litter the rain reaches in an open shed, but not in a closed one', () => {
    const near = (state: FlockState) => Array.from(state.x).filter((x) => Math.abs(x) > 3.5 - 0.25 - 0.5).length;
    const dry = near(run(flock(), { hour: 12 }, 60));
    const wet = near(run(flock(), { hour: 12, storm: 1 }, 60));
    expect(dry).toBeGreaterThan(4);
    expect(wet).toBeLessThan(dry / 2);
    expect(mood({ hour: 12, storm: 1, housing: 'environment-controlled' }).wetEdge).toBe(0);
  });

  it('starts at thunder and settles again; caged birds beat their wings where they stand', () => {
    const state = run(flock(), { hour: 12, storm: 1 }, 5);
    startleFlock(state, WORLD, 0.55);
    expect(share(state, Mode.Flee)).toBeGreaterThan(0.35);
    run(state, { hour: 12, storm: 1 }, 6);
    expect(share(state, Mode.Flee)).toBeLessThan(0.1);
    const caged = flock();
    startleFlock(caged, { ...WORLD, mobile: false }, 1);
    expect(share(caged, Mode.Flap)).toBe(1);
  });
});
