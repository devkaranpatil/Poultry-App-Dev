/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { planToFarmConfig } from '@/lib/planConfig';

const require = createRequire(import.meta.url);
const planner = require('../../backend/services/poultry/planner');

describe('the real planner hands a multi-shed farm to the workspace', () => {
  it('keeps the place, bird type, shed count and shed size', () => {
    const r = planner.planFarm({ state: 'Maharashtra', district: 'Pune', birdType: 'broiler', birds: 6000 });
    expect(r.kind).toBe('plan');
    const config = planToFarmConfig(r.plan.config);
    expect(r.plan.shedCount).toBeGreaterThan(1);
    expect(config.state).toBe('Maharashtra');
    expect(config.district).toBe('Pune');
    expect(config.birdType).toBe('broiler');
    expect(config.shedCount).toBe(r.plan.shedCount);
    expect(config.length).toBe(r.plan.shed.length);
    expect(config.width).toBe(r.plan.shed.width);
  });
});
