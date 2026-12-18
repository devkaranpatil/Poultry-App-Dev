// Playwright config for the throwaway audit. The audit stack is started by hand (see audit/README.md), so there is
// no webServer here and nothing touches the dev or production backends.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: /audit\.spec\.mjs$/,
  workers: 1,
  reporter: [['list']],
  outputDir: '../raw/playwright-output',
  // Reduced motion: the home page's CSS scroll reveal keys off the real viewport, so a full-page screenshot would
  // show every section below the fold as blank (and axe would read text mid-fade as low contrast).
  use: { baseURL: 'http://localhost:5390', browserName: 'chromium', deviceScaleFactor: 1, reducedMotion: 'reduce', colorScheme: process.env.AUDIT_SCHEME === 'dark' ? 'dark' : 'light' },
});
