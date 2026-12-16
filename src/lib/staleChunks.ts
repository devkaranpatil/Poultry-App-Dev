/**
 * After a deploy, a tab opened before it still asks for the old build's lazy pages, which Cloudflare no longer has
 * ("Failed to fetch dynamically imported module", Sentry KUKKUT-WEB-2). Vite fires `vite:preloadError` then; the
 * page reloads once to pick up the new build. A second failure within a minute is left to throw (offline, or the
 * new build is broken), so the page never reloads in a loop.
 */
const KEY = 'farm.chunkReloadAt';
const WINDOW_MS = 60_000;

/*
 * preventDefault() makes the failed import resolve to undefined, so React.lazy throws "Cannot read properties of
 * undefined (reading 'default')" before the reload lands (Sentry KUKKUT-WEB-3). While the reload is on its way, that
 * error is expected: the error boundary shows nothing and monitoring drops it.
 */
let reloading = false;

export function isReloadingForStaleChunk(): boolean {
  return reloading;
}

export function shouldReloadForStaleChunk(now: number, lastReloadAt: number | null, online: boolean): boolean {
  if (!online) return false;
  return lastReloadAt === null || now - lastReloadAt > WINDOW_MS;
}

function readLast(): number | null {
  try {
    const value = Number(window.sessionStorage.getItem(KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function handleStaleChunks(): void {
  window.addEventListener('vite:preloadError', (event) => {
    const now = Date.now();
    if (!shouldReloadForStaleChunk(now, readLast(), navigator.onLine)) return;
    try {
      window.sessionStorage.setItem(KEY, String(now));
    } catch {
      // Storage blocked: without the guard a reload could repeat, so let the error show instead.
      return;
    }
    reloading = true;
    event.preventDefault();
    window.location.reload();
  });
}
