/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { withoutQueries } from '@/lib/monitoring';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { toFarmPayload } from '@/services/calculation.service';
import { BIRD_OPTIONS, DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import { installFakeSupabase } from './helpers/fakeSupabase';

const require = createRequire(import.meta.url);
const supabase = installFakeSupabase();
const app = require('../../backend/app');
const schemas = require('../../backend/validators/requestSchemas');
const { runPoultryCalculation: run } = require('../../backend/services/poultry/calculator');

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const { state: _s, district: _d, beneficiaryCategory: _b, others: _o, ...shed } = config;
const other = { ...shed, birdType: 'desi', prices: {} };
const keys = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, 1]));
const long = `${'0'.repeat(450_000)}30`;

const ROUTES: Array<[string, object]> = [
  ['/api/farm/calculate', {}],
  ['/api/farm/bargain', { text: 'fewer birds but keep the profit' }],
  ['/api/farm/say', { text: 'I want more profit' }],
  ['/api/farm/compare', { change: { birds: 1000 } }],
  ['/api/risk/simulate', { options: { trials: 500 } }],
];

describe('only the fields of a farm get through', () => {
  const full = normalizeFarmConfig({ ...config, stockingDensity: 1.2, others: [{ ...other, prices: { feedInrPerKg: 41 } }] as never });
  const read = (value: object) => schemas.poultryCalculateRequest.parse({ config: value }).config;

  it('keeps every field the app sends or saves, and gives the same figures', () => {
    const payload = toFarmPayload(full);
    expect(read(payload)).toEqual(payload);
    const saved = schemas.saveConfigurationBody.parse({ name: 'Farm', config: { ...full, description: 'x' } }).config;
    expect(read(saved)).toEqual(full);
    expect(run(read(payload)).result).toEqual(run(payload).result);
  });

  it('knows every price there is', () => {
    const prices = BIRD_OPTIONS.flatMap(({ value }) => Object.entries(defaultPoultryAssumptions(value)).filter(([, price]) => typeof price === 'number').map(([field]) => field));
    for (const field of prices) expect(schemas.POULTRY_ASSUMPTION_FIELDS).toContain(field);
  });

  it('drops the rest', () => {
    const more = { ...toFarmPayload(full), secret: 1, others: [{ ...full.others![0], secret: 1, prices: { feedInrPerKg: 41, secret: 1 } }] };
    expect(JSON.stringify(read(more))).not.toContain('secret');
  });

  it.each([
    ['a config', []], ['a config', 'x'],
    ['another shed', { ...config, others: ['a'] }], ['another shed', { ...config, others: [null] }], ['another shed', { ...config, others: {} }], ['too many sheds', { ...config, others: Array(10).fill(other) }],
    ['prices', { ...config, others: [{ ...other, prices: 'x' }] }], ['prices', { ...config, others: [{ ...other, prices: [1] }] }],
    ['a size', { ...config, length: [30] }], ['a size', { ...config, others: [{ ...other, width: { a: 1 } }] }],
    ['a choice', { ...config, birdType: ['broiler'] }], ['a choice', { ...config, state: 'x'.repeat(81) }],
  ])('refuses %s that is not what it should be: %j', (_what, bad) => {
    expect(schemas.poultryCalculateRequest.safeParse({ config: bad }).success).toBe(false);
  });

  it('leaves out a price that cannot be, so that an old shared farm still opens', () => {
    const { others } = read({ ...config, others: [{ ...other, prices: { feedInrPerKg: '41', chickInr: -1, saleInrPerKg: null, fcr: 1.7 } }] });
    expect(others[0].prices).toEqual({ fcr: 1.7 });
  });

  it('still takes a size as short text', () => {
    expect(run(read({ ...config, length: '30' })).result.flock).toEqual(run({ ...config, length: 30 }).result.flock);
  });
});

describe.each(ROUTES)('%s with a request made to be slow', (route, more) => {
  const send = (value: unknown) => request(app).post(route).send({ ...more, config: value });
  beforeAll(async () => void (await send(config).expect(200)));

  it.each<[string, () => object]>([
    ['unknown fields in another shed', () => ({ ...config, others: [{ ...other, ...keys(75_000) }] })],
    ['unknown fields in the farm', () => ({ ...config, ...keys(80_000) })],
    ['unknown prices', () => ({ ...config, others: [{ ...other, prices: keys(75_000) }] })],
    ['a very long text for a shed', () => ({ ...config, others: ['a'.repeat(900_000)] })],
    ['a very long size', () => ({ ...config, length: long, shedCount: 50 })],
  ])('%s: under 200 ms', async (_what, make) => {
    const body = JSON.stringify({ ...more, config: make() });
    const times: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      const from = performance.now();
      const { status } = await request(app).post(route).set('content-type', 'application/json').send(body);
      times.push(performance.now() - from);
      expect([200, 400]).toContain(status);
    }
    expect(Math.min(...times)).toBeLessThan(200);
  });
});

describe('the AI routes', () => {
  it('refuse the same farms with a 400, before anything else is done', () => {
    const { prepareProject } = require('../../backend/routes/ai').__testables;
    const answer = (value: unknown) => {
      const seen = { status: 0, body: {} as { message?: string } };
      const res = { status: (code: number) => ((seen.status = code), res), json: (body: object) => ((seen.body = body), res), setHeader: () => res, getHeader: () => undefined };
      const project = prepareProject({ body: { config: value }, headers: {}, get: () => undefined }, res);
      return { project, ...seen };
    };
    const deep = JSON.parse('['.repeat(400_000) + ']'.repeat(400_000));
    for (const bad of [{ ...config, length: long }, { ...config, length: deep }, { ...config, others: ['a'] }]) expect(answer(bad)).toMatchObject({ project: null, status: 400 });
    // What the app shows today for a farm that is not complete.
    expect(answer(undefined)).toMatchObject({ project: null, status: 400, body: { message: 'Validation failed' } });
    const { project } = answer({ ...config, ...keys(1000) });
    expect(project.facts).toBeDefined();
    expect('k1' in project.input).toBe(false);
    supabase.restore();
  });
});

describe('error reports', () => {
  it('leave without the farm in the address', () => {
    const page = 'https://kukkut.example/farm?setup=SECRET#access_token=SECRET';
    const event = {
      message: `Failed at ${page}`,
      transaction: '/farm?setup=SECRET',
      request: { url: page, query_string: 'setup=SECRET', headers: { Referer: page, 'User-Agent': 'x' } },
      breadcrumbs: [
        { category: 'navigation', data: { from: '/farm?setup=SECRET', to: '/farm/money' } },
        { category: 'ui.click', message: 'button[aria-label="Delete SECRET"]' },
        { category: 'console', message: `opened ${page} now`, data: { arguments: [page, 7] } },
      ],
      exception: { values: [{ type: 'Error', value: `bad ${page}`, stacktrace: { frames: [{ filename: page, lineno: 3 }] } }] },
    };
    const sent = withoutQueries(event as never);
    expect(JSON.stringify(sent)).not.toContain('SECRET');
    expect(sent).toMatchObject({ transaction: '/farm', request: { url: 'https://kukkut.example/farm', headers: { 'User-Agent': 'x' } }, exception: { values: [{ stacktrace: { frames: [{ lineno: 3 }] } }] } });
    const page2 = { page, list: [{ url: page }], where: 'calculate', status: 500 };
    const more = withoutQueries({ extra: page2, breadcrumbs: [{ category: 'console', data: { arguments: ['failed', page2] } }] } as never);
    const clean = { page: 'https://kukkut.example/farm', list: [{ url: 'https://kukkut.example/farm' }], where: 'calculate', status: 500 };
    expect(more).toEqual({ extra: clean, breadcrumbs: [{ category: 'console', data: { arguments: ['failed', clean] } }] });
    const round: Record<string, unknown> = { page };
    round.self = round;
    expect(JSON.stringify(withoutQueries({ extra: round } as never))).not.toContain('SECRET');
    expect(withoutQueries({ message: 'Is it down? Yes' } as never)).toEqual({ message: 'Is it down? Yes' });
  });
});
