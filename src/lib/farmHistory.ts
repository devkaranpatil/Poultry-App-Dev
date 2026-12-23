import { changedFields, type FarmState } from '@/lib/farmState';

/** One step that can be taken back (or done again): the farm on the other side of it. */
export interface FarmStep {
  farm: FarmState;
  /** What it changed, as changedFields names it. */
  fields: string[];
  /** When it was made (ms). */
  at: number;
  /** Changes made under the same group (one drag) are one step. */
  group?: string;
}

export interface FarmHistory {
  now: FarmState;
  past: FarmStep[];
  future: FarmStep[];
}

/** Changes of the same number this close together count as one step. */
export const MERGE_WINDOW_MS = 800;
export const HISTORY_LIMIT = 100;

const SIZES = new Set(['config.length', 'config.width', 'config.eavesHeight', 'config.ridgeHeight']);
/** Numbers that are moved or typed in a run; choices are always steps of their own. */
const isRun = (field: string) =>
  SIZES.has(field) || field.startsWith('assumptions.') || (field.startsWith('loanTerms.') && field !== 'loanTerms.frequency');

/** A farm worth going back to: it has a size, and a district once it has a state. */
const isWhole = ({ config }: FarmState) => config.length > 0 && config.width > 0 && !(config.state && !config.district);

function joins(last: FarmStep, fields: string[], at: number, group?: string): boolean {
  if (last.group || group) return last.group === group;
  return at - last.at < MERGE_WINDOW_MS && last.fields.length === fields.length && fields.every((field) => last.fields.includes(field) && isRun(field));
}

export const startHistory = (farm: FarmState): FarmHistory => ({ now: farm, past: [], future: [] });

/** The farm after a change, with the change on the list. The same history when nothing differs. */
export function change(history: FarmHistory, next: FarmState, at: number, group?: string): FarmHistory {
  const { now, past } = history;
  const fields = changedFields(now, next);
  if (fields.length === 0) return history;
  // Half a change (a state still without its district) belongs to the step that began it.
  if (!isWhole(now)) return { now: next, past, future: [] };
  const last = past[past.length - 1];
  if (last && joins(last, fields, at, group)) {
    const earlier = past.slice(0, -1);
    const back = changedFields(last.farm, next).length === 0;
    return { now: next, past: back ? earlier : [...earlier, { ...last, at }], future: [] };
  }
  return { now: next, past: [...past, { farm: now, fields, at, group }].slice(-HISTORY_LIMIT), future: [] };
}

/** Takes back the last step. A step moved this way is closed: nothing later merges into it. */
export function undo(history: FarmHistory): FarmHistory {
  const step = history.past[history.past.length - 1];
  if (!step) return history;
  return { now: step.farm, past: history.past.slice(0, -1), future: [...history.future, { farm: history.now, fields: step.fields, at: -Infinity }] };
}

/** Does the last undone step again. */
export function redo(history: FarmHistory): FarmHistory {
  const step = history.future[history.future.length - 1];
  if (!step) return history;
  return { now: step.farm, past: [...history.past, { farm: history.now, fields: step.fields, at: -Infinity }], future: history.future.slice(0, -1) };
}
