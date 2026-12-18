// Throwaway audit: axe-core on every route at two widths, full-page screenshots, console errors, and the special
// states (loading, empty, API error, validation errors, long text). Runs against the isolated audit stack:
// production build on :5390, API on :5391 (in-memory Postgres), mock Supabase auth on :5392.
import { test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, process.env.AUDIT_SHOTS || 'screenshots');
const RAW = path.join(ROOT, process.env.AUDIT_RAW || 'raw');
const ONLY = process.env.AUDIT_ONLY ? process.env.AUDIT_ONLY.split(',') : null;
fs.mkdirSync(path.join(RAW, 'axe'), { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });

const API = 'http://localhost:5391';
const WIDTHS = [
  { w: 1440, h: 900 },
  { w: 390, h: 844 },
];
const PASSWORD = 'audit-password-123';
const LONG_NAME =
  'Shrimant Venkataraghavan Subramanyam Bhagyashree Ramachandran Deshmukh-Kulkarni Poultry Farms and Hatcheries Pvt Ltd';

const PUBLIC = [
  '/', '/start', '/start/result', '/start/farm', '/demo',
  '/demo/water', '/demo/feed', '/demo/chickens', '/demo/manure', '/demo/climate',
  '/demo/money/cost', '/demo/money/earnings', '/demo/money/loan', '/demo/money/risk', '/demo/money/report', '/demo/ask',
  '/login', '/signup', '/forgot-password', '/reset-password',
  '/privacy', '/terms', '/cookies', '/support', '/this-page-does-not-exist',
];
const PRIVATE = ['/dashboard', '/account', '/farm', '/farm/money/cost', '/admin'];

const slug = (route) => (route === '/' ? 'home' : route.replace(/^\//, '').replace(/[/:]/g, '-'));
const results = [];
const consoleLog = [];

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(600);
}

/**
 * The farm workspace scrolls inside a panel, not the window, so a full-page shot shows only its first screen. Scroll
 * the tallest such panel a screen at a time and shoot each (at most 4 more), as <label>-scroll<n>.png.
 */
async function shootInnerScroll(page, base) {
  const handle = await page.evaluateHandle(() => {
    const els = [...document.querySelectorAll('*')].filter((e) => {
      const s = getComputedStyle(e);
      return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight * 1.3 && e.clientHeight > 200;
    });
    return els.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || null;
  });
  const el = handle.asElement();
  if (!el) return;
  const { sh, ch } = await el.evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight }));
  const steps = Math.min(4, Math.ceil((sh - ch) / ch));
  for (let n = 1; n <= steps; n++) {
    await el.evaluate((e, top) => e.scrollTo(0, top), Math.min(n * ch, sh - ch));
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `${base}-scroll${n}.png`) });
  }
  await el.evaluate((e) => e.scrollTo(0, 0));
}

async function audit(page, route, label = slug(route), { axe = true } = {}) {
  if (ONLY && !ONLY.some((r) => route === r || label.startsWith(slug(r)))) return;
  for (const { w, h } of WIDTHS) {
    await page.setViewportSize({ width: w, height: h });
    const messages = [];
    const onConsole = (m) => ['error', 'warning'].includes(m.type()) && messages.push(`${m.type()}: ${m.text()}`.slice(0, 400));
    const onError = (e) => messages.push(`pageerror: ${String(e)}`.slice(0, 400));
    page.on('console', onConsole);
    page.on('pageerror', onError);
    await page.goto(route, { waitUntil: 'load' }).catch((e) => messages.push(`goto: ${e}`));
    await settle(page);
    const finalUrl = new URL(page.url()).pathname;
    await page.screenshot({ path: path.join(SHOTS, `${label}-${w}.png`), fullPage: true });
    await shootInnerScroll(page, `${label}-${w}`);
    const row = { route, label, width: w, finalUrl, console: messages };
    // Touch targets under 44 px on the phone width (links inside running text excluded: they are exempt).
    if (w === 390) {
      row.smallTargets = await page.evaluate(() =>
        [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=radio], [role=tab], [role=slider], [role=checkbox], [role=switch]')]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            if (r.width === 0 || r.height === 0 || getComputedStyle(e).visibility === 'hidden') return false;
            if (e.tagName === 'A' && getComputedStyle(e).display === 'inline' && e.parentElement?.closest('p, li, dd, span')) return false;
            return r.width < 44 || r.height < 44;
          })
          .map((e) => {
            const r = e.getBoundingClientRect();
            const name = (e.getAttribute('aria-label') || e.textContent || e.getAttribute('data-testid') || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
            return `${Math.round(r.width)}x${Math.round(r.height)} ${e.tagName.toLowerCase()} "${name}"`;
          })
      );
    }
    if (axe) {
      const scan = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze()
        .catch((e) => ({ error: String(e), violations: [], passes: [] }));
      fs.writeFileSync(path.join(RAW, 'axe', `${label}-${w}.json`), JSON.stringify(scan, null, 2));
      row.violations = scan.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help }));
      row.passes = scan.passes?.length ?? 0;
      if (scan.error) row.axeError = scan.error;
    }
    results.push(row);
    consoleLog.push({ label, width: w, finalUrl, messages });
    page.off('console', onConsole);
    page.off('pageerror', onError);
  }
}

async function signUp(page, name, email) {
  await page.goto('/signup');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20_000 });
}

/** Shoots one state at both widths; `prepare` runs after each navigation (fill and submit a form, and so on). */
async function state(page, route, label, prepare, { delayApiMs, blockApi } = {}) {
  if (ONLY && !ONLY.some((r) => route === r || label.startsWith(slug(r)))) return;
  if (blockApi) await page.route(`${API}/**`, (r) => r.abort('connectionrefused'));
  if (delayApiMs) await page.route(`${API}/**`, async (r) => { await new Promise((res) => setTimeout(res, delayApiMs)); await r.continue().catch(() => {}); });
  for (const { w, h } of WIDTHS) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(route, { waitUntil: delayApiMs ? 'domcontentloaded' : 'load' }).catch(() => {});
    if (delayApiMs) await page.waitForTimeout(1500);
    else await settle(page);
    // React Query retries a failed request three times with backoff (about 7 s), so wait it out before deciding
    // what the visitor is left looking at.
    if (blockApi) await page.waitForTimeout(15_000);
    if (prepare) await prepare(page).catch((e) => console.log(`state ${label}: ${e}`));
    await page.screenshot({ path: path.join(SHOTS, `${label}-${w}.png`), fullPage: true });
  }
  await page.unrouteAll({ behavior: 'ignoreErrors' });
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(30 * 60_000);

test('public routes', async ({ page }) => {
  for (const route of PUBLIC) await audit(page, route);
});

// /start/result and /start/farm send a visitor back to /start until the questions are answered, so answer them
// first (the same steps as e2e/start-mobile.spec.ts); the answers stay on the device.
test('start flow routes', async ({ page }) => {
  await page.goto('/start');
  await page.getByRole('radio', { name: /Eggs/ }).check({ force: true });
  await page.getByRole('radio', { name: 'On the floor' }).check({ force: true });
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('Birds').fill('100');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByLabel('State').selectOption('Maharashtra');
  await page.getByLabel('District').selectOption('Pune');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: "Skip, I don't know yet" }).click();
  await page.waitForURL(/\/start\/result/);
  await audit(page, '/start/result', 'start-result-answered');
  await audit(page, '/start/farm', 'start-farm-answered');
});

test('signed-in routes', async ({ page }) => {
  await signUp(page, 'Audit Grower', `audit-${Date.now()}@example.test`);
  for (const route of PRIVATE) await audit(page, route);
});

test('states', async ({ browser }) => {
  // Validation errors: submit the forms empty.
  const guest = await browser.newPage({ baseURL: 'http://localhost:5390', reducedMotion: 'reduce', colorScheme: process.env.AUDIT_SCHEME === 'dark' ? 'dark' : 'light' });
  const submitEmpty = (name) => async (p) => {
    await p.getByRole('button', { name }).click();
    await p.waitForTimeout(500);
  };
  await state(guest, '/login', 'login-state-validation', submitEmpty('Sign in'));
  await state(guest, '/signup', 'signup-state-validation', submitEmpty('Create account'));
  await state(guest, '/forgot-password', 'forgot-password-state-validation', async (p) => {
    await p.getByRole('button').filter({ hasText: /send|reset|link/i }).first().click();
    await p.waitForTimeout(500);
  });
  await state(guest, '/start', 'start-state-validation', submitEmpty('Next'));
  await state(guest, '/login', 'login-state-wrong-password', async (p) => {
    await p.getByLabel('Email').fill('nobody@example.test');
    await p.getByLabel('Password').fill('wrong-password');
    await p.getByRole('button', { name: 'Sign in' }).click();
    await p.waitForTimeout(1500);
  });
  // API error: every request to the API refused.
  for (const route of ['/demo', '/demo/money/cost', '/start/result', '/support']) {
    await state(guest, route, `${slug(route)}-state-api-error`, null, { blockApi: true });
  }
  // Loading: API answers after 8 s; shot taken 1.5 s after the page's HTML arrives.
  for (const route of ['/demo', '/demo/money/cost']) {
    await state(guest, route, `${slug(route)}-state-loading`, null, { delayApiMs: 8000 });
  }
  await guest.close();

  // Signed in: empty dashboard (a new account has no farms), loading, API error, and a very long name.
  const user = await browser.newPage({ baseURL: 'http://localhost:5390', reducedMotion: 'reduce', colorScheme: process.env.AUDIT_SCHEME === 'dark' ? 'dark' : 'light' });
  await signUp(user, LONG_NAME, `audit-long-${Date.now()}@example.test`);
  await state(user, '/dashboard', 'dashboard-state-empty-longname');
  await state(user, '/account', 'account-state-longname');
  await state(user, '/farm', 'farm-state-longname');
  await state(user, '/dashboard', 'dashboard-state-loading', null, { delayApiMs: 8000 });
  await state(user, '/dashboard', 'dashboard-state-api-error', null, { blockApi: true });
  await user.close();
});

test.afterAll(() => {
  const suffix = ONLY ? `-${process.env.AUDIT_TAG || 'partial'}` : '';
  fs.writeFileSync(path.join(RAW, `axe-summary${suffix}.json`), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(RAW, `console${suffix}.json`), JSON.stringify(consoleLog, null, 2));
});
