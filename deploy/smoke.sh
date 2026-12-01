#!/usr/bin/env bash
# Smoke tests against the live site: the API, the assistant, a farm calculation, CORS for the frontend's origin, the
# frontend itself and (when SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are set) the sign-in service.
# Exits non-zero if any check fails. The API deploy workflow rolls the API back when this fails.
#
#   bash deploy/smoke.sh
#   API_URL=https://kukkut-api.duckdns.org SITE_URL=https://kukkut.pages.dev bash deploy/smoke.sh
set -uo pipefail
API_URL="${API_URL:-https://kukkut-api.duckdns.org}"
SITE_URL="${SITE_URL:-https://kukkut.pages.dev}"
failures=0

check() {
  local name="$1" body="$2" pattern="$3"
  if printf '%s' "$body" | grep -qi -- "$pattern"; then
    echo "ok   $name"
  else
    echo "FAIL $name: expected $pattern, got: $(printf '%s' "$body" | head -c 300)" >&2
    failures=$((failures + 1))
  fi
}

fetch() { curl -sS -m 30 --retry 2 --retry-all-errors "$@" 2>&1; }

check "API health and database" "$(fetch "$API_URL/api/health")" '"state":"connected"'
check "assistant enabled" "$(fetch "$API_URL/api/ai/status")" '"enabled":true'

sample='{"config":{"length":14,"width":7,"eavesHeight":2.1,"ridgeHeight":3.5,"housingSystem":"open-sided","roofType":"gable","frameMaterial":"steel-truss","roofSheet":"gi-sheet","sideWalls":"mesh-curtain","entry":"door-footbath","birdType":"broiler","stockingDensity":null,"cageTiers":3,"feedingSystem":"manual","farmingModel":"independent","beneficiaryCategory":"general","state":"Maharashtra","district":"Pune"}}'
check "farm calculation" "$(fetch -X POST "$API_URL/api/farm/calculate" -H 'content-type: application/json' -H "origin: $SITE_URL" -d "$sample")" '"success":true'

check "CORS allows the frontend" \
  "$(fetch -o /dev/null -D - -X OPTIONS "$API_URL/api/farm/calculate" -H "origin: $SITE_URL" -H 'access-control-request-method: POST' -H 'access-control-request-headers: content-type')" \
  "access-control-allow-origin: $SITE_URL"

check "frontend home" "$(fetch "$SITE_URL/")" '<div id="root">'
check "frontend setup questions route" "$(fetch -o /dev/null -w '%{http_code}' "$SITE_URL/start")" '^200$'
# The old estimate page moved to the setup questions (public/_redirects): a permanent redirect to /start.
check "old estimate route redirects" "$(fetch -o /dev/null -w '%{http_code} %{redirect_url}' "$SITE_URL/estimate")" '^301 .*/start$'

if [ -n "${SUPABASE_URL:-}" ] && [ -n "${SUPABASE_PUBLISHABLE_KEY:-}" ]; then
  check "sign-in service with Google" "$(fetch "$SUPABASE_URL/auth/v1/settings" -H "apikey: $SUPABASE_PUBLISHABLE_KEY")" '"google":true'
fi

if [ "$failures" -gt 0 ]; then
  echo "$failures smoke test(s) failed" >&2
  exit 1
fi
echo "All smoke tests passed"
