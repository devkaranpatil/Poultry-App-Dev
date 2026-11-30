/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
const require = createRequire(import.meta.url);
const app = require('../../backend/app');

const post = (path: string, body: unknown) => request(app).post(path).send(body as object);

const CONFIG = {
  length: 30, width: 7.6, eavesHeight: 2.1, ridgeHeight: 3.5, housingSystem: 'open-sided', roofType: 'gable',
  frameMaterial: 'steel-truss', roofSheet: 'gi-sheet', sideWalls: 'mesh-curtain', entry: 'door-footbath', birdType: 'broiler',
  stockingDensity: null, cageTiers: 3, feedingSystem: 'manual', farmingModel: 'independent', beneficiaryCategory: 'general',
  stateName: 'Maharashtra', district: 'Pune', shedCount: 2,
};

describe('POST /api/farm/calculate sections', () => {
  it('returns the seven sections, the shed count and the monthly profit from the server', async () => {
    const res = await post('/api/farm/calculate', { config: CONFIG, assumptions: {} });
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.shedCount).toBe(2);
    expect(data.sections.map((s: { id: string }) => s.id)).toEqual(['sheds', 'water', 'feed', 'chickens', 'manure', 'climate', 'money']);
    const total = data.sections.reduce((sum: number, s: { totalInr: number }) => sum + s.totalInr, 0);
    expect(total).toBe(data.cost.projectCost);
    expect(data.monthlyProfitInr).toBe(Math.round(data.returns.annualProfit / 12));
  });
});
