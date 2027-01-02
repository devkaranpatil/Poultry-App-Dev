import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run the real backend and frontend against a dedicated
 * in-memory Postgres (PGlite) and a mock of Supabase Auth, so they never touch development or
 * production data and never send email.
 */
// A second run beside the first takes its own ports, and with E2E_BUILT the built site: two dev servers in one folder
// would share a cache. E2E_PORT=5490 E2E_BUILT=1 npx playwright test goals
const WEB_PORT = Number(process.env.E2E_PORT) || 5390;
const API_PORT = WEB_PORT + 1;
const AUTH_PORT = WEB_PORT + 2;
const BUILT = process.env.E2E_BUILT ? `test-results-${WEB_PORT}/site` : null;
const AUTH_URL = `http://localhost:${AUTH_PORT}`;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const AUTH_KEY = "e2e-publishable-key";
const DATABASE_URL = process.env.E2E_DATABASE_URL || "pglite:memory";
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  outputDir: BUILT ? `test-results-${WEB_PORT}/output` : undefined,
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: WEB_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Locally reuse the installed Chrome; CI installs Playwright's Chromium.
    channel: isCI ? undefined : "chrome",
    // The guide starts with its voice off: a test run would read aloud through the speakers of whoever is at the computer.
    storageState: { cookies: [], origins: [{ origin: WEB_URL, localStorage: [{ name: "farm.assistant.voice", value: "off" }] }] },
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      testIgnore: /mobile\.spec\.ts/,
    },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /(mobile|layout)\.spec\.ts/ },
  ],
  webServer: [
    {
      command: "node e2e/support/mock-supabase-auth.mjs",
      url: `${AUTH_URL}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { MOCK_SUPABASE_PORT: String(AUTH_PORT), MOCK_SUPABASE_KEY: AUTH_KEY },
    },
    {
      command: "node backend/index.js",
      url: `http://localhost:${API_PORT}/api/health`,
      // Never reuse whatever already listens on the port: it may be another app.
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(API_PORT),
        NODE_ENV: "development",
        DATABASE_URL,
        SUPABASE_URL: AUTH_URL,
        SUPABASE_PUBLISHABLE_KEY: AUTH_KEY,
        CORS_ORIGINS: WEB_URL,
        AUTH_RATE_LIMIT_MAX: "1000",
        RATE_LIMIT_MAX: "5000",
        // The end-to-end tests run with the AI model "not installed", whatever is on this machine. LLM_CHAIN=local
        // also leaves out the hosted models: with their keys in a laptop's backend/.env the advisor was "set up",
        // the tests expecting it not to be failed, and a run could spend real hosted calls.
        LLM_MODELS_DIR: "e2e-no-models",
        LLM_CHAIN: "local",
        AI_WARMUP: "off",
        // The tests stand in for the browser's own speech recognition, also where the speech program is installed.
        SPEECH_PYTHON: "off",
      },
    },
    {
      command: BUILT
        ? `npx vite build --mode development --outDir ${BUILT} --emptyOutDir && npx vite preview --outDir ${BUILT} --port ${WEB_PORT} --strictPort`
        : `npx vite --port ${WEB_PORT} --strictPort`,
      url: WEB_URL,
      // Never reuse whatever already listens on the port: it may be another app.
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        // The 3D tests look into the scene through hooks that a production build leaves out.
        ...(BUILT ? { NODE_ENV: "development" } : {}),
        VITE_API_BASE_URL: `http://localhost:${API_PORT}`,
        VITE_SUPABASE_URL: AUTH_URL,
        VITE_SUPABASE_PUBLISHABLE_KEY: AUTH_KEY,
      },
    },
  ],
});
