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
