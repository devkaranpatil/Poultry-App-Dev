/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
const require = createRequire(import.meta.url);
const app = require('../../backend/app');

const post = (body: unknown) => request(app).post('/api/farm/plan').send(body as object);

describe('POST /api/farm/plan', () => {
  it('plans 100 layers in Pune', async () => {
    const res = await post({ birdType: 'layer-floor', state: 'Maharashtra', district: 'Pune', birds: 100 });
    expect(res.status).toBe(200);
    expect(res.body.data.kind).toBe('plan');
    expect(res.body.data.plan.sections).toHaveLength(7);
  });

  it('needs the loan answer when money is given', async () => {
    expect((await post({ birdType: 'layer-floor', state: 'Maharashtra', budgetInr: 500000 })).status).toBe(400);
  });

  it('ignores a loan answer without money', async () => {
    const res = await post({ birdType: 'layer-floor', state: 'Maharashtra', birds: 100, loan: 'unsure' });
    expect(res.status).toBe(200);
    expect(res.body.data.kind).toBe('plan');
  });

  it.each([
    [{ birdType: 'duck', state: 'Maharashtra' }],
    [{ birdType: 'broiler' }],
    [{ birdType: 'broiler', state: 'Maharashtra', birds: 0 }],
    [{ birdType: 'broiler', state: 'Maharashtra', birds: -5 }],
    [{ birdType: 'broiler', state: 'Maharashtra', birds: 'many' }],
    [{ birdType: 'broiler', state: 'Maharashtra', land: { acres: -1 } }],
  ])('rejects %j', async (body) => {
    expect((await post(body)).status).toBe(400);
  });

  it('is in the API reference', async () => {
    const { body } = await request(app).get('/api/openapi.json');
    expect(body.paths['/api/farm/plan'].post).toBeDefined();
  });
});
