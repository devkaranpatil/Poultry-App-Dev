/** @vitest-environment node */
// Task 10: what every report and link says about leased and bought land, the uses beside the sheds and their money.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Workbook } from 'exceljs';
import { translate } from '@/context/I18nContext';
import { decodeShareParam, encodeShareParam } from '@/lib/configPersistence';
import { buildExcelWorkbook } from '@/lib/export/excelReport';
import { buildPdfReport } from '@/lib/export/pdfReport';
import { renderBankSummaryHtml, renderReportHtml } from '@/lib/export/printReport';
import { buildReportData, type ReportData } from '@/lib/export/reportData';
import { farmTotals, landBreakEven } from '@/lib/farmTotals';
import { landLoan } from '@/lib/landCost';
import { buildShareMessage } from '@/lib/shareText';
import { loadLocale, type Locale } from '@/i18n/messages';
import { normalizeFarmConfig, type FarmConfig, type ShedGroup } from '@/types/farm';
import type { FarmLand } from '@/types/land';
import { evaluator } from './helpers/evaluateWorkbook';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const { state: _s, district: _d, beneficiaryCategory: _c, ...SHED } = SAMPLE_CONFIG;
const group = (patch: Partial<ShedGroup>): ShedGroup => ({ ...SHED, id: 'h2', prices: {}, ...patch });
const farmOf = (patch: Partial<FarmConfig> = {}) => normalizeFarmConfig({ ...SAMPLE_CONFIG, ...patch });

const LOAN = { loanSharePct: 75, interestPct: 9, tenureYears: 8, moratoriumMonths: 12, frequency: 'half-yearly' as const };
const BUY = { kind: 'buy' as const, areaSqm: 1500, priceInr: 800_000, loan: LOAN };
const FULL: FarmLand = {
  areaSqm: 8000,
  reservedSqm: 3000,
  parts: [{ kind: 'lease', areaSqm: 2000, rentInrPerYear: 40_000, leaseYears: 4 }, BUY],
  uses: [
    { kind: 'crop', areaSqm: 2000, crop: 'maize', irrigation: 'drip', profitInrPerYear: 25_000 },
    { kind: 'pond', areaSqm: 100 },
    { kind: 'road', areaSqm: 200 },
  ],
  manureToCropsPct: 40,
  waterLitresPerHour: 5000,
};
/** At this sale price the year still pays after the rent. */
const PRICES = { saleInrPerKg: 150 };
const ONE = farmOf({ land: FULL });
const SEVERAL = farmOf({ name: 'Road shed', land: FULL, others: [group({ name: 'Well shed', length: 25 })] });
const PLAIN = farmOf({ land: { areaSqm: 8000 } });

const at = new Date('2026-12-28T10:00:00Z');
const translator = (locale: Locale) => (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars);
const dataOf = (config: FarmConfig, locale: Locale = 'en', prices = PRICES): ReportData =>
  buildReportData({ config, result: sampleResult(config, prices), translate: translator(locale), generatedAt: at });
const printed = (config: FarmConfig, locale: Locale = 'en', prices = PRICES) => renderReportHtml(dataOf(config, locale, prices), { t: translator(locale), locale });
const banked = (config: FarmConfig, locale: Locale = 'en', prices = PRICES) => renderBankSummaryHtml(dataOf(config, locale, prices), { t: translator(locale), locale });
const pdfAll = async (config: FarmConfig, prices = PRICES) =>
  [...(await buildPdfReport(dataOf(config, 'en', prices))).output().matchAll(/\((.*)\) Tj/g)].map((match) => match[1].replace(/\\([()\\])/g, '$1')).join(' ');
const book = (config: FarmConfig, prices = PRICES) => buildExcelWorkbook(dataOf(config, 'en', prices));

type Formula = { formula: string; result: number | string };
const isFormula = (value: unknown): value is Formula => typeof value === 'object' && value !== null && 'formula' in value;
const cellsOf = (workbook: Workbook) => {
  const cells: Array<{ sheet: string; address: string; value: unknown }> = [];
  workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => cells.push({ sheet: sheet.name, address: cell.address, value: cell.value }))));
  return cells;
};
const textOf = (workbook: Workbook) => cellsOf(workbook).map((cell) => (typeof cell.value === 'object' ? '' : String(cell.value))).join('\n');
/** The value beside a label in column A of a sheet. */
const beside = (workbook: Workbook, sheet: string, label: string) => {
  let found: unknown;
  workbook.getWorksheet(sheet)!.eachRow((row) => {
    if (row.getCell(1).value === label) found = row.getCell(2).value;
  });
  return found as Formula;
};
const inr = (value: number) => Math.round(value).toLocaleString('en-IN');

beforeAll(async () => {
  await Promise.all([loadLocale('hi'), loadLocale('mr')]);
});

const EVERY_FORM: Array<[string, (config: FarmConfig) => Promise<string> | string]> = [
  ['print', (config) => printed(config)],
  ['bank page', (config) => banked(config)],
  ['PDF', (config) => pdfAll(config)],
  ['Excel', async (config) => textOf(await book(config))],
];

describe.each(EVERY_FORM)('the %s', { timeout: 30_000 }, (_form, render) => {
  it.each([
    ['one house', ONE],
    ['several houses', SEVERAL],
  ])('tells the land of %s: pieces, land loan, warnings with sources, uses and water', async (_label, config) => {
    const text = await render(config);
    for (const words of ['Leased ground', 'Bought ground', 'Your own ground', 'Land loan', 'Maize', 'Pond', 'Road', 'Not decided yet']) expect(text).toContain(words);
    expect(text).toContain('Maharashtra Agricultural Land Leasing Act');
    expect(text).toContain('(verify)');
    expect(text).toContain('Scheduled Tribe');
    expect(text).toContain('Scheduled Areas');
    expect(text).toContain('lease is for 4 years');
    // The bank page leaves out watering and farming advice.
    if (_form !== 'bank page') for (const words of ['drip lines', 'Rain is not taken off', 'wild birds', 'eaten raw']) expect(text).toContain(words);
    expect(text).toContain('separate from the loan for the sheds');
    expect(text).not.toMatch(/land\.(report|uses|crop)\.|\{\w+\}|undefined|NaN|\[object/);
  });

  it('says nothing of all this on a farm without the new fields', async () => {
    const text = await render(PLAIN);
    for (const words of ['Leased ground', 'Land loan', 'Rent for land', 'Profit from crops', 'Manure kept', 'Rain is not taken off']) expect(text).not.toContain(words);
  });
});

describe('one profit a year', () => {
  it.each([
    ['one house', ONE],
    ['several houses', SEVERAL],
  ])('print and bank page of %s show the farm’s, with lines that add up', (_label, config) => {
    const { returns, land } = farmTotals(sampleResult(config, PRICES));
    const sales = returns.annualRevenue - land!.cropProfitInrPerYear + land!.manureKeptInrPerYear;
    const running = returns.annualOperatingCost - land!.rentInrPerYear;
    expect(sales + land!.cropProfitInrPerYear - land!.manureKeptInrPerYear - running - land!.rentInrPerYear).toBeCloseTo(returns.annualProfit, 6);
    for (const page of [printed(config), banked(config)]) {
      for (const figure of [sales, running, land!.rentInrPerYear, land!.cropProfitInrPerYear, land!.manureKeptInrPerYear, returns.annualProfit]) expect(page).toContain(inr(figure));
      expect(page).toContain('Rent for land');
      expect(page).toContain('Payback with the bought land');
    }
  });

  it('PDF returns are the farm’s', async () => {
    const { returns, land } = farmTotals(sampleResult(ONE, PRICES));
    const text = await pdfAll(ONE);
    expect(text).toContain(`Rs ${inr(returns.annualProfit)}`);
    expect(text).toContain(`Rs ${inr(land!.rentInrPerYear)}`);
  });

  it('tells the land loan’s instalment and both loans in a year', () => {
    const data = dataOf(ONE);
    const plan = landLoan(BUY)!;
    const both = data.loan.installment * 12 + plan.installment * 2;
    const page = printed(ONE);
    expect(page).toContain(inr(plan.installment));
    expect(page).toContain(inr(both));
  });

  it('does not call the half-yearly land instalment a monthly one', () => {
    for (const page of [printed(ONE), banked(ONE)]) expect(page).toContain(`<td>Instalment</td><td>${'₹'}${inr(landLoan(BUY)!.installment)} every 6 months</td>`);
  });

  it('says on a losing farm that more land will not mend it, and no payback', () => {
    const page = printed(ONE, 'en', { saleInrPerKg: 50 });
    expect(page).toContain('More land will not mend that');
    expect(page).toContain('Does not pay back');
  });

  it('says plainly what is not given', () => {
    const page = printed(farmOf({ land: { areaSqm: 8000, reservedSqm: 500, parts: [{ kind: 'lease', areaSqm: 1000 }, { kind: 'buy', areaSqm: 500 }], uses: [{ kind: 'crop', areaSqm: 500, crop: 'maize' }] } }));
    expect(page).toContain('rent not given');
    expect(page).toContain('price not given');
    expect(page).toContain('profit not given, not counted');
  });
});

const RETURNS = 'Production & returns';
describe('the break-even price with land', { timeout: 30_000 }, () => {
  const num = (value: number) => value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const addressOf = (workbook: Workbook, label: string) => cellsOf(workbook).find((cell) => cell.sheet === RETURNS && cell.value === label)!.address.replace('A', 'B');

  it('is Pay’s for one house, in print, on the bank page, in the PDF and in Excel, with no note that leaves land out', async () => {
    const result = sampleResult(ONE, PRICES);
    const price = landBreakEven(result)!;
    expect(price).not.toBeCloseTo(result.returns.breakEvenPrice!, 1);
    expect(dataOf(ONE).breakEven).toEqual({ price, landCounted: true });
    const pdf = await pdfAll(ONE);
    // The printed report has no break-even price; the bank page and the PDF do.
    for (const page of [banked(ONE), pdf]) {
      expect(page).toContain(num(price));
      expect(page).not.toContain('not in this price');
    }
    const workbook = await book(ONE);
    const cell = beside(workbook, RETURNS, 'Break-even live-bird price (₹/kg), with the land');
    expect(cell.result).toBeCloseTo(price, 6);
    expect(cell.formula).toContain('Land!');
    expect(Number(evaluator(workbook).value(RETURNS, addressOf(workbook, 'Break-even live-bird price (₹/kg), with the land')))).toBeCloseTo(price, 6);
  });

  it('follows a rent changed in the workbook', async () => {
    const workbook = await book(ONE);
    workbook.getWorksheet('Land')!.eachRow((row) => row.eachCell((cell) => void (cell.value === 40_000 && (cell.value = 90_000))));
    const dearer = farmOf({ land: { ...FULL, parts: [{ ...FULL.parts![0], rentInrPerYear: 90_000 } as never, BUY] } });
    const cell = beside(workbook, RETURNS, 'Break-even live-bird price (₹/kg), with the land');
    expect(Number(evaluator(workbook).value(RETURNS, addressOf(workbook, 'Break-even live-bird price (₹/kg), with the land')))).toBeCloseTo(landBreakEven(sampleResult(dearer, PRICES))!, 6);
  });

  it('is the egg’s price for a layer house, the same in Excel after recalculation', async () => {
    const layers = farmOf({ birdType: 'layer-cage', feedingSystem: 'trough', length: 40, width: 8, land: FULL });
    const price = landBreakEven(sampleResult(layers, PRICES))!;
    const workbook = await book(layers);
    const label = 'Break-even egg price (₹), with the land';
    expect(beside(workbook, RETURNS, label).result).toBeCloseTo(price, 6);
    expect(Number(evaluator(workbook).value(RETURNS, addressOf(workbook, label)))).toBeCloseTo(price, 6);
  });

  it('stays the open house’s for several houses, and says what it leaves out', async () => {
    const own = sampleResult(SEVERAL, PRICES).returns.breakEvenPrice!;
    expect(dataOf(SEVERAL).breakEven).toEqual({ price: own, landCounted: false });
    expect(banked(SEVERAL)).toContain('rent for land is not in this price');
    const cell = beside(await book(SEVERAL), RETURNS, 'Break-even live-bird price (₹/kg)');
    expect(cell.formula).not.toContain('Land!');
  });
});

describe('Excel with land money', { timeout: 30_000 }, () => {
  it.each([
    ['one house', ONE, PRICES],
    ['several houses', SEVERAL, PRICES],
    ['a losing farm', ONE, { saleInrPerKg: 50 }],
  ])('for %s: every formula works out to its stored value', async (_label, config, prices) => {
    const workbook = await book(config, prices);
    const { value } = evaluator(workbook);
    for (const cell of cellsOf(workbook)) {
      if (!isFormula(cell.value)) continue;
      const got = value(cell.sheet, cell.address);
      // ExcelJS leaves a stored 0 out of the cell.
      if (cell.value.result === undefined) {
        expect(Number(got), `${cell.sheet}!${cell.address} ${cell.value.formula}`).toBeCloseTo(0, 4);
        continue;
      }
      if (typeof cell.value.result === 'number') expect(Number(got), `${cell.sheet}!${cell.address} ${cell.value.formula}`).toBeCloseTo(cell.value.result, 4);
      else expect(got, `${cell.sheet}!${cell.address} ${cell.value.formula}`).toBe(cell.value.result);
    }
    const { returns, land } = farmTotals(sampleResult(config, prices));
    expect(beside(workbook, 'Summary', 'Profit a year').result).toBeCloseTo(returns.annualProfit, 6);
    expect(beside(workbook, 'Summary', 'Payback with the bought land').result).toEqual(land!.paybackYearsWithLand === null ? 'No payback' : expect.closeTo(land!.paybackYearsWithLand, 6));
  });

  it.each([
    ['one house', ONE],
    ['several houses', SEVERAL],
  ])('for %s: a rent changed in the workbook changes the profit everywhere', async (_label, config) => {
    const workbook = await book(config);
    const land = workbook.getWorksheet('Land')!;
    let changed = 0;
    land.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value === 40_000) {
          cell.value = 50_000;
          changed += 1;
        }
      });
    });
    expect(changed).toBe(1);
    const { value } = evaluator(workbook);
    const summary = workbook.getWorksheet('Summary')!;
    const expected = farmTotals(sampleResult(config, PRICES)).returns.annualProfit - 10_000;
    expect(Number(value('Summary', 'B9'))).toBeCloseTo(expected, 4);
    expect(summary.getCell('A9').value).toBe('Profit a year');
    let total = 0;
    workbook.getWorksheet('Land and houses')!.eachRow((row) => {
      if (row.getCell(2).value === 'The whole farm') total = Number(value('Land and houses', `H${row.number}`));
    });
    expect(total).toBeCloseTo(expected, 4);
    if (config.others) {
      const whole = workbook.getWorksheet('Whole farm')!;
      whole.eachRow((row) => {
        if (row.getCell(1).value === 'The whole farm') total = Number(value('Whole farm', `H${row.number}`));
      });
      expect(total).toBeCloseTo(expected, 4);
    }
  });

  it('writes no formula from the farm’s land', async () => {
    const workbook = await book(ONE);
    // The only words in a formula are the report's own sentences, in quotes.
    for (const cell of cellsOf(workbook)) if (isFormula(cell.value)) expect(cell.value.formula.replace(/"[^"]*"/g, '')).not.toMatch(/maize|lease|pond/i);
  });
});

describe('in Hindi and Marathi', () => {
  it.each(['hi', 'mr'] as Locale[])('print and bank page have the land in %s, with no key or gap left', (locale) => {
    for (const page of [printed(SEVERAL, locale), banked(SEVERAL, locale)]) {
      expect(page).toContain(translate(locale, 'land.report.title'));
      expect(page).not.toMatch(/land\.(report|uses|crop)\.|\{\w+\}|undefined|NaN/);
      expect(translate(locale, 'land.report.title')).toMatch(/[ऀ-ॿ]/);
    }
  });
});

describe('a shared farm', () => {
  const t = translator('en');
  const open = (value: unknown) => decodeShareParam(Buffer.from(JSON.stringify(value)).toString('base64url'));

  it('opens the same with all the new fields', () => {
    expect(decodeShareParam(encodeShareParam(ONE))).toEqual(ONE);
    expect(decodeShareParam(encodeShareParam(SEVERAL))).toEqual(SEVERAL);
  });

  it('opens an old link unchanged', () => {
    const old = { ...SAMPLE_CONFIG, land: { areaSqm: 8000, reservedSqm: 500 } };
    expect(open(old)!.land).toEqual({ areaSqm: 8000, reservedSqm: 500 });
    expect(open(SAMPLE_CONFIG)!.land).toBeUndefined();
  });

  it('cleans a hostile one, and nothing of it reaches a report', () => {
    const bad = '=HYPERLINK("x")<img src=x onerror=alert(1)>';
    const config = open({
      ...SAMPLE_CONFIG,
      land: {
        areaSqm: 8000,
        reservedSqm: 1000,
        parts: [{ kind: 'lease', areaSqm: 1000, rentInrPerYear: bad, leaseYears: bad, note: bad }, { kind: bad, areaSqm: 5 }, ...Array(50).fill({ kind: 'buy', areaSqm: 1, loan: { frequency: bad } })],
        uses: [{ kind: 'crop', areaSqm: 100, crop: bad, irrigation: bad, profitInrPerYear: -5 }, { kind: bad, areaSqm: 5 }],
        manureToCropsPct: bad,
        waterLitresPerHour: -1,
      },
    })!;
    expect(JSON.stringify(config)).not.toContain('HYPERLINK');
    expect(config.land!.parts!.length).toBeLessThanOrEqual(3);
    expect(printed(config)).not.toMatch(/HYPERLINK|<img/);
  });

  it('tells the payback with the bought land in the message, and nothing new without one', () => {
    const message = (config: FarmConfig) => buildShareMessage({ t, config, result: sampleResult(config, PRICES), url: 'u' });
    const years = farmTotals(sampleResult(ONE, PRICES)).land!.paybackYearsWithLand!;
    expect(message(ONE)).toContain(`Payback with the bought land: ${years.toLocaleString('en-IN', { maximumFractionDigits: 1 })}`);
    expect(message(PLAIN)).not.toContain('bought land');
  });
});
