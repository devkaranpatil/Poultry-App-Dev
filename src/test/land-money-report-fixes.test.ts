/** @vitest-environment node */
// What review found in the land money of the reports and the share link, each held here.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Workbook } from 'exceljs';
import { translate } from '@/context/I18nContext';
import { decodeShareParam, encodeShareParam } from '@/lib/configPersistence';
import { buildExcelWorkbook } from '@/lib/export/excelReport';
import { buildPdfReport } from '@/lib/export/pdfReport';
import { renderBankSummaryHtml, renderReportHtml } from '@/lib/export/printReport';
import { buildReportData } from '@/lib/export/reportData';
import { farmTotals, landBreakEven } from '@/lib/farmTotals';
import { landLoan } from '@/lib/landCost';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { buildShareMessage } from '@/lib/shareText';
import { loadLocale, type Locale } from '@/i18n/messages';
import { normalizeFarmConfig, type FarmConfig, type ShedGroup } from '@/types/farm';
import type { FarmLand, LandPart } from '@/types/land';
import { evaluator } from './helpers/evaluateWorkbook';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const { state: _s, district: _d, beneficiaryCategory: _c, ...SHED } = SAMPLE_CONFIG;
const group = (patch: Partial<ShedGroup>): ShedGroup => ({ ...SHED, id: 'h2', prices: {}, ...patch });
const farmOf = (patch: Partial<FarmConfig> = {}) => normalizeFarmConfig({ ...SAMPLE_CONFIG, ...patch });

const LOAN = { loanSharePct: 75, interestPct: 9, tenureYears: 8, moratoriumMonths: 0, frequency: 'half-yearly' as const };
const LEASE: LandPart = { kind: 'lease', areaSqm: 1000, rentInrPerYear: 40_000, leaseYears: 4 };
const NO_RENT: LandPart = { kind: 'lease', areaSqm: 1000, leaseYears: 10 };
const BUY: LandPart = { kind: 'buy', areaSqm: 1000, priceInr: 800_000, loan: LOAN };
const NO_PRICE: LandPart = { kind: 'buy', areaSqm: 1000, loan: LOAN };
const landOf = (patch: Partial<FarmLand>): FarmLand => ({ areaSqm: 8000, ...patch });
const two = (land: FarmLand, name?: string) => farmOf({ name, land, others: [group({ name: name ? 'कोंबडीघर दोन' : undefined, length: 25 })] });
/** A rent and a price missing beside others that are given. */
const MISSING = landOf({ parts: [LEASE, NO_RENT, NO_PRICE] });
/** Only the missing ones, so the land has no money at all. */
const NONE_GIVEN = landOf({ parts: [NO_RENT, NO_PRICE] });

const PRICES = { saleInrPerKg: 150 };
const LOSS = { saleInrPerKg: 50 };
const at = new Date('2026-12-28T10:00:00Z');
const translator = (locale: Locale) => (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars);
const t = translator('en');
const dataOf = (config: FarmConfig, prices: object = PRICES, locale: Locale = 'en') =>
  buildReportData({ config, result: sampleResult(config, prices), translate: translator(locale), generatedAt: at });
const printed = (config: FarmConfig, prices: object = PRICES, locale: Locale = 'en') => renderReportHtml(dataOf(config, prices, locale), { t: translator(locale), locale });
const banked = (config: FarmConfig, prices: object = PRICES, locale: Locale = 'en') => renderBankSummaryHtml(dataOf(config, prices, locale), { t: translator(locale), locale });
const pdfTexts = async (config: FarmConfig, prices: object = PRICES) =>
  [...(await buildPdfReport(dataOf(config, prices))).output().matchAll(/\((.*)\) Tj/g)].map((match) => match[1].replace(/\\([()\\])/g, '$1'));
const pdfAll = async (config: FarmConfig, prices: object = PRICES) => (await pdfTexts(config, prices)).join(' ');
const book = (config: FarmConfig, prices: object = PRICES) => buildExcelWorkbook(dataOf(config, prices));
const share = (config: FarmConfig, prices: object = PRICES) => buildShareMessage({ t, config, result: sampleResult(config, prices), url: 'u' });
const inr = (value: number) => Math.round(value).toLocaleString('en-IN');

const cells = (workbook: Workbook) => {
  const all: Array<{ sheet: string; address: string; value: unknown; label: unknown }> = [];
  workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => all.push({ sheet: sheet.name, address: cell.address, value: cell.value, label: row.getCell(1).value }))));
  return all;
};
/** The cell beside a label in column A. */
const at2 = (workbook: Workbook, sheet: string, label: string | RegExp) => {
  let found: string | undefined;
  workbook.getWorksheet(sheet)!.eachRow((row) => {
    const said = String(row.getCell(1).value);
    if (!found && (typeof label === 'string' ? said === label : label.test(said))) found = `B${row.number}`;
  });
  if (!found) throw new Error(`No "${label}" on ${sheet}`);
  return found;
};
const set = (workbook: Workbook, sheet: string, label: string | RegExp, value: number) => {
  workbook.getWorksheet(sheet)!.getCell(at2(workbook, sheet, label)).value = value;
};
const profitOf = (workbook: Workbook) => Number(evaluator(workbook).value('Summary', 'B9'));
/** Everything the sheets would show once worked out. */
const shown = (workbook: Workbook) => {
  const { value } = evaluator(workbook);
  return cells(workbook).map((cell) => String(value(cell.sheet, cell.address) ?? '')).join('\n');
};

const RENT_1 = 'The rent of 1 lease is not given, so it is not counted';
const PRICE_1 = 'The price of 1 bought piece is not given, so it is not counted';
const NOT_GIVEN = 'price of 1 piece not given';

beforeAll(async () => {
  await Promise.all([loadLocale('hi'), loadLocale('mr')]);
});

describe('a rent or price that is not given (decision 11)', { timeout: 60_000 }, () => {
  const FORMS: Array<[string, (config: FarmConfig) => Promise<string> | string]> = [
    ['print', (config) => printed(config)],
    ['bank page', (config) => banked(config)],
    ['PDF', (config) => pdfAll(config)],
    ['Excel', async (config) => shown(await book(config))],
    ['share message', (config) => share(config)],
  ];
  it.each(FORMS)('is said in the %s, beside other money and with none', async (_form, render) => {
    for (const config of [farmOf({ land: MISSING }), farmOf({ land: NONE_GIVEN }), two(MISSING), two(NONE_GIVEN)]) {
      const text = (await render(config)).replace(/\s+/g, ' ');
      expect(text).toContain(RENT_1);
      expect(text).toContain(PRICE_1);
    }
  });

  it('stands beside the tiles, the year, the loan’s cover and the cash, not once', async () => {
    const count = (text: string) => text.split(RENT_1).length - 1;
    for (const config of [farmOf({ land: MISSING }), farmOf({ land: NONE_GIVEN })]) {
      expect(count(printed(config))).toBeGreaterThanOrEqual(3);
      expect(count(banked(config))).toBeGreaterThanOrEqual(3);
      expect(count(await pdfAll(config))).toBeGreaterThanOrEqual(3);
    }
  });

  it('gives no number for the payback with the bought land', async () => {
    for (const config of [farmOf({ land: MISSING }), farmOf({ land: NONE_GIVEN }), farmOf({ land: landOf({ parts: [BUY, NO_PRICE] }) })]) {
      for (const text of [printed(config), banked(config), await pdfAll(config), share(config), shown(await book(config))]) {
        expect(text).toContain('Payback with the bought land');
        expect(text).toMatch(new RegExp(`${NOT_GIVEN}`, 'i'));
        expect(text).not.toMatch(/Payback with the bought land(<\/td><td class="n">|: )[\d.]+ /);
      }
    }
  });

  it('says more land will not mend a loss, also with the rent missing, and in Excel', async () => {
    const config = farmOf({ land: landOf({ parts: [NO_RENT] }) });
    for (const text of [printed(config, LOSS), banked(config, LOSS), await pdfAll(config, LOSS), shown(await book(config, LOSS))]) {
      expect(text).toContain('More land will not mend that');
    }
    expect(shown(await book(config, PRICES))).not.toContain('More land will not mend that');
  });

  it('leaves an empty yellow cell for it, which the formulas follow', async () => {
    for (const config of [farmOf({ land: NONE_GIVEN }), two(NONE_GIVEN)]) {
      const workbook = await book(config);
      const before = profitOf(workbook);
      for (const label of [/^Rent a year/, /^Price, bought ground/]) {
        const cell = workbook.getWorksheet('Land')!.getCell(at2(workbook, 'Land', label));
        expect(cell.value ?? null).toBeNull();
        expect(cell.fill).toMatchObject({ type: 'pattern' });
      }
      set(workbook, 'Land', /^Rent a year/, 30_000);
      set(workbook, 'Land', /^Price, bought ground/, 500_000);
      expect(profitOf(workbook)).toBeCloseTo(before - 30_000, 4);
      const after = shown(workbook);
      expect(after).not.toContain(RENT_1);
      expect(after).not.toContain(PRICE_1);
      const { value } = evaluator(workbook);
      const paid = Number(value('Summary', at2(workbook, 'Summary', 'Payback with the bought land')));
      expect(paid).toBeGreaterThan(Number(value('Summary', 'B10')));
    }
  });
});

describe('the land loan', { timeout: 30_000 }, () => {
  it('says that it cannot be worked out without the price', async () => {
    const config = farmOf({ land: landOf({ parts: [NO_PRICE] }) });
    for (const text of [printed(config), banked(config), await pdfAll(config)]) {
      expect(text).toContain('the loan cannot be worked out without the price');
      expect(text).not.toContain('no land loan chosen');
    }
  });

  it('has one yellow cell for a price, and the loan takes it from there', async () => {
    const workbook = await book(farmOf({ land: landOf({ parts: [LEASE, BUY] }) }));
    const prices = cells(workbook).filter((cell) => cell.sheet === 'Land' && cell.value === 800_000);
    expect(prices).toHaveLength(1);
    expect(prices[0].label).toBe('Price, bought ground 2');
    set(workbook, 'Land', 'Price, bought ground 2', 1_000_000);
    const { value } = evaluator(workbook);
    expect(Number(value('Land', at2(workbook, 'Land', /^Loan amount/)))).toBeCloseTo(750_000, 4);
  });

  it('says nothing of a first 0 months', async () => {
    const config = farmOf({ land: landOf({ parts: [BUY] }) });
    for (const text of [printed(config), banked(config), await pdfAll(config)]) expect(text).not.toContain('first 0 months');
  });
});

describe('Excel: the manure’s value', { timeout: 30_000 }, () => {
  const layer = { birdType: 'layer-cage' as const, feedingSystem: 'trough' as const, length: 40, width: 8 };
  const cases: Array<[string, Partial<FarmConfig>, string, string, number]> = [
    ['a meat house', {}, 'Manure a bird (₹)', 'manureInrPerBird', 0],
    ['a layer house', layer, 'Manure price (₹/tonne)', 'manureInrPerTonne', 0],
  ];
  const valueNow = (field: string) => Number((defaultPoultryAssumptions('broiler') as unknown as Record<string, number>)[field]);

  it.each(cases)('of %s follows the share from 0 to 100%% and the manure price', async (label, shed, row, field) => {
    const meat = field === 'manureInrPerBird';
    const price = meat ? valueNow(field) + 5 : 0;
    for (const others of [undefined, [group({ length: 25 })]]) {
      // A pond, so that there is a Land sheet at a share of 0 too.
      const at = (pct: number) => farmOf({ ...shed, others, land: landOf({ reservedSqm: 100, uses: [{ kind: 'pond', areaSqm: 50 }], manureToCropsPct: pct }) });
      const workbook = await book(at(0));
      const share = 'Share of the manure used on your own fields';
      for (const pct of [0, 40, 100]) {
        set(workbook, 'Land', share, pct / 100);
        expect(profitOf(workbook), `${label}, ${pct}%`).toBeCloseTo(farmTotals(sampleResult(at(pct), PRICES)).returns.annualProfit, 4);
      }
      set(workbook, 'Production & returns', row, price);
      expect(profitOf(workbook)).toBeCloseTo(farmTotals(sampleResult(at(100), { ...PRICES, [field]: price })).returns.annualProfit, 4);
      if (others) expect(shown(workbook)).toContain('does not follow this workbook');
    }
  });
});

describe('water', { timeout: 30_000 }, () => {
  const crop = farmOf({ land: landOf({ reservedSqm: 2000, uses: [{ kind: 'crop', areaSqm: 1000, crop: 'maize' }] }) });
  it('shows where its figures come from', async () => {
    for (const text of [printed(crop), await pdfAll(crop), shown(await book(crop))]) {
      expect(text).toContain('Water requirements of agricultural crops');
      expect(text).toMatch(/Source for the birds.{0,30}water: /);
    }
    expect(banked(crop)).not.toContain('litres');
  });

  it('of a crop without a name is not known, never 0 litres', async () => {
    const alone = farmOf({ land: landOf({ reservedSqm: 2000, uses: [{ kind: 'crop', areaSqm: 1000 }] }) });
    const mixed = farmOf({ land: landOf({ reservedSqm: 2000, uses: [{ kind: 'crop', areaSqm: 1000 }, { kind: 'crop', areaSqm: 1000, crop: 'maize' }] }) });
    for (const text of [printed(alone), await pdfAll(alone), shown(await book(alone))]) {
      expect(text).toContain('not known, choose the crop');
      expect(text).toContain('a crop without a name is left out');
      expect(text).not.toMatch(/(>| )0 litres/);
    }
    expect(printed(mixed)).toContain('5,000 litres · a crop without a name is left out');
  });
});

describe('a scheme’s lease warning', () => {
  it('shows the scheme’s own source, and verify where the scheme is not verified', () => {
    const config = farmOf({ land: landOf({ parts: [LEASE] }) });
    const scheme = sampleResult(config, PRICES).schemes.schemes.find((each) => each.id === 'mh-mgpuy-poultry')!;
    const line = printed(config).split('<li>').find((each) => each.includes('asks for 5 years'))!;
    expect(line).toContain(scheme.source.document.replace(/&/g, '&amp;').replace(/"/g, '&quot;'));
    expect(line.includes('(verify)')).toBe(!scheme.verified);
  });
});

describe('the year in the PDF', { timeout: 30_000 }, () => {
  it.each([
    ['one house', farmOf({ land: landOf({ parts: [LEASE, BUY] }) })],
    ['several houses', two(landOf({ parts: [LEASE, BUY] }))],
  ])('of %s: the returns table and the cash are the farm’s', async (_label, config) => {
    const { returns, land } = farmTotals(sampleResult(config, PRICES));
    const texts = await pdfTexts(config);
    const from = texts.indexOf('Returns');
    const table = texts.slice(from, texts.indexOf('Bank loan and repayment', from)).join('|');
    expect(table).toContain(`Sheds' sales a year|Rs ${inr(returns.annualRevenue)}`);
    expect(table).toContain(`Rent for land|Rs ${inr(land!.rentInrPerYear)}`);
    expect(table).toContain(`Profit a year|Rs ${inr(returns.annualProfit)}`);
    const cash = (year: number) => -returns.netInvestment + returns.annualProfit * year;
    expect(table).toContain(`Cumulative cash|-Rs ${inr(-cash(0))}`);
    expect(table).toContain(`${cash(5) < 0 ? '-' : ''}Rs ${inr(Math.abs(cash(5)))}`);
    expect(table).not.toContain('Rs -');
  });

  it('names a house in Devanagari by its number beside the break-even price', async () => {
    const text = await pdfAll(two(landOf({ parts: [LEASE] }), 'रस्त्याचे घर'));
    expect(text).toContain('Break-even price, House 1');
  });
});

describe('the break-even note', () => {
  it('names rent only when there is rent', () => {
    const crops = farmOf({ land: landOf({ reservedSqm: 1000, uses: [{ kind: 'crop', areaSqm: 1000, crop: 'maize', profitInrPerYear: 9000 }] }) });
    // One house has the land in its price, so the note is for several houses only.
    expect(banked(crops)).not.toContain('is not in this price');
    const several = (land: FarmLand) => banked(two(land));
    const cropsOfTwo = several(crops.land!);
    expect(cropsOfTwo).not.toContain('rent for land is not in this price');
    expect(cropsOfTwo).toContain('money from crops and kept manure is not in this price');
    expect(several(landOf({ parts: [BUY] }))).not.toContain('is not in this price');
    expect(several(landOf({ parts: [LEASE] }))).toContain('rent for land is not in this price');
  });
});

describe('the bank page', () => {
  it('leaves farming advice out and keeps the ground, the money and the lease warnings', () => {
    const page = banked(farmOf({ land: landOf({ reservedSqm: 2000, manureToCropsPct: 40, parts: [LEASE, BUY], uses: [{ kind: 'pond', areaSqm: 100 }, { kind: 'crop', areaSqm: 500, crop: 'maize', irrigation: 'drip' }] }) }));
    for (const words of ['wild birds', 'eaten raw', 'Rain is not', 'drip or sprinklers', 'only an example']) expect(page).not.toContain(words);
    for (const words of ['Leased ground', 'Bought ground', 'Land loan', 'Pond', 'Maize', 'Scheduled Tribe']) expect(page).toContain(words);
  });

  it('has no sentence about a drawing anywhere', async () => {
    const config = farmOf({ land: landOf({ parts: [LEASE] }) });
    for (const text of [printed(config), banked(config), await pdfAll(config)]) expect(text).not.toContain('only an example');
  });
});

describe('the share link', () => {
  it('says what it holds, in three languages', () => {
    for (const [locale, words] of [['en', ['land', 'house names', 'rent', 'land price', 'loan', 'profit from your fields', 'prices']], ['hi', ['ज़मीन', 'नाम', 'किराया', 'दाम', 'कर्ज़', 'खेत', 'भाव']], ['mr', ['जमीन', 'नावे', 'भाडे', 'किंमत', 'कर्ज', 'शेता', 'भाव']]] as const) {
      for (const word of words) expect(translate(locale, 'app.shareHint')).toContain(word);
    }
  });

  it('is refused unread when longer than 40,000 characters, and a full farm is far shorter', () => {
    const long = Buffer.from(JSON.stringify({ ...SAMPLE_CONFIG, extra: 'x'.repeat(40_000) })).toString('base64url');
    expect(decodeShareParam(long)).toBeNull();
    const full = farmOf({
      name: 'क'.repeat(40),
      land: landOf({ areaSqm: 100_000, reservedSqm: 6000, parts: [LEASE, BUY, BUY], uses: Array(6).fill({ kind: 'crop', areaSqm: 1000, crop: 'sugarcane', irrigation: 'sprinkler', profitInrPerYear: 100_000 }), manureToCropsPct: 50, waterLitresPerHour: 5000 }),
      others: Array.from({ length: 9 }, (_, i) => group({ id: `h${i + 2}`, name: 'क'.repeat(40), prices: { ...(defaultPoultryAssumptions('broiler') as unknown as Record<string, number>) } })),
    });
    const value = encodeShareParam(full);
    expect(value.length).toBeLessThan(30_000);
    expect(decodeShareParam(value)).not.toBeNull();
  });
});

describe('words', () => {
  it('names the poultry house in Hindi where a lease gives the right to build', () => {
    expect(translate('hi', 'land.report.warn.lease-build-permission')).toContain('मुर्गीघर बनाने की इजाज़त');
  });
});

describe('Excel after an edit', { timeout: 60_000 }, () => {
  const clear = (workbook: Workbook, sheet: string, label: string | RegExp) => {
    workbook.getWorksheet(sheet)!.getCell(at2(workbook, sheet, label)).value = null;
  };
  const sheetText = (workbook: Workbook, sheet: string) => {
    const { value } = evaluator(workbook);
    return cells(workbook).filter((cell) => cell.sheet === sheet).map((cell) => String(value(sheet, cell.address) ?? '')).join('\n');
  };
  const full = landOf({ parts: [LEASE, BUY] });

  it.each([
    ['one house', farmOf({ land: full }), ['Summary', 'Bank loan']],
    ['several houses', two(full), ['Summary', 'Whole farm', 'Land and houses', 'Bank loan']],
  ] as Array<[string, FarmConfig, string[]]>)('says a given rent or price that is emptied, on every sheet with a year: %s', async (_label, config, sheets) => {
    const workbook = await book(config);
    for (const sheet of sheets) expect(sheetText(workbook, sheet)).not.toContain('is not given');
    clear(workbook, 'Land', /^Rent a year/);
    clear(workbook, 'Land', /^Price, bought ground/);
    for (const sheet of sheets) {
      expect(sheetText(workbook, sheet)).toContain(RENT_1);
      expect(sheetText(workbook, sheet)).toContain(PRICE_1);
    }
  });

  it.each([/^Loan share/, /^Interest a year/, /^Years/, /^Instalments a year/])('says an emptied loan cell %s is not given', async (label) => {
    const workbook = await book(farmOf({ land: full }));
    clear(workbook, 'Land', label);
    const value = (row: RegExp) => evaluator(workbook).value('Land', at2(workbook, 'Land', row));
    for (const row of [/^Loan amount/, /^Your own money/, /^Instalment \(|^Instalment$/, /^Instalments in a full year/, /^Both loans/]) expect(value(row)).toBe('not given');
    expect(shown(workbook)).not.toMatch(/NaN|Infinity/);
  });

  it('raises the break-even price when an empty rent is typed, and gives today’s price until then', async () => {
    const config = farmOf({ land: landOf({ parts: [NO_RENT] }) });
    const workbook = await book(config);
    const name = 'Production & returns';
    const price = () => Number(evaluator(workbook).value(name, at2(workbook, name, /^Break-even live-bird price/)));
    expect(price()).toBeCloseTo(sampleResult(config, PRICES).returns.breakEvenPrice!, 6);
    set(workbook, 'Land', /^Rent a year/, 100_000);
    const rented = sampleResult(farmOf({ land: landOf({ parts: [{ ...NO_RENT, rentInrPerYear: 100_000 } as LandPart] }) }), PRICES);
    expect(price()).toBeCloseTo(landBreakEven(rented)!, 6);
  });

  it('warns of a lease shorter than the shed loan only when there is one, in the reports and in Excel', async () => {
    const config = farmOf({ land: landOf({ parts: [LEASE] }) });
    const said = /sheds?’? loan/i;
    const none = buildReportData({ config, result: sampleResult(config, PRICES), translate: t, generatedAt: at, loanTerms: { ...poultryLoanTerms('broiler'), loanSharePct: 0 } });
    const warned = (data: typeof none) => JSON.stringify(data.landMoney!.warnings);
    expect(warned(dataOf(config))).toMatch(said);
    expect(warned(none)).not.toMatch(said);
    const workbook = await buildExcelWorkbook(none);
    const notes = () => cells(workbook).filter((cell) => cell.sheet === 'Land' && typeof cell.value === 'object' && /lease/i.test(JSON.stringify(cell.value))).map((cell) => String(evaluator(workbook).value('Land', cell.address)));
    expect(notes().join('')).toBe('');
    set(workbook, 'Bank loan', /^Loan share/, 0.7);
    expect(notes().join('')).not.toBe('');
  });

  it('gives no sum of both loans while one of two land loans has no price', async () => {
    const config = farmOf({ land: landOf({ parts: [BUY, NO_PRICE] }) });
    const said = t('land.report.bothMissing');
    for (const text of [printed(config), banked(config), await pdfAll(config)]) {
      expect(text).toContain(said);
      expect(text).not.toMatch(/sheds ₹[\d,]+ \+ land/i);
    }
    expect(printed(farmOf({ land: landOf({ parts: [BUY, { ...NO_PRICE, loan: undefined } as LandPart] }) }))).not.toContain(said);
  });

  it.each([{ tenureYears: 7.5 }, { moratoriumMonths: 5 }, { tenureYears: 1, moratoriumMonths: 12 }])('never works out a land loan from terms it had to change: %o', async (wrong) => {
    const config = farmOf({ land: landOf({ parts: [BUY, { ...BUY, loan: { ...LOAN, ...wrong } } as LandPart] }) });
    const said = t('land.report.loanTermsWrong');
    expect(landLoan(config.land!.parts![1])).toBeNull();
    for (const text of [printed(config), banked(config), await pdfAll(config)]) {
      // The PDF's letters have only the straight apostrophe.
      expect(text.replace(/’/g, "'")).toContain(said.replace(/’/g, "'"));
      expect(text).toContain(t('land.report.bothMissing'));
      // One block of loan terms only: that of the good piece. (The sheds' own loan may well be for 8 years.)
      expect(text.split(t('land.report.margin')).length - 1).toBe(1);
    }
    const workbook = await book(config);
    const both = evaluator(workbook).value('Land', at2(workbook, 'Land', /^Both loans/));
    expect(both).toBe(t('land.report.bothMissing'));
    expect(shown(workbook)).toContain(said);
  });

  it('takes a price of 0 as given, and keeps the payback row to follow a price typed later', async () => {
    const config = farmOf({ land: landOf({ parts: [{ ...BUY, priceInr: 0 } as LandPart] }) });
    for (const text of [printed(config), banked(config)]) {
      expect(text).not.toContain('cannot be worked out');
      expect(text).not.toContain('no land loan chosen');
      expect(text).not.toContain('is not given');
    }
    const workbook = await book(config);
    const paid = () => Number(evaluator(workbook).value('Summary', at2(workbook, 'Summary', 'Payback with the bought land')));
    const before = paid();
    expect(before).toBeGreaterThan(0);
    set(workbook, 'Land', /^Price, bought ground/, 800_000);
    expect(paid()).toBeGreaterThan(before);
  });

  it('heads the two manure cells among the inputs, and the combined row says where to type', async () => {
    const workbook = await book(farmOf({ land: full }));
    const name = 'Production & returns';
    const sheet = workbook.getWorksheet(name)!;
    const row = (label: RegExp) => sheet.getCell(at2(workbook, name, label)).row as unknown as string;
    const head = Number(row(/^Manure and empty bags apart/));
    expect(Number(row(/^Manure a bird/))).toBe(head + 1);
    expect(Number(row(/^Empty bags a bird/))).toBe(head + 2);
    expect(Number(row(/^Result$/))).toBeGreaterThan(head + 2);
    expect(row(/^Manure and empty bags a bird \(₹\): type in the two cells below/)).toBeTruthy();
  });

  it('keeps the Summary’s notes on the printed page', async () => {
    const workbook = await book(farmOf({ land: MISSING }));
    const summary = workbook.getWorksheet('Summary')!;
    expect(summary.getCell('C9').alignment?.wrapText).toBe(true);
    expect(summary.pageSetup.fitToPage).toBe(true);
    expect(summary.pageSetup.fitToWidth).toBe(1);
  });
});
