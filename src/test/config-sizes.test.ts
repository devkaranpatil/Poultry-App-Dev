/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import golden from './fixtures/golden-figures.json';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const schemas = require('../../backend/validators/requestSchemas');
const { runPoultryCalculation: run, normalizePoultryConfig } = require('../../backend/services/poultry/calculator');

const mixed = golden.find((each) => each.name.includes('all four birds'))!.config as Record<string, unknown> & { others: Array<Record<string, unknown>> };
const farm: Record<string, unknown> = golden[0].config;
/** Every public route that is sent a farm, with the rest of what it needs. */
const ROUTES: Array<[string, object]> = [
  ['/api/farm/calculate', {}],
  ['/api/farm/bargain', { text: 'fewer birds but keep the profit' }],
  ['/api/farm/say', { text: 'make the shed 2 metres longer' }],
  ['/api/farm/compare', { change: { birds: 1000 } }],
  ['/api/risk/simulate', { options: { trials: 500 } }],
];
const send = (route: string, more: object, config: object) => request(app).post(route).send({ ...more, config });
const SIZES = ['length', 'width', 'eavesHeight', 'ridgeHeight'] as const;
const NUMBERS = [...SIZES, 'shedCount', 'stockingDensity', 'cageTiers'] as const;
const texts = (config: Record<string, unknown>) => ({ ...config, ...Object.fromEntries(NUMBERS.filter((field) => config[field] !== null).map((field) => [field, String(config[field])])) });
const long = `${'0'.repeat(450_000)}30`;

describe('sizes sent as text', () => {
  it('gives the same figures for "30" as for 30, also in the other houses', () => {
    const said = { ...texts(mixed), others: mixed.others.map(texts) };
    expect(run(said).result).toEqual(run(mixed).result);
  });

  it('makes the sizes real numbers once, and leaves bad ones to be refused in today’s words', () => {
    const read = normalizePoultryConfig({ ...texts(mixed), others: mixed.others.map(texts) });
    for (const shed of [read, ...read.others]) for (const field of SIZES) expect(shed[field]).toBeTypeOf('number');
    for (const bad of ['', 'long', null, undefined, {}]) expect(run({ ...farm, length: bad }).errors.length).toBe('Length must be a positive number');
    expect(run({ ...farm, length: '5000' }).errors.length).toMatch(/^Length must be between/);
  });

  it('counts only prices that are numbers in the other houses', () => {
    const others = mixed.others.map((each) => ({ ...each, prices: { ...(each.prices as object), feedInrPerKg: long, chickInr: [40] } }));
    expect(run({ ...mixed, others }).result).toEqual(run(mixed).result);
  });
});

describe.each(ROUTES)('%s', (route, more) => {
  // The first request loads what the route needs.
  beforeAll(async () => void (await send(route, more, farm).expect(200)));

  it('takes short text', async () => {
    await send(route, more, texts(farm)).expect(200);
  });

  it('refuses text of any length at once, in the open house and in the others', async () => {
    for (const config of [{ ...farm, length: long }, { ...mixed, others: [{ ...mixed.others[0], width: long }] }]) {
      const times: number[] = [];
      for (let i = 0; i < 3; i += 1) {
        const from = performance.now();
        const answer = await send(route, more, config);
        times.push(performance.now() - from);
        expect(answer.status).toBe(400);
        expect(answer.body.message).toMatch(/^(Length|Width) must be a number$/);
      }
      expect(Math.min(...times)).toBeLessThan(50);
    }
  });

  it('refuses a list of one number', async () => {
    expect((await send(route, more, { ...farm, length: [30] })).body.message).toBe('Length must be a number');
    expect((await send(route, more, { ...farm, others: [{ ...mixed.others[0], shedCount: [2] }] })).status).toBe(400);
  });
});

describe.each(Object.entries({ calculate: schemas.poultryCalculateRequest, bargain: schemas.farmBargainRequest, say: schemas.farmSayRequest, compare: schemas.farmCompareRequest, risk: schemas.poultryRiskRequest }))('the schema of %s', (_name, schema) => {
  const isRead = (config: object) => schema.safeParse({ text: 'more birds', change: {}, config }).success;

  it.each(NUMBERS)('takes %s as a number or short text, and as nothing else', (field) => {
    for (const good of [30, '30', '1'.repeat(20), null, undefined]) expect(isRead({ ...farm, [field]: good })).toBe(true);
    for (const bad of [[30], [], { a: 1 }, '1'.repeat(21)]) {
      expect(isRead({ ...farm, [field]: bad })).toBe(false);
      expect(isRead({ ...farm, others: [mixed.others[1], { ...mixed.others[0], [field]: bad }] })).toBe(false);
    }
  });
});
