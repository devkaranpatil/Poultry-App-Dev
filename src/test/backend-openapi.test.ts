/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');

// Where backend/app.js mounts each router.
const MOUNTS: Record<string, string> = {
  '/api/health': '../../backend/routes/health',
  '/api/location': '../../backend/routes/location',
  '/api/farm': '../../backend/routes/farm',
  '/api/auth': '../../backend/routes/auth',
  '/api/configurations': '../../backend/routes/configurations',
  '/api/batches': '../../backend/routes/batches',
  '/api/ai': '../../backend/routes/ai',
  '/api/voice': '../../backend/routes/voice',
  '/api/risk': '../../backend/routes/risk',
  '/api/admin': '../../backend/routes/admin',
  '/api/feedback': '../../backend/routes/feedback',
};

type Layer = { route?: { path: string; methods: Record<string, boolean> } };

/** Every "METHOD /path" the routers serve, with :id written the OpenAPI way ({id}). */
function servedRoutes(): string[] {
  const out: string[] = [];
  const { farmRouter, workerRouter } = require('../../backend/routes/manager');
  const routers: Array<[string, { stack: Layer[] }]> = [...Object.entries(MOUNTS).map(([prefix, file]): [string, { stack: Layer[] }] => [prefix, require(file)]), ['/api/manager/:farmId', farmRouter], ['/api/worker', workerRouter]];
  for (const [prefix, router] of routers) {
    for (const layer of router.stack) {
      if (!layer.route) continue;
      const path = `${prefix}${layer.route.path === '/' ? '' : layer.route.path}`.replace(/:(\w+)/g, '{$1}');
      for (const method of Object.keys(layer.route.methods)) out.push(`${method.toUpperCase()} ${path}`);
    }
  }
  return out.sort();
}

describe('API reference', () => {
  it('serves an OpenAPI 3.1 document that describes every route the API serves', async () => {
    const response = await request(app).get('/api/openapi.json');
    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe('3.1.0');
    const documented = Object.entries(response.body.paths as Record<string, Record<string, unknown>>)
      .flatMap(([path, ops]) => Object.keys(ops).map((method) => `${method.toUpperCase()} ${path}`))
      .sort();
    expect(documented).toEqual(servedRoutes());
  });

  it('builds the request bodies from the validators the routes use', async () => {
    const { body } = await request(app).get('/api/openapi.json');
    const feedback = body.components.schemas.Feedback;
    expect(feedback.properties.kind.enum).toEqual(['problem', 'idea', 'praise', 'other']);
    expect(feedback.properties.message.maxLength).toBe(2000);
    expect(body.components.schemas.RiskRequest.properties.options.properties.trials).toMatchObject({ minimum: 500, maximum: 20000 });
  });

  it('shows the reference with Swagger UI at /api/docs', async () => {
    const response = await request(app).get('/api/docs');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toContain('/api/openapi.json');
    expect(response.text).toMatch(/swagger-ui-dist@\d+\.\d+\.\d+\//);
  });
});
