/**
 * Error reporting to Sentry, only when VITE_SENTRY_DSN is set at build time. The SDK is loaded on demand, so builds
 * without a DSN (development, tests, forks) ship none of it. No personal data is sent: no IP address, no cookies, no
 * request bodies, and user emails are never attached.
 */
import type { ErrorEvent } from "@sentry/react";
import { isReloadingForStaleChunk } from "./staleChunks";

type Reporter = (error: unknown, context?: Record<string, unknown>) => void;

let reporter: Reporter | null = null;

/** Longer text is cut before it is searched. */
const MAX_TEXT = 2000;
/** An address without what follows its path: a shared link holds the farm, its names and its land in `?setup=`. */
const bare = (address: string) => address.replace(/[?#].*$/s, "");
/** The same for every address inside a sentence. */
const bareWithin = (text: string) => text.slice(0, MAX_TEXT).replace(/([\w/.-])[?#][^\s"'<>()]*=[^\s"'<>()]*/g, "$1");
const ADDRESSES = new Set(["url", "from", "to"]);

/** Deeper than this, what a report carries is left out. */
const MAX_DEPTH = 6;

function bareData(data: Record<string, unknown>, depth = 0): Record<string, unknown> {
  const clean = (key: string, value: unknown, level: number): unknown => {
    if (typeof value === "string") return ADDRESSES.has(key) ? bare(value) : bareWithin(value);
    if (typeof value !== "object" || value === null) return value;
    if (level >= MAX_DEPTH) return "[left out]";
    return Array.isArray(value) ? value.map((each) => clean("", each, level + 1)) : bareData(value as Record<string, unknown>, level + 1);
  };
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, clean(key, value, depth)]));
}

/**
 * An error report without the queries of the addresses in it, and without the clicks before the error: those name
 * the button pressed, and some buttons are named after a farm or a worker.
 */
export function withoutQueries(event: ErrorEvent): ErrorEvent {
  const next = { ...event };
  if (next.message) next.message = bareWithin(next.message);
  if (next.transaction) next.transaction = bare(next.transaction);
  if (next.extra) next.extra = bareData(next.extra);
  if (next.request) {
    const { query_string: _query, ...request } = next.request;
    const headers = Object.entries(request.headers ?? {}).filter(([name]) => name.toLowerCase() !== "referer");
    next.request = { ...request, ...(request.url ? { url: bare(request.url) } : {}), ...(request.headers ? { headers: Object.fromEntries(headers) } : {}) };
  }
  if (next.breadcrumbs) {
    next.breadcrumbs = next.breadcrumbs.filter((crumb) => !crumb.category?.startsWith("ui.")).map((crumb) => ({
      ...crumb,
      ...(crumb.message ? { message: bareWithin(crumb.message) } : {}),
      ...(crumb.data ? { data: bareData(crumb.data) } : {}),
    }));
  }
  if (next.exception?.values) {
    next.exception = {
      ...next.exception,
      values: next.exception.values.map((each) => ({
        ...each,
        ...(each.value ? { value: bareWithin(each.value) } : {}),
        ...(each.stacktrace?.frames ? { stacktrace: { ...each.stacktrace, frames: each.stacktrace.frames.map((frame) => ({ ...frame, ...(frame.filename ? { filename: bare(frame.filename) } : {}), ...(frame.abs_path ? { abs_path: bare(frame.abs_path) } : {}) })) } } : {}),
      })),
    };
  }
  return next;
}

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
        beforeSend: (event) => (isReloadingForStaleChunk() ? null : withoutQueries(event)),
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
