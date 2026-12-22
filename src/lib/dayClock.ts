import { useSyncExternalStore } from 'react';

/**
 * The time of day and the weather over the shed. The 3D view reads it every frame, so it lives outside React: playing
 * the day through moves the sun without re-rendering the page. It is for looking only and never reaches the costs.
 */

export const VEILS = ['none', 'fog', 'snow'] as const;
/** Fog or snow over the place, apart from the clear-to-storm slider. */
export type Veil = (typeof VEILS)[number];

export const STORM_STAGES = ['clear', 'cloudy', 'drizzle', 'rain', 'storm'] as const;
export type StormStage = (typeof STORM_STAGES)[number];

export const DAY_PHASES = ['night', 'dawn', 'morning', 'midday', 'afternoon', 'dusk'] as const;
export type DayPhase = (typeof DAY_PHASES)[number];

export interface DayConditions {
  /** Hour of the day, 0 to 24. */
  hour: number;
  /** 0 a clear sky, 1 a monsoon storm. */
  storm: number;
  veil: Veil;
  playing: boolean;
}

export const DEFAULT_HOUR = 10;
/** Hours of the day that pass in a second while it plays: a whole day in a minute and a half. */
export const HOURS_PER_SECOND = 24 / 90;

export const wrapHour = (hour: number) => ((hour % 24) + 24) % 24;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export function stormStage(storm: number): StormStage {
  if (storm < 0.15) return 'clear';
  if (storm < 0.4) return 'cloudy';
  if (storm < 0.6) return 'drizzle';
  if (storm < 0.85) return 'rain';
  return 'storm';
}

export function dayPhase(hour: number): DayPhase {
  const h = wrapHour(hour);
  if (h < 5 || h >= 19) return 'night';
  if (h < 7) return 'dawn';
  if (h < 11) return 'morning';
  if (h < 15) return 'midday';
  if (h < 17) return 'afternoon';
  return 'dusk';
}

/** The hour as a clock time in the reader's language, to the nearest five minutes. */
export function hourLabel(hour: number, language: string): string {
  const minutes = (Math.round((wrapHour(hour) * 60) / 5) * 5) % 1440;
  const date = new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60);
  return date.toLocaleTimeString(`${language}-IN`, { hour: 'numeric', minute: '2-digit' });
}

const HOUR_KEY = 'farm.scene.hour';
const STORM_KEY = 'farm.scene.storm';
const VEIL_KEY = 'farm.scene.veil';

/** What the four sky buttons and the weather buttons saved before the sliders, so a remembered pick carries over. */
const OLD_SKY: Record<string, Partial<DayConditions>> = { golden: { hour: 17.5 }, overcast: { storm: 0.35 }, night: { hour: 22 } };
const OLD_WEATHER: Record<string, Partial<DayConditions>> = { rain: { storm: 0.7 }, fog: { veil: 'fog' }, snow: { veil: 'snow' } };

export function readDayConditions(): DayConditions {
  const start: DayConditions = { hour: DEFAULT_HOUR, storm: 0, veil: 'none', playing: false };
  try {
    const store = window.localStorage;
    Object.assign(start, OLD_SKY[store.getItem('farm.scene.sky') ?? ''], OLD_WEATHER[store.getItem('farm.scene.weather') ?? '']);
    const hour = Number.parseFloat(store.getItem(HOUR_KEY) ?? '');
    const storm = Number.parseFloat(store.getItem(STORM_KEY) ?? '');
    const veil = store.getItem(VEIL_KEY);
    if (Number.isFinite(hour)) start.hour = wrapHour(hour);
    if (Number.isFinite(storm)) start.storm = clamp01(storm);
    if (veil && (VEILS as readonly string[]).includes(veil)) start.veil = veil as Veil;
  } catch {
    // Storage is off: the defaults do.
  }
  return start;
}

export function createDayClock(initial: DayConditions = readDayConditions()) {
  let state = initial;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<DayConditions>) => {
    state = { ...state, ...patch };
    state.hour = state.hour === 24 ? 24 : wrapHour(state.hour);
    state.storm = clamp01(state.storm);
    listeners.forEach((listener) => listener());
  };
  return {
    get: () => state,
    set,
    /** Called each frame by the view. */
    tick(seconds: number) {
      if (state.playing) set({ hour: wrapHour(state.hour + Math.min(seconds, 0.5) * HOURS_PER_SECOND) });
    },
    /** Remembers the pick; called when a slider is let go rather than on every step. */
    save() {
      try {
        window.localStorage.setItem(HOUR_KEY, state.hour.toFixed(2));
        window.localStorage.setItem(STORM_KEY, state.storm.toFixed(2));
        window.localStorage.setItem(VEIL_KEY, state.veil);
      } catch {
        // The pick then lasts for this visit only.
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export type DayClock = ReturnType<typeof createDayClock>;

/** Re-renders only when the picked value changes; pick something coarse (a phase, a five-minute label). */
export function useDayClock<T extends string | number | boolean>(clock: DayClock, pick: (state: DayConditions) => T): T {
  return useSyncExternalStore(clock.subscribe, () => pick(clock.get()));
}
