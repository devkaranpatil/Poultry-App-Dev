import type { ArtName } from '../art/Art';

/** Addresses that are one place with tabs or steps inside: moving within one is not a page change. */
const PLACES = ['/start/farm', '/new/farm', '/new/start', '/farm', '/demo', '/start', '/poultry-farm-cost'];
const WORKER = new Set(['/join', '/work']);
const SIGN_IN = new Set(['/login', '/signup', '/forgot-password', '/reset-password', '/oauth/google/callback']);
const READING = new Set(['/privacy', '/terms', '/cookies', '/support']);

export function pageGroup(pathname: string): string {
  const path = pathname.replace(/(.)\/$/, '$1');
  if (SIGN_IN.has(path)) return 'sign-in';
  if (READING.has(path)) return 'reading';
  if (WORKER.has(path)) return 'worker';
  return PLACES.find((place) => path === place || path.startsWith(`${place}/`)) ?? path;
}

export interface Destination {
  art: ArtName;
  band: 'on-field' | 'on-yolk' | 'on-sky';
  label: string;
}

const DESTINATIONS: Record<string, Destination> = {
  '/': { art: 'hen-broiler', band: 'on-yolk', label: 'nav.home' },
  '/new': { art: 'hen-broiler', band: 'on-yolk', label: 'nav.home' },
  '/start': { art: 'hen-layer', band: 'on-yolk', label: 'home3.start' },
  '/new/start': { art: 'hen-layer', band: 'on-yolk', label: 'home3.start' },
  '/start/farm': { art: 'shed', band: 'on-sky', label: 'menu.visualizer' },
  '/farm': { art: 'shed', band: 'on-sky', label: 'menu.visualizer' },
  '/demo': { art: 'shed', band: 'on-sky', label: 'landing.tryDemo' },
  '/new/farm': { art: 'shed', band: 'on-sky', label: 'landing.tryDemo' },
  worker: { art: 'hen-broiler', band: 'on-field', label: 'work.today' },
  '/dashboard': { art: 'money', band: 'on-field', label: 'nav.dashboard' },
  '/account': { art: 'report', band: 'on-field', label: 'menu.account' },
};
const SIGN_IN_PAGE: Destination = { art: 'eggs', band: 'on-yolk', label: 'menu.login' };
const READING_LABELS: Record<string, string> = {
  '/privacy': 'landing.privacy',
  '/terms': 'landing.terms',
  '/cookies': 'cookies.title',
  '/support': 'menu.support',
};

/** What the panel shows on the way to a page. */
export function destinationOf(pathname: string): Destination {
  const path = pathname.replace(/(.)\/$/, '$1');
  if (SIGN_IN.has(path)) return path === '/signup' ? { ...SIGN_IN_PAGE, label: 'menu.signup' } : SIGN_IN_PAGE;
  if (READING.has(path)) return { art: 'report', band: 'on-sky', label: READING_LABELS[path] };
  return DESTINATIONS[pageGroup(path)] ?? { art: 'hen-desi', band: 'on-field', label: 'app.name' };
}

/** Not for those who asked for less motion, nor in test browsers, which would only wait for it. */
export function pageMotionWelcome(): boolean {
  if (import.meta.env.MODE === 'test' || window.navigator.webdriver) return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
