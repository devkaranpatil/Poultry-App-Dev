/**
 * Registers public/sw.js in production builds, after the page has loaded so it never slows the first visit.
 * Development and tests skip it: a cached app shell there would hide code changes.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Installable and offline use are extras; the app works the same without them.
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
