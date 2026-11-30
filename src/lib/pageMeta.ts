// Per-page title, description and canonical link for the single-page app. index.html carries the home page's; this
// swaps them on navigation so search engines (which run the JavaScript) and shared links see the right page. Private
// and form pages are marked noindex. The static state pages (scripts/statePages.mjs) carry their own.
import { APP_NAME } from '@/config/app';

export const SITE = 'https://kukkut.pages.dev';

interface PageMeta {
  title: string;
  description: string;
  index: boolean;
}

const HOME: PageMeta = {
  title: `${APP_NAME}: plan a poultry farm in India`,
  description:
    'Plan poultry farms in India: shed cost against NABARD norms, schemes, siting rules, heat stress, returns and a 3D preview.',
  index: true,
};

const PAGES: Record<string, PageMeta> = {
  '/': HOME,
  '/estimate': {
    title: `Free poultry farm cost estimate | ${APP_NAME}`,
    description:
      'Estimate the cost, flock size and yearly profit of a broiler or layer shed in India in a minute, from NABARD 2023-24 unit costs. Free, no sign-up.',
    index: true,
  },
  '/start': {
    title: `Plan your poultry farm | ${APP_NAME}`,
    description: 'Answer a few short questions and see the poultry farm that fits your birds, money, income goal and land. Free, no sign-up.',
    index: true,
  },
  '/start/result': {
    title: `Your suggested farm | ${APP_NAME}`,
    description: 'The sheds, birds, cost and monthly profit of the farm that fits your answers.',
    index: false,
  },
  '/start/farm': {
    title: `Your farm | ${APP_NAME}`,
    description: 'Sheds, water, feed, chickens, manure, climate and money for your poultry farm, section by section.',
    index: false,
  },
  '/demo': {
    title: `Demo farm: a broiler shed near Nagpur | ${APP_NAME}`,
    description:
      'Open a finished sample poultry farm without signing up: 3D shed, cost against NABARD norms, earnings, loan, schemes and risks.',
    index: true,
  },
  '/support': {
    title: `Help and feedback | ${APP_NAME}`,
    description: `Contact ${APP_NAME} support or send feedback about the poultry farm planner.`,
    index: true,
  },
  '/privacy': {
    title: `Privacy Policy | ${APP_NAME}`,
    description: `What ${APP_NAME} collects, how long it is kept, who processes it, and your rights under India's DPDP Act.`,
    index: true,
  },
  '/terms': {
    title: `Terms of Service | ${APP_NAME}`,
    description: `The terms for using ${APP_NAME}, a free poultry farm planning tool. Figures are planning aids, not financial advice.`,
    index: true,
  },
  '/cookies': {
    title: `Cookie Policy | ${APP_NAME}`,
    description: `${APP_NAME} sets no cookies. What it keeps in your browser's storage, and how to clear it.`,
    index: true,
  },
};

const PRIVATE = { title: APP_NAME, description: HOME.description, index: false };

export function pageMetaFor(pathname: string): PageMeta & { canonical: string } {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  // A farm section page (/start/farm/water) shares the farm page's title and stays out of search results.
  const meta = PAGES[path] ?? (path.startsWith('/start/farm/') ? PAGES['/start/farm'] : PRIVATE);
  return { ...meta, canonical: `${SITE}${path === '/' ? '/' : path}` };
}

function setTag(selector: string, create: () => HTMLElement, attribute: string, value: string) {
  let element = document.head.querySelector<HTMLElement>(selector);
  if (!element) {
    element = create();
    document.head.appendChild(element);
  }
  element.setAttribute(attribute, value);
}

const meta = (attribute: 'name' | 'property', key: string) => () => {
  const element = document.createElement('meta');
  element.setAttribute(attribute, key);
  return element;
};

export function applyPageMeta(pathname: string): void {
  const page = pageMetaFor(pathname);
  document.title = page.title;
  setTag('meta[name="description"]', meta('name', 'description'), 'content', page.description);
  setTag('meta[name="robots"]', meta('name', 'robots'), 'content', page.index ? 'index, follow' : 'noindex');
  setTag('meta[property="og:title"]', meta('property', 'og:title'), 'content', page.title);
  setTag('meta[property="og:description"]', meta('property', 'og:description'), 'content', page.description);
  setTag('meta[property="og:url"]', meta('property', 'og:url'), 'content', page.canonical);
  setTag(
    'link[rel="canonical"]',
    () => {
      const link = document.createElement('link');
      link.rel = 'canonical';
      return link;
    },
    'href',
    page.canonical
  );
}
