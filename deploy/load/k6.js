// Load test for the live API, run by hand from GitHub Actions (quality.yml, "k6 load test"). Gentle on purpose:
// the API runs on one free Oracle VM shared with the AI models. Public endpoints only, no sign-in, no AI model calls.
//
//   k6 run -e API_URL=https://kukkut-api.duckdns.org -e VUS=3 -e DURATION=1m deploy/load/k6.js
//
// The API allows 120 requests a minute per IP address (RATE_LIMIT_MAX). This test runs from one machine, so 3 virtual
// users (about 110 requests a minute) is the most it can send before the limiter answers 429; it measures response
// times under steady concurrent use, not the server's ceiling.
import http from 'k6/http';
import { check, sleep } from 'k6';

const API = __ENV.API_URL || 'https://kukkut-api.duckdns.org';
const SITE = __ENV.SITE_URL || 'https://kukkut.pages.dev';

export const options = {
  scenarios: {
    planners: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '20s', target: Number(__ENV.VUS || 3) },
        { duration: __ENV.DURATION || '1m', target: Number(__ENV.VUS || 3) },
        { duration: '10s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:calculate}': ['p(95)<1500'],
    'http_req_duration{name:health}': ['p(95)<500'],
  },
};

// The demo farm (src/lib/demoFarm.ts) with the size changed per request, so the calculation cache is not all hits.
function farm() {
  const length = 10 + Math.floor(Math.random() * 30);
  return {
    config: {
      length, width: 7, eavesHeight: 2.1, ridgeHeight: 3.5, housingSystem: 'open-sided', roofType: 'gable',
      frameMaterial: 'steel-truss', roofSheet: 'gi-sheet', sideWalls: 'mesh-curtain', entry: 'door-footbath',
      birdType: 'broiler', stockingDensity: null, cageTiers: 3, feedingSystem: 'manual', farmingModel: 'independent',
      beneficiaryCategory: 'general', state: 'Maharashtra', district: 'Nagpur',
    },
  };
}

export default function () {
  const headers = { 'content-type': 'application/json', origin: SITE };
  const health = http.get(`${API}/api/health`, { tags: { name: 'health' } });
  check(health, { 'health 200': (r) => r.status === 200 });

  // Someone working through an estimate recalculates a few times.
  for (let i = 0; i < 3; i += 1) {
    const res = http.post(`${API}/api/farm/calculate`, JSON.stringify(farm()), { headers, tags: { name: 'calculate' } });
    check(res, { 'calculate 200': (r) => r.status === 200 && r.json('success') === true });
    sleep(1 + Math.random() * 2);
  }

  const status = http.get(`${API}/api/ai/status`, { tags: { name: 'ai-status' } });
  check(status, { 'ai status 200': (r) => r.status === 200 });
  sleep(2);
}
