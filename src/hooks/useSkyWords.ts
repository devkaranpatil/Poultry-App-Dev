import { dayPhase, stormStage, useDayClock, type DayClock, type DayPhase } from '@/lib/dayClock';
import type { WeatherId } from '@/lib/sceneEnvironment';

/** What the hour and the weather over the shed are, in a word each. */
export function useSkyWords(clock: DayClock): { phase: DayPhase; weather: WeatherId } {
  const phase = useDayClock(clock, (day) => dayPhase(day.hour));
  const weather = useDayClock(clock, (day): WeatherId => (day.veil !== 'none' ? day.veil : ['clear', 'cloudy'].includes(stormStage(day.storm)) ? 'clear' : 'rain'));
  return { phase, weather };
}
