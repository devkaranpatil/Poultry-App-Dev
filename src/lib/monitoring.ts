/**
 * Error reporting to Sentry, only when VITE_SENTRY_DSN is set at build time. The SDK is loaded on demand, so builds
 * without a DSN (development, tests, forks) ship none of it. No personal data is sent: no IP address, no cookies, no
 * request bodies, and user emails are never attached.
 */
import { isReloadingForStaleChunk } from "./staleChunks";

type Reporter = (error: unknown, context?: Record<string, unknown>) => void;

let reporter: Reporter | null = null;

export function initMonitoring(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn || typeof window === "undefined") return;
  void import("@sentry/react")
    .then((Sentry) => {
      Sentry.init({
        dsn,
        environment: import.meta.env.MODE,
        release: (import.meta.env.VITE_RELEASE as string | undefined) || undefined,
        // No IP addresses: "Prevent Storing of IP Addresses" is on in the Sentry project's security settings.
        tracesSampleRate: 0,
        // Browser extensions and third-party scripts are not ours to fix.
        allowUrls: [window.location.origin],
        // The page is reloading onto a new deploy; the old build's errors are expected (staleChunks.ts).
        beforeSend: (event) => (isReloadingForStaleChunk() ? null : event),
      });
      reporter = (error, context) => Sentry.captureException(error, context ? { extra: context } : undefined);
    })
    .catch(() => {
      // Reporting is optional; a blocked or failed load must never affect the app.
    });
}

/** Sends an error to Sentry when monitoring is on; does nothing otherwise. */
export function reportError(error: unknown, context?: Record<string, unknown>): void {
  if (isReloadingForStaleChunk()) return;
  reporter?.(error, context);
}
