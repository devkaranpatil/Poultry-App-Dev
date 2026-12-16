#!/usr/bin/env bash
# Rebuilds the app for the audit stack and starts mock auth (:5392), API (:5391) and the preview (:5390) in the
# background; logs go to audit/raw/stack-*.log. Stop them by their ports when done.
set -e
cd "$(dirname "$0")/../.."
VITE_API_BASE_URL=http://localhost:5391 VITE_SUPABASE_URL=http://localhost:5392 VITE_SUPABASE_PUBLISHABLE_KEY=e2e-publishable-key \
  npx vite build --outDir audit/.dist --emptyOutDir > audit/raw/vite-build-latest.txt 2>&1
(MOCK_SUPABASE_PORT=5392 MOCK_SUPABASE_KEY=e2e-publishable-key node e2e/support/mock-supabase-auth.mjs > audit/raw/stack-auth.log 2>&1 &)
(PORT=5391 NODE_ENV=development DATABASE_URL=pglite:memory SUPABASE_URL=http://localhost:5392 SUPABASE_PUBLISHABLE_KEY=e2e-publishable-key \
  CORS_ORIGINS=http://localhost:5390 AUTH_RATE_LIMIT_MAX=1000 RATE_LIMIT_MAX=5000 LLM_MODELS_DIR=e2e-no-models LLM_CHAIN=local AI_WARMUP=off \
  node backend/index.js > audit/raw/stack-api.log 2>&1 &)
(npx vite preview --outDir audit/.dist --port 5390 --strictPort > audit/raw/stack-web.log 2>&1 &)
for i in $(seq 1 90); do
  a=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:5391/api/health || true); w=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:5390/ || true)
  m=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:5392/health || true); [ "$a$w$m" = 200200200 ] && { echo "stack up"; exit 0; }; sleep 1
done
echo "stack did not come up: api=$a web=$w auth=$m"; exit 1
