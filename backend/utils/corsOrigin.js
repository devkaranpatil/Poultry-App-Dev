// Which website origins may call the API from a browser.
//
// CORS_ORIGINS lists exact origins (the live site, localhost). CORS_PREVIEW_SUFFIX, when set (for example
// "kukkut.pages.dev"), also admits Cloudflare Pages preview deploys: https://<one label>.kukkut.pages.dev, which only
// the Pages project's owner can publish (.github/workflows/preview-frontend.yml). Only https and one plain label
// (letters, digits, hyphens) are accepted, so "evil.com/x.kukkut.pages.dev" or "a.b.kukkut.pages.dev" are not.

function parseOrigins(value) {
  return String(value || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function previewPattern(suffix) {
  const clean = String(suffix || "").trim().replace(/^\.+/, "").toLowerCase();
  if (!clean || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(clean)) return null;
  return new RegExp(`^https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.${clean.replace(/\./g, "\\.")}$`);
}

/** Builds the origin check from the environment. No list outside production allows every origin (local work). */
function createOriginCheck({ origins, previewSuffix, isProduction }) {
  const allowed = parseOrigins(origins);
  const preview = previewPattern(previewSuffix);
  return {
    allowed,
    isAllowed(origin) {
      if (!origin) return true; // same-origin requests, curl, server-to-server
      if (!isProduction && allowed.length === 0) return true;
      if (allowed.includes(origin)) return true;
      return Boolean(preview && preview.test(origin));
    },
  };
}

module.exports = { createOriginCheck, parseOrigins, previewPattern };
