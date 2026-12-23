import { useSyncExternalStore } from 'react';

const resets = new Set<() => void>();

/** State that outlives the screen showing it, for what stays with the farmer from page to page. */
export function createShared<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const set = (next: T | ((now: T) => T)) => {
    const result = typeof next === 'function' ? (next as (now: T) => T)(value) : next;
    if (Object.is(result, value)) return;
    value = result;
    listeners.forEach((listener) => listener());
  };
  const get = () => value;
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  resets.add(() => set(initial));
  return { get, set, use: () => useSyncExternalStore(subscribe, get, get) };
}

/** Forgets all of it: the next person to sign in on this device starts afresh. */
export const resetShared = () => resets.forEach((reset) => reset());
