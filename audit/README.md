# Frontend audit: how to re-run it

Throwaway tooling for `FINDINGS.md` and, later, `REPORT.md`. Nothing here is part of the app or its build.

## 1. Start the isolated audit stack (three terminals, or background them)

It uses a production build, the real backend with an in-memory database, and the e2e mock of Supabase Auth, so no
real accounts or data are touched.

```sh
# Build pointed at the audit API and mock auth
VITE_API_BASE_URL=http://localhost:5391 VITE_SUPABASE_URL=http://localhost:5392 \
VITE_SUPABASE_PUBLISHABLE_KEY=e2e-publishable-key npx vite build --outDir audit/.dist --emptyOutDir

MOCK_SUPABASE_PORT=5392 MOCK_SUPABASE_KEY=e2e-publishable-key node e2e/support/mock-supabase-auth.mjs
PORT=5391 NODE_ENV=development DATABASE_URL=pglite:memory SUPABASE_URL=http://localhost:5392 \
  SUPABASE_PUBLISHABLE_KEY=e2e-publishable-key CORS_ORIGINS=http://localhost:5390 AUTH_RATE_LIMIT_MAX=1000 \
  RATE_LIMIT_MAX=5000 LLM_MODELS_DIR=e2e-no-models LLM_CHAIN=local AI_WARMUP=off node backend/index.js
npx vite preview --outDir audit/.dist --port 5390 --strictPort
```

## 2. Run the checks

```sh
(cd audit/scripts && npm install)                       # @axe-core/playwright, once
npx playwright install chromium                         # once per machine

# axe + screenshots + states + touch targets (light), then dark
npx playwright test -c audit/scripts/audit.config.mjs
AUDIT_SCHEME=dark AUDIT_SHOTS=screenshots-dark AUDIT_RAW=raw/dark npx playwright test -c audit/scripts/audit.config.mjs

# Lighthouse via Unlighthouse (mobile throttled, then desktop), and the home page directly
bash audit/scripts/run-lighthouse.sh
npx lighthouse@12.6.1 http://localhost:5390/ --output=json --output-path=audit/raw/lighthouse-home/mobile.json --form-factor=mobile
npx lighthouse@12.6.1 http://localhost:5390/ --output=json --output-path=audit/raw/lighthouse-home/desktop.json --preset=desktop

node audit/scripts/lighthouse-table.mjs mobile && node audit/scripts/lighthouse-table.mjs desktop
node audit/scripts/route-chunks.mjs
node audit/scripts/score-table.mjs > audit/raw/score-table.md
```

For the "after" pass, set `AUDIT_SHOTS=after` (and `AUDIT_ONLY=/route,/route` to limit it to changed routes).

## Layout

- `FINDINGS.md`: the findings table, with a Decision column for the owner to fill in
- `screenshots/`: `<route>-<width>.png`, `-scroll<n>.png` for panels that scroll, `-state-<state>` for loading,
  empty, API-error, validation and long-name states
- `screenshots-dark/`: the same in dark theme
- `raw/`: tool output (axe JSON per route, Unlighthouse/Lighthouse reports, console log, build sizes, code scan)
- `raw/screenshots-first-pass/`: the first pass, before reduced motion was on (kept as evidence of the reveal artefact)
