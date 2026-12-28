import { changedFields, type FarmState } from '@/lib/farmState';
import { isSameFarm, keepLastHouseNo } from '@/lib/shedGroups';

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

const hasSize = ({ config }: FarmState) => config.length > 0 && config.width > 0;
const isMove = (fields: string[]) => fields.includes('config.state') || fields.includes('config.district');

function joins(last: FarmStep, now: FarmState, fields: string[], at: number, group?: string): boolean {
  if (last.group || group) return last.group === group;
  // A new state still without its district is half a move: picking the district finishes the same step.
  if (isMove(fields) && isMove(last.fields) && now.config.state && !now.config.district) return true;
  return at - last.at < MERGE_WINDOW_MS && last.fields.length === fields.length && fields.every((field) => last.fields.includes(field) && isRun(field));
}

export const startHistory = (farm: FarmState): FarmHistory => ({ now: farm, past: [], future: [] });

/** The farm after a change, with the change on the list. The same history when nothing differs. */
export function change(history: FarmHistory, next: FarmState, at: number, group?: string): FarmHistory {
  const { now, past } = history;
  const fields = changedFields(now, next);
  if (fields.length === 0) return history;
  // Opening other sheds of the farm is looking, not changing.
  if (isSameFarm(now, next)) return { ...history, now: next };
  // A new farm without a size yet is nothing to go back to.
  if (!hasSize(now)) return { now: next, past, future: [] };
  const last = past[past.length - 1];
  if (last && joins(last, now, fields, at, group)) {
    const earlier = past.slice(0, -1);
    const back = changedFields(last.farm, next).length === 0;
    return { now: next, past: back ? earlier : [...earlier, { ...last, at }], future: [] };
  }
  return { now: next, past: [...past, { farm: now, fields, at, group }].slice(-HISTORY_LIMIT), future: [] };
}

/** Takes back a drag still going on: exactly the farm from before it. The same history when it changed nothing. */
export function cancel(history: FarmHistory, group: string | undefined): FarmHistory {
  const step = history.past[history.past.length - 1];
  if (!group || step?.group !== group) return history;
  return { now: keepLastHouseNo(step.farm, history.now), past: history.past.slice(0, -1), future: [] };
}

/** Takes back the last step. A step moved this way is closed: nothing later merges into it. */
export function undo(history: FarmHistory): FarmHistory {
  const step = history.past[history.past.length - 1];
  if (!step) return history;
  return { now: keepLastHouseNo(step.farm, history.now), past: history.past.slice(0, -1), future: [...history.future, { farm: history.now, fields: step.fields, at: -Infinity }] };
}

/** Does the last undone step again. */
export function redo(history: FarmHistory): FarmHistory {
  const step = history.future[history.future.length - 1];
  if (!step) return history;
  return { now: keepLastHouseNo(step.farm, history.now), past: [...history.past, { farm: history.now, fields: step.fields, at: -Infinity }], future: history.future.slice(0, -1) };
}
