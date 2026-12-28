import { createRequire } from 'module';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WholeFarmTable } from '@/app/ui/ShedKinds';
import { refusalQuestion } from '@/components/assistant/orderText';
import { I18nProvider } from '@/context/I18nContext';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import type { FarmTotals } from '@/lib/farmTotals';
import { cleanHouseName } from '@/lib/houseRules';
import { ASSUMPTION_LIMITS } from '@/lib/inputLimits';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const schemas = require('../../backend/validators/requestSchemas');
const rules = require('../../backend/validators/houseRules');
const { runPoultryCalculation: run } = require('../../backend/services/poultry/calculator');

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const farm: FarmState = { config, assumptions: defaultPoultryAssumptions('broiler', 'independent', 'Maharashtra'), loanTerms: poultryLoanTerms('broiler') };
const set = (action: string, to: number | null): FarmAction => ({ action, to });
const landOf = (from: FarmState, ...actions: FarmAction[]) => {
  const result = applyActions(from, actions);
  if (!result.ok) throw new Error(JSON.stringify(result.refusal));
  return result.farm.config.land;
};

describe('the final land', () => {
  it.each([
    [[set('landWidth', 10_000), set('landLength', 10_000), set('landWidth', null)]],
    [[set('landLength', 5000), set('landWidth', 5000), set('landLength', null)]],
    [[set('landLength', 2000), set('landWidth', 2000), set('landWidth', null)]],
  ])('is never larger than land can be: %j', (actions) => {
    expect(applyActions(farm, actions)).toMatchObject({ ok: false, refusal: { action: { action: 'landArea' }, reason: 'outside-limits', limits: { min: 1, max: 2_023_430 } } });
  });

  it('offers an order that can be carried out instead', () => {
    const actions = [set('landWidth', 10_000), set('landLength', 10_000), set('landWidth', null)];
    const result = applyActions(farm, actions);
    if (result.ok) throw new Error('not refused');
    const { choices } = refusalQuestion(result.refusal, actions, farm, ((key: string) => key) as never);
    expect(landOf(farm, ...choices[0].actions!)).toEqual({ areaSqm: 2_023_430, lengthM: 10_000 });
  });

  it('checks the side that is left, not the last one said', () => {
    const result = applyActions(farm, [set('landArea', 2_000_000), set('landLength', 1), set('landWidth', 40), set('landWidth', null)]);
    expect(result).toMatchObject({ ok: false, refusal: { action: { action: 'landLength' }, reason: 'outside-limits', limits: { min: 200, max: 10_000 } } });
  });

  it('keeps one side said with an area, whatever the order and whatever was there', () => {
    const sided = applyActions(farm, [set('landLength', 100), set('landWidth', 20)]);
    if (!sided.ok) throw new Error('refused');
    for (const from of [farm, sided.farm]) {
      for (const [side, field] of [['landLength', 'lengthM'], ['landWidth', 'widthM']]) {
        const said = [set(side, 50), set('landArea', 2000)];
        expect(landOf(from, ...said)).toEqual({ areaSqm: 2000, [field]: 50 });
        expect(landOf(from, ...[...said].reverse())).toEqual({ areaSqm: 2000, [field]: 50 });
      }
    }
    // Taken away again: no side was said.
    expect(landOf(farm, set('landLength', 50), set('landLength', null), set('landArea', 2000))).toEqual({ areaSqm: 2000 });
    expect(landOf(farm, set('landLength', 50), set('landArea', 2000), set('landArea', null))).toBeUndefined();
    // With both sides the rule stays: an area said last clears them, one said first gives way.
    expect(landOf(farm, set('landLength', 50), set('landWidth', 40), set('landArea', 3000))).toEqual({ areaSqm: 3000 });
    expect(landOf(farm, set('landArea', 3000), set('landLength', 50), set('landWidth', 40))).toEqual({ areaSqm: 2000, lengthM: 50, widthM: 40 });
  });
});

describe('the table of the whole farm', () => {
  const kind = (birdType: string, id?: string) => ({ ...(id ? { id } : {}), birdType, birds: 10, projectCost: 1, annualProfit: 1 });
  const rows = (kinds: object[]) => {
    const totals = { birds: 20, projectCost: 2, returns: { annualProfit: 2 }, kinds } as unknown as FarmTotals;
    const { unmount } = render(<I18nProvider><WholeFarmTable totals={totals} /></I18nProvider>);
    const names = within(screen.getByTestId('whole-farm')).getAllByRole('rowheader').map((each) => each.textContent);
    unmount();
    return names.slice(0, -1);
  };

  it('follows the ids, and the given order when an older answer has none', () => {
    const [layers, broilers] = [rows([kind('layer-cage', 'h1')]), rows([kind('broiler', 'h1')])].map(([name]) => name);
    expect(rows([kind('layer-cage', 'h10'), kind('broiler', 'h2')])).toEqual([broilers, layers]);
    expect(rows([kind('layer-cage'), kind('broiler')])).toEqual([layers, broilers]);
    expect(rows([kind('layer-cage'), kind('broiler', 'h1')])).toEqual([layers, broilers]);
  });
});

describe('prices of another house from a link or an old save', () => {
  const { state: _s, district: _d, beneficiaryCategory: _b, ...shed } = config;
  const withPrices = (prices: Record<string, unknown>) => ({ ...config, others: [{ ...shed, id: 'h2', prices: prices as Record<string, number> }] });

  it('keeps only those the server accepts, so the farm can always be worked out', () => {
    const prices = { feedInrPerKg: 41, chickInr: -1, mortalityPct: 101, labourInrPerMonth: 1e9, nonsense: 5, constructor: 3, insurancePctOfChickCost: 100, saleInrPerKg: 100_000_000 };
    const read = normalizeFarmConfig(withPrices(prices));
    expect(read.others![0].prices).toEqual({ feedInrPerKg: 41, insurancePctOfChickCost: 100, saleInrPerKg: 100_000_000 });
    const sent = schemas.poultryCalculateRequest.safeParse({ config: read });
    expect(sent.success).toBe(true);
    expect(run(sent.data.config).errors).toBeUndefined();
  });

  it('knows the same prices and ranges as the server', () => {
    expect(Object.keys(ASSUMPTION_LIMITS).sort()).toEqual([...schemas.POULTRY_ASSUMPTION_FIELDS].sort());
    for (const field of schemas.POULTRY_ASSUMPTION_FIELDS as string[]) {
      for (const value of [-0.01, 0, 100, 100.01, 100_000_000, 100_000_001]) {
        const isKept = field in normalizeFarmConfig(withPrices({ [field]: value })).others![0].prices;
        expect(isKept, `${field} ${value}`).toBe(field !== 'subsidyInr' && schemas.poultryAssumptions.safeParse({ [field]: value }).success);
      }
    }
  });

  it('leaves out a price that cannot be, and says why the farm’s own is refused', () => {
    const read = (prices: Record<string, unknown>) => schemas.poultryCalculateRequest.parse({ config: withPrices(prices) }).config.others[0].prices;
    expect(read({ mortalityPct: 101, feedInrPerKg: -1, chickInr: '41', fcr: 1.7 })).toEqual({ fcr: 1.7 });
    const why = (assumptions: Record<string, unknown>) => schemas.firstIssue(schemas.poultryAssumptions.safeParse(assumptions).error);
    expect(why({ mortalityPct: 101 })).toBe('mortalityPct must be between 0 and 100');
    expect(why({ feedInrPerKg: '41' })).toMatch(/must be a number$/i);
  });
});

describe('names nobody can see', () => {
  it.each([['\u2800'], ['\u3164'], ['\u115F\u1160'], ['\uFE0F'], ['\u200D \u2800'], ['\u180E\u034F'], ['\uFFA0']])('%j is no name', (given) => {
    expect(cleanHouseName(given)).toBeUndefined();
    expect(rules.cleanHouseName(given)).toBeUndefined();
  });
  it('keeps the joiners of a real one', () => {
    for (const clean of [cleanHouseName, rules.cleanHouseName]) expect(clean('क्\u200Dष र्\u200Cय')).toBe('क्\u200Dष र्\u200Cय');
  });
});
