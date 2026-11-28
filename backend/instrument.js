// Error reporting to Sentry, only when SENTRY_DSN is set in backend/.env. index.js loads this before anything else,
// as the SDK requires. Only server errors (5xx) are reported. No personal data is sent: no IP address, no cookies,
// no Authorization header, no request bodies (they can hold farm details or questions).
const Sentry = require("@sentry/node");

const dsn = process.env.SENTRY_DSN;
const enabled = Boolean(dsn) && process.env.NODE_ENV !== "test";

if (enabled) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || "development",
    release: process.env.SENTRY_RELEASE || undefined,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        if (event.request.headers) {
          for (const name of Object.keys(event.request.headers)) {
            if (/^(authorization|cookie|x-forwarded-for|x-real-ip)$/i.test(name)) delete event.request.headers[name];
          }
        }
      }
      if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
      return event;
    },
  });
}

module.exports = { Sentry, monitoringEnabled: enabled };
