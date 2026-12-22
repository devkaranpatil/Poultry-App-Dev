import type { BirdType, HousingSystem } from '@/types/farm';
import type { DayConditions } from '@/lib/dayClock';
import type { EnvironmentId } from '@/lib/sceneEnvironment';

/**
 * What the flock feels like doing at this hour, in this weather. For looking only: no figure in the planner reads it.
 *
 * What it rests on (links in docs/3d-scene.md):
 *  - chickens eat mostly in the light and little in the dark; layers take more in the morning, and look for calcium
 *    from the afternoon on. The exact hours of the two peaks here are a drawing choice, not a published figure.
 *  - dust bathing peaks around early afternoon, and broilers rest for a large part of the day (both: verify)
 *  - hot birds pant, hold their wings away from the body, drink more, eat less and keep apart; cold birds huddle
 * There is no temperature in it on purpose: "hot" is a clear afternoon in a warm landscape, not a reading.
 */
export interface FlockMood {
  /** Shares of what a bird picks next; they need not add up to one. */
  idle: number;
  scratch: number;
  flap: number;
  wander: number;
  feed: number;
  drink: number;
  rest: number;
  /** 0 awake, 1 the whole flock asleep. */
  asleep: number;
  /** 0 comfortable, 1 panting with wings held out. */
  heat: number;
  /** 0 comfortable, 1 packed together for warmth. */
  huddle: number;
  /** Multiplies the walking pace. */
  pace: number;
  /** Metres along the open sides that the rain wets; the birds keep off it. */
  wetEdge: number;
  /** How many times faster a bird changes its mind, so a day played through still shows every part of it. */
  hurry: number;
}

/** An ordinary mild moment, with no clock behind it (the home page's flock). */
export const CALM: FlockMood = { idle: 0.2, scratch: 0.12, flap: 0.04, wander: 0.28, feed: 0.14, drink: 0.1, rest: 0.12, asleep: 0, heat: 0, huddle: 0, pace: 1, wetEdge: 0, hurry: 1 };

const WARM: Record<EnvironmentId, number> = { arid: 1, deccan: 0.85, plains: 0.85, coastal: 0.75, hills: 0.35, mountains: 0 };
const COLD: Record<EnvironmentId, number> = { mountains: 1, hills: 0.6, plains: 0.45, arid: 0.45, deccan: 0.3, coastal: 0.05 };

const bump = (hour: number, centre: number, width: number) => {
  const d = Math.abs(((hour - centre + 36) % 24) - 12);
  return Math.exp(-(d * d) / (2 * width * width));
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface MoodInput extends Pick<DayConditions, 'hour' | 'storm' | 'veil' | 'playing'> {
  /** From the sky: 1 in full day, 0 at night. */
  daylight: number;
  /** From the sky: the shed's bulbs. */
  lamps: number;
  environment: EnvironmentId;
  bird: BirdType;
  housing: HousingSystem;
}

export function moodAt({ hour, storm, veil, playing, daylight, lamps, environment, bird, housing }: MoodInput): FlockMood {
  const light = Math.max(daylight, lamps);
  const asleep = 1 - smooth(0.2, 0.5, light);
  const closed = housing === 'environment-controlled';
  const clear = veil === 'none' ? 1 - smooth(0.1, 0.5, storm) : 0;
  const heat = bump(hour, 14.5, 2.2) * WARM[environment] * clear * (closed ? 0.15 : 1);
  const chill = Math.max(bump(hour, 4.5, 2.2) * COLD[environment], veil === 'snow' ? 1 : veil === 'fog' ? 0.5 : 0, storm > 0.6 ? 0.35 : 0);
  const huddle = chill * (closed ? 0.15 : 1);
  const meals = Math.max(bump(hour, 7, 1.5), bump(hour, 17.5, 1.5));
  const siesta = bump(hour, 13, 1.8);
  const meat = bird === 'broiler';
  const awake = 1 - asleep;
  return {
    idle: 0.2 * awake,
    scratch: (0.1 + 0.16 * bump(hour, 14, 2)) * awake * (1 - heat * 0.6) * (meat ? 0.6 : 1),
    flap: 0.04 * awake * (1 - heat),
    wander: 0.28 * awake * (1 - 0.65 * heat) * (1 - 0.4 * huddle) * (meat ? 0.7 : 1),
    feed: (0.1 + 0.55 * meals) * awake * (1 - 0.6 * heat),
    drink: (0.08 + 0.06 * meals + 0.4 * heat) * awake,
    rest: (0.1 + 0.3 * siesta + 0.35 * heat + 1.2 * huddle) * awake * (meat ? 1.8 : 1) + 1.6 * asleep,
    asleep,
    heat,
    huddle,
    pace: (1 - 0.35 * heat) * (meat ? 0.85 : 1),
    wetEdge: closed ? 0 : 0.7 * smooth(0.45, 0.85, veil === 'snow' ? 0 : storm),
    hurry: playing ? 4 : 1,
  };
}
