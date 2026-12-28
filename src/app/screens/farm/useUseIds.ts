import { useRef } from 'react';
import type { LandUse } from '@/types/land';

/*
 * The farm's uses have no ids, so the list on the screen gives them some: a row, and a figure held in it, stays with
 * its own use when another is removed or added, and is never taken over by one that comes to its place.
 */

interface Tracked {
  list: LandUse[];
  ids: number[];
  next: number;
}

const text = (use: LandUse) => JSON.stringify(use);

/** The ids of a new list, from the ids of the one before. */
function follow(before: Tracked, list: LandUse[]): Tracked {
  const was = before.list.map(text);
  const is = list.map(text);
  const ids: Array<number | undefined> = list.map(() => undefined);
  const taken = was.map(() => false);
  const pair = (at: number, from: number) => {
    ids[at] = before.ids[from];
    taken[from] = true;
  };
  // Unchanged in its place, then unchanged elsewhere.
  is.forEach((each, i) => each === was[i] && pair(i, i));
  is.forEach((each, i) => {
    const from = ids[i] === undefined ? was.findIndex((old, j) => !taken[j] && old === each) : -1;
    if (from >= 0) pair(i, from);
  });
  // Changed where it is: the same kind, with its area or everything else as it was.
  if (list.length === before.list.length) {
    list.forEach((use, i) => {
      const old = before.list[i];
      if (ids[i] !== undefined || taken[i] || old.kind !== use.kind) return;
      if (old.areaSqm === use.areaSqm || text({ ...old, areaSqm: use.areaSqm }) === is[i]) pair(i, i);
    });
  }
  let { next } = before;
  return { list, ids: ids.map((id) => id ?? next++), next };
}

export function useUseIds(uses: LandUse[]) {
  const tracked = useRef<Tracked>({ list: [], ids: [], next: 0 });
  /** The ids of this list, which may be newer than the one drawn. */
  const idsOf = (list: LandUse[]) => (tracked.current = follow(tracked.current, list)).ids;
  return {
    ids: idsOf(uses),
    idsOf,
    /** The use at this place was removed by its own button: one exactly like it does not take its id. */
    forget: (index: number) => {
      const { list, ids, next } = tracked.current;
      tracked.current = { list: list.filter((_, i) => i !== index), ids: ids.filter((_, i) => i !== index), next };
    },
  };
}
