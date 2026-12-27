/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import { change, startHistory, undo } from '@/lib/farmHistory';
import type { FarmState } from '@/lib/farmState';
import { cleanHouseName } from '@/lib/houseRules';
import { poultryLoanTerms } from '@/lib/loan';
import { withoutQueries } from '@/lib/monitoring';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { houses } from '@/lib/shedGroups';
import { toFarmPayload } from '@/services/calculation.service';
import { BIRD_OPTIONS, DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { installFakeSupabase } from './helpers/fakeSupabase';
import golden from './fixtures/golden-figures.json';

const require = createRequire(import.meta.url);
const supabase = installFakeSupabase();
const app = require('../../backend/app');
const schemas = require('../../backend/validators/requestSchemas');
const rules = require('../../backend/validators/houseRules');
const { runPoultryCalculation: run, normalizePoultryConfig } = require('../../backend/services/poultry/calculator');
const { simulatePoultryRisk } = require('../../backend/services/risk/poultryRisk');
const manager = require('../../backend/services/manager');

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const farm: FarmState = { config, assumptions: defaultPoultryAssumptions('broiler', 'independent', 'Maharashtra'), loanTerms: poultryLoanTerms('broiler') };
const { state: _s, district: _d, beneficiaryCategory: _b, ...shed } = config;
const other = { ...shed, id: 'h2', birdType: 'desi', prices: {} };
const keys = (count: number, value: (i: number) => unknown = () => 1) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, value(i)]));
const nested = (depth: number) => JSON.parse('['.repeat(depth) + ']'.repeat(depth));

const ROUTES: Array<[string, object]> = [
  ['/api/farm/calculate', {}],
  ['/api/farm/bargain', { text: 'fewer birds but keep the profit' }],
  ['/api/farm/say', { text: 'I want more profit' }],
  ['/api/farm/compare', { change: { birds: 1000 } }],
  ['/api/risk/simulate', { options: { trials: 500 } }],
];

describe('only the fields of a farm get through', () => {
  const full = normalizeFarmConfig({ ...config, name: 'North', land: { areaSqm: 9000, reservedSqm: 100 }, stockingDensity: 1.2, others: [{ ...other, name: 'South', prices: { feedInrPerKg: 41 } }] as never });
  const read = (value: object) => schemas.poultryCalculateRequest.parse({ config: value }).config;

  it('keeps every field the app sends or saves, and gives the same figures', () => {
    const payload = toFarmPayload(full);
    expect(read(payload)).toEqual(payload);
    const saved = schemas.saveConfigurationBody.parse({ name: 'Farm', config: { ...full, description: 'x', assumptions: { chickInr: 40 }, loanTerms: farm.loanTerms } }).config;
    expect(read(saved)).toEqual(full);
    expect(normalizeFarmConfig(normalizePoultryConfig(payload))).toMatchObject({ ...full, state: '' });
    for (const each of golden) expect(run(read(each.config), each.assumptions).result).toEqual(run(each.config, each.assumptions).result);
  });

  it('knows every price there is', () => {
    const prices = BIRD_OPTIONS.flatMap(({ value }) => Object.entries(defaultPoultryAssumptions(value)).filter(([, price]) => typeof price === 'number').map(([field]) => field));
    for (const field of prices) expect(schemas.POULTRY_ASSUMPTION_FIELDS).toContain(field);
  });

  it('drops the rest, at the schema and in the calculator', () => {
    const more = { ...toFarmPayload(full), secret: 1, land: { ...full.land, secret: 1 }, others: [{ ...full.others![0], secret: 1, state: 'Goa', prices: { feedInrPerKg: 41, secret: 1 } }] };
    expect(JSON.stringify(read(more))).not.toMatch(/secret|Goa/);
    expect(JSON.stringify(run(more).config)).not.toMatch(/secret|Goa/);
  });

  it.each([
    ['a config', []], ['a config', 'x'], ['a config', 5],
    ['another house', { ...config, others: ['a'] }], ['another house', { ...config, others: [null] }], ['another house', { ...config, others: [[]] }], ['another house', { ...config, others: {} }],
    ['prices', { ...config, others: [{ ...other, prices: 'x' }] }], ['prices', { ...config, others: [{ ...other, prices: [1] }] }], ['prices', { ...config, others: [{ ...other, prices: { feedInrPerKg: '41' } }] }], ['prices', { ...config, others: [{ ...other, prices: { feedInrPerKg: -1 } }] }],
    ['a choice', { ...config, birdType: ['broiler'] }], ['a choice', { ...config, state: 'x'.repeat(81) }],
  ])('refuses %s that is not what it should be: %j', (_what, bad) => {
    expect(schemas.poultryCalculateRequest.safeParse({ config: bad }).success).toBe(false);
  });
});

describe.each(ROUTES)('%s with a request made to be slow', (route, more) => {
  const send = (value: unknown) => request(app).post(route).send({ ...more, config: value });
  beforeAll(async () => void (await send(config).expect(200)));

  it.each<[string, () => unknown]>([
    ['unknown fields in another house', () => ({ ...config, others: [{ ...other, ...keys(75_000) }] })],
    ['unknown fields in the farm', () => ({ ...config, ...keys(80_000) })],
    ['unknown prices', () => ({ ...config, others: [{ ...other, prices: keys(75_000) }] })],
    ['a very long list of houses', () => ({ ...config, others: Array(240_000).fill('a') })],
    ['deep lists', () => ({ ...config, length: 'DEEP' })],
  ])('%s: under 200 ms', async (_what, make) => {
    const body = JSON.stringify({ ...more, config: make() }).replace('"DEEP"', '['.repeat(400_000) + ']'.repeat(400_000));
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
  it('refuse the same farms with a 400, before anything else is done', async () => {
    const { prepareProject } = require('../../backend/routes/ai').__testables;
    const answer = (value: unknown) => {
      const seen = { status: 0, body: {} as { message?: string } };
      const res = { status: (code: number) => ((seen.status = code), res), json: (body: object) => ((seen.body = body), res), setHeader: () => res, getHeader: () => undefined };
      const project = prepareProject({ body: { config: value }, headers: {}, get: () => undefined }, res);
      return { project, ...seen };
    };
    for (const bad of [{ ...config, length: `${'0'.repeat(450_000)}30` }, { ...config, length: nested(400_000) }, { ...config, others: ['a'] }]) expect(answer(bad)).toMatchObject({ project: null, status: 400 });
    // What the app shows today for a farm that is not complete.
    expect(answer(undefined)).toMatchObject({ project: null, status: 400, body: { message: 'Validation failed' } });
    expect(answer({ ...config, length: 5000 })).toMatchObject({ status: 400, body: { message: 'Validation failed' } });
    const { project } = answer({ ...config, ...keys(1000) });
    expect(project.facts).toBeDefined();
    expect('k1' in project.input).toBe(false);
    supabase.restore();
  });
});

describe('several numbers of the land in one list', () => {
  const does = (from: FarmState, ...actions: FarmAction[]) => {
    const result = applyActions(from, actions);
    if (!result.ok) throw new Error(JSON.stringify(result.refusal));
    return result;
  };
  const set = (action: string, to: number): FarmAction => ({ action, to });
  const sides = (length: number, width: number) => [set('landLength', length), set('landWidth', width)];
  const owning = (...actions: FarmAction[]) => does(farm, ...actions).farm;

  it.each<[string, FarmAction[], FarmAction[], object]>([
    ['the reserve stays', [...sides(100, 20), set('landReserved', 1500)], sides(50, 40), { areaSqm: 2000, lengthM: 50, widthM: 40, reservedSqm: 1500 }],
    ['a larger reserve stays', [...sides(500, 10), set('landReserved', 4000)], sides(50, 100), { areaSqm: 5000, lengthM: 50, widthM: 100, reservedSqm: 4000 }],
    ['from a large area', [set('landArea', 2_000_000)], sides(100, 100), { areaSqm: 10_000, lengthM: 100, widthM: 100 }],
    ['from a small area', [set('landArea', 50)], sides(100, 20), { areaSqm: 2000, lengthM: 100, widthM: 20 }],
    ['past the largest on the way', sides(500, 4000), sides(1000, 2000), { areaSqm: 2_000_000, lengthM: 1000, widthM: 2000 }],
    ['the reserve said first', [], [set('landReserved', 100), ...sides(50, 40)], { areaSqm: 2000, lengthM: 50, widthM: 40, reservedSqm: 100 }],
  ])('%s, in either order', (_what, before, actions, expected) => {
    const from = owning(...before);
    for (const order of [actions, [...actions].reverse()]) {
      const result = does(from, ...order);
      expect(result.farm.config.land).toEqual(expected);
      expect(result.reserveCut).toBeUndefined();
      const history = change(startHistory(from), result.farm, 0);
      expect(history.past).toHaveLength(1);
      expect(undo(history).now).toBe(from);
    }
  });

  it('cuts the reserve only when the land really is smaller, and says so', () => {
    const from = owning(...sides(100, 20), set('landReserved', 1500));
    expect(does(from, ...sides(50, 20))).toMatchObject({ farm: { config: { land: { areaSqm: 1000, reservedSqm: 1000 } } }, reserveCut: { from: 1500, to: 1000 } });
    // A reserve asked for now is never quietly made another one.
    expect(applyActions(from, [set('landReserved', 1200), ...sides(50, 20)])).toMatchObject({ ok: false, refusal: { action: { action: 'landReserved' }, reason: 'outside-limits', limits: { min: 0, max: 1000 } } });
  });

  it('still refuses land that cannot be', () => {
    expect(applyActions(farm, sides(2000, 2000))).toMatchObject({ ok: false, refusal: { action: { action: 'landWidth' }, reason: 'outside-limits', limits: { max: 1011.71 } } });
    expect(applyActions(owning(set('landArea', 50)), [set('landLength', 100)])).toMatchObject({ ok: false, refusal: { reason: 'outside-limits', limits: { min: 1, max: 50 } } });
  });
});

describe('the size of a simulation', () => {
  const { config: c, result } = run(config);
  const house = { birdType: c.birdType, flockSize: result.flock.birds, projectCost: result.financedCost, assumptions: result.assumptions };
  const trials = (count: number, years: number, extra: number) => simulatePoultryRisk({ ...house, others: Array(extra).fill(house), trials: count, years }).trials;

  it('is never more than four houses could ask for, and the usual one is unchanged', () => {
    expect(trials(5000, 5, 9)).toBe(5000);
    expect(trials(20_000, 15, 3)).toBe(20_000);
    expect(trials(20_000, 15, 9)).toBe(8000);
  });
});

describe('ids and names that try to be clever', () => {
  it.each([['A\u200BB', 'AB'], ['so\u00ADft', 'soft'], ['x\u2060y', 'xy'], ['a\u{E0041}\u{E007F}b', 'ab'], ['\u200B\u2060', undefined], ['\u200D\u200C', undefined], ['क्\u200Dष र्\u200Cय', 'क्\u200Dष र्\u200Cय']])('%j is %j', (given, expected) => {
    expect(cleanHouseName(given)).toBe(expected);
    expect(rules.cleanHouseName(given)).toBe(expected);
  });

  it('works with ids that are names of an object’s own functions', () => {
    const odd = normalizeFarmConfig({ ...config, id: 'toString', others: [{ ...other, id: 'valueOf', birdType: 'broiler' }] as never }) as FarmConfig;
    expect(houses(odd).map((each) => each.id)).toEqual(['toString', 'valueOf']);
    expect(run(odd).result.farm.kinds.map((each: { id: string }) => each.id)).toEqual(['toString', 'valueOf']);
    expect(manager.kindsOf(odd)[0].houses).toHaveLength(2);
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
        { category: 'fetch', data: { url: 'https://api.example/x?setup=SECRET', status_code: 200 } },
        { category: 'console', message: `opened ${page} now`, data: { arguments: [page, 7] } },
      ],
      exception: { values: [{ type: 'Error', value: `bad ${page}`, stacktrace: { frames: [{ filename: page, lineno: 3 }] } }] },
    };
    const sent = withoutQueries(event as never);
    expect(JSON.stringify(sent)).not.toContain('SECRET');
    expect(sent).toMatchObject({
      transaction: '/farm', request: { url: 'https://kukkut.example/farm', headers: { 'User-Agent': 'x' } },
      breadcrumbs: [{ data: { from: '/farm', to: '/farm/money' } }, { data: { url: 'https://api.example/x', status_code: 200 } }, { message: 'opened https://kukkut.example/farm now' }],
      exception: { values: [{ stacktrace: { frames: [{ lineno: 3 }] } }] },
    });
    expect(withoutQueries({ message: 'Is it down? Yes' } as never)).toEqual({ message: 'Is it down? Yes' });
  });
});
