/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { saveConfigurationBody } = require('../../backend/validators/requestSchemas');
const { buildProjectFacts } = require('../../backend/services/assistant/prompt');
const planner = require('../../backend/services/poultry/planner');

describe('number of sheds in a saved farm', () => {
  it('defaults to one shed and keeps a valid count', () => {
    expect(DEFAULT_CONFIG.shedCount).toBe(1);
    expect(normalizeFarmConfig({}).shedCount).toBe(1);
    expect(normalizeFarmConfig({ shedCount: 3 }).shedCount).toBe(3);
  });

  it('clamps and repairs a bad count', () => {
    expect(normalizeFarmConfig({ shedCount: 0 }).shedCount).toBe(1);
    expect(normalizeFarmConfig({ shedCount: 99 }).shedCount).toBe(50);
    expect(normalizeFarmConfig({ shedCount: 2.7 }).shedCount).toBe(2);
    expect(normalizeFarmConfig({ shedCount: 'abc' as unknown as number }).shedCount).toBe(1);
  });

  it('is accepted by the save route, within 1 to 50', () => {
    const body = { name: 'Two sheds', config: { ...DEFAULT_CONFIG, shedCount: 2 } };
    const parsed = saveConfigurationBody.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(parsed.data.config.shedCount).toBe(2);
    expect(saveConfigurationBody.safeParse({ ...body, config: { ...DEFAULT_CONFIG, shedCount: 0 } }).success).toBe(false);
    expect(saveConfigurationBody.safeParse({ ...body, config: { ...DEFAULT_CONFIG, shedCount: 51 } }).success).toBe(false);
  });

  it('tells the AI how many sheds the farm has', () => {
    const e = planner.evaluate({ state: 'Maharashtra', district: 'Pune', birdType: 'broiler' }, 6000);
    expect(e.layout.shedCount).toBeGreaterThan(1);
    expect(buildProjectFacts(e.config, e.result).shed.shedCount).toBe(e.layout.shedCount);
  });
});
