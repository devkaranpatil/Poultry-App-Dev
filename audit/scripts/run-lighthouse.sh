#!/usr/bin/env bash
# Mobile (throttled) then desktop, against the production build on :5390.
set -u
cd "$(dirname "$0")/../.."
npx --yes unlighthouse-ci@0.16.3 --site http://localhost:5390 --urls "/,/start,/start/result,/demo,/demo/water,/demo/feed,/demo/chickens,/demo/manure,/demo/climate,/demo/money/cost,/demo/money/earnings,/demo/money/loan,/demo/money/risk,/demo/money/report,/demo/ask,/login,/signup,/forgot-password,/privacy,/terms,/cookies,/support" --config-file audit/scripts/unlighthouse.config.mjs --mobile --throttle --reporter jsonExpanded --output-path audit/raw/unlighthouse-mobile --disable-robots-txt --disable-sitemap > audit/raw/unlighthouse-mobile.log 2>&1
echo "mobile exit $?"
npx --yes unlighthouse-ci@0.16.3 --site http://localhost:5390 --urls "/,/start,/start/result,/demo,/demo/water,/demo/feed,/demo/chickens,/demo/manure,/demo/climate,/demo/money/cost,/demo/money/earnings,/demo/money/loan,/demo/money/risk,/demo/money/report,/demo/ask,/login,/signup,/forgot-password,/privacy,/terms,/cookies,/support" --config-file audit/scripts/unlighthouse.config.mjs --desktop --reporter jsonExpanded --output-path audit/raw/unlighthouse-desktop --disable-robots-txt --disable-sitemap > audit/raw/unlighthouse-desktop.log 2>&1
echo "desktop exit $?"
