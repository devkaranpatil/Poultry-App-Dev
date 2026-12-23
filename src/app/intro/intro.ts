import { useSyncExternalStore } from 'react';

/**
 * The loading screen's shared state: whether it plays on this load, and whether the page behind it is complete.
 * It plays on every full load of a public page, not when moving between pages.
 */
const PUBLIC_PATHS = new Set(['/', '/new', '/privacy', '/terms', '/cookies', '/support']);

export interface IntroConditions {
  pathname: string;
  search: string;
  reducedMotion: boolean;
  /** Data saver or a 2G connection: these visitors have waited enough already. */
  slow: boolean;
  /** Test browsers skip it; `?intro` plays it anyway. */
  automated: boolean;
}

export function shouldPlayIntro({ pathname, search, reducedMotion, slow, automated }: IntroConditions): boolean {
  if (reducedMotion) return false;
  if (new URLSearchParams(search).has('intro')) return true;
  return PUBLIC_PATHS.has(pathname.replace(/(.)\/$/, '$1')) && !slow && !automated;
}

let planned: boolean | null = null;

/** Decided once for each full page load. */
export function introPlanned(): boolean {
  if (planned === null) {
    const nav = window.navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
    planned = shouldPlayIntro({
      pathname: window.location.pathname,
      search: window.location.search,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      slow: Boolean(nav.connection?.saveData) || /2g/.test(nav.connection?.effectiveType ?? ''),
      automated: Boolean(nav.webdriver) || import.meta.env.MODE === 'test',
    });
  }
  return planned;
}

let complete = false;

/** A page calls this once what it opens with (on the home page, the 3D farm) can be seen. */
export function markPageComplete() {
  complete = true;
}
export const isPageComplete = () => complete;

// Text waits for this, so that it is seen arriving and not spent behind the loading screen.
let uncovered = false;
let pageCovered = false;
const listeners = new Set<() => void>();
export function uncoverPage() {
  uncovered = true;
  pageCovered = false;
  listeners.forEach((listener) => listener());
}
/** The panel between pages is over the page: what arrives under it waits. */
export function coverPage() {
  pageCovered = true;
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
/** Whether the page can be seen: at once when there is no loading screen, else from when it starts to open. */
export const useUncovered = () => useSyncExternalStore(subscribe, () => !pageCovered && (uncovered || !introPlanned()));
