/** @vitest-environment node */
// What review found in the land and houses reports, each held here.
import { describe, expect, it } from 'vitest';
import type { Workbook } from 'exceljs';
import { translate } from '@/context/I18nContext';
import { buildExcelWorkbook } from '@/lib/export/excelReport';
import { buildPdfReport } from '@/lib/export/pdfReport';
import { renderBankSummaryHtml, renderReportHtml } from '@/lib/export/printReport';
import { buildReportData } from '@/lib/export/reportData';
import { formatNumber } from '@/lib/format';
import { loadLocale, messages, type Locale } from '@/i18n/messages';
import { normalizeFarmConfig, type FarmConfig, type ShedGroup } from '@/types/farm';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const { state: _s, district: _d, beneficiaryCategory: _c, ...SHED } = SAMPLE_CONFIG;
const group = (patch: Partial<ShedGroup>): ShedGroup => ({ ...SHED, id: 'h2', prices: {}, ...patch });
const farmOf = (patch: Partial<FarmConfig> = {}) => normalizeFarmConfig({ ...SAMPLE_CONFIG, ...patch });
const LAND = { areaSqm: 20_000, lengthM: 200, widthM: 100 };
const MIXED = farmOf({ name: 'Road shed', land: LAND, others: [group({ name: 'Well shed', length: 30, shedCount: 2 })] });

const translator = (locale: Locale) => (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars);
const dataOf = (config: FarmConfig, locale: Locale = 'en') => buildReportData({ config, result: sampleResult(config), translate: translator(locale), generatedAt: new Date('2026-12-27T10:00:00Z') });
const page = (render: typeof renderReportHtml, config: FarmConfig, locale: Locale = 'en') => render(dataOf(config, locale), { t: translator(locale), locale });
const pdfTexts = async (config: FarmConfig) => [...(await buildPdfReport(dataOf(config))).output().matchAll(/\((.*)\) Tj/g)].map((match) => match[1]);

type Formula = { formula: string; result: number };
/** The row of the "Land and houses" sheet that starts with this, from the header down. */
const houseRows = (book: Workbook) => {
  const sheet = book.getWorksheet('Land and houses')!;
  let head = 0;
  sheet.eachRow((row, number) => {
    if (row.getCell(1).value === 'House') head = number;
  });
  const rows = [];
  for (let number = head + 1; sheet.getRow(number).getCell(2).value !== null; number += 1) rows.push(sheet.getRow(number));
  return rows;
};
/** The stored result of the cell a plain reference points at, so a reference and its result cannot disagree. */
const pointedAt = (book: Workbook, formula: string) => {
  const [, quoted, plain, cell] = formula.match(/^(?:'([^']+)'|([A-Za-z ]+))!(\$?[A-Z]+\$?\d+)$/)!;
  const value = book.getWorksheet(quoted ?? plain)!.getCell(cell.replace(/\$/g, '')).value;
  return typeof value === 'object' && value !== null ? (value as Formula).result : value;
};

describe('the bank page', () => {
  it('does not speak of figures below, where there are none; the full report does', () => {
    const words = 'The figures below are for these sheds only';
    expect(page(renderBankSummaryHtml, MIXED)).not.toContain(words);
    expect(page(renderReportHtml, MIXED)).toContain(words);
  });
});

describe('Excel: the open house follows the workbook’s prices', { timeout: 30_000 }, () => {
  it.each([
    ['a farm of two houses', MIXED],
    ['the other house open', farmOf({ ...MIXED.others![0], land: LAND, others: [group({ id: 'h1', name: 'Road shed' })] })],
    ['one house on land', farmOf({ land: LAND })],
  ])('for %s', async (_label, config) => {
    const data = dataOf(config);
    const book = await buildExcelWorkbook(data);
    const rows = houseRows(book);
    const open = data.landReport.houses.find((house) => house.open)!;
    const row = rows.find((each) => each.getCell(1).value === open.number)!;
    [open.birds, open.projectCost, open.annualRevenue, open.annualProfit].forEach((figure, index) => {
      const value = row.getCell(5 + index).value as Formula;
      expect(value.formula).toContain('!');
      expect(value.result).toBe(figure);
      expect(pointedAt(book, value.formula)).toBeCloseTo(figure!);
    });
    if (!data.whole) return;
    const total = rows[rows.length - 1];
    expect(total.getCell(2).value).toBe('The whole farm');
    const houses = rows.slice(0, -1);
    [data.totals.birds, data.totals.projectCost, data.totals.returns.annualRevenue, data.totals.returns.annualProfit].forEach((figure, index) => {
      const column = 'EFGH'[index];
      const value = total.getCell(5 + index).value as Formula;
      expect(value.formula).toBe(`SUM(${column}${houses[0].number}:${column}${houses[houses.length - 1].number})`);
      expect(value.result).toBeCloseTo(figure);
      const sum = houses.reduce((all, each) => all + Number((each.getCell(5 + index).value as Formula).result ?? each.getCell(5 + index).value), 0);
      expect(sum).toBeCloseTo(figure);
    });
  });
});

describe('a name passes through the words as it is', () => {
  const NAMES = ['Shed $$5', '$&$&', "$'", '$`', '{space}{norm}', '{source}'];

  it.each(NAMES)('%s', (name) => {
    expect(translate('en', 'report.tight.house', { house: name, space: 1, less: 2, pct: 3, norm: 4 })).toBe(`${name}: 1 sq ft a bird. That is 2 sq ft (3%) less than the official 4 sq ft.`);
    expect(dataOf(farmOf({ name, stockingDensity: 0.8 })).landReport.warnings[0].startsWith(`1. ${name}: 0.8 sq ft`)).toBe(true);
  });

  it('leaves an unknown placeholder, and takes nothing an object is born with', () => {
    expect(translate('en', 'report.land.house', {})).toBe('House {n}');
    expect(translate('en', '{constructor} {toString}', { n: 1 })).toBe('{constructor} {toString}');
  });
});

describe('a name that looks like Excel’s own code for a letter', { timeout: 30_000 }, () => {
  it.each(['Shed_x0041_', '_x000D_', '_x005F_x0041_', '_x0041_x0042_', 'a_x00e9_b', '__x0041__x0042_'])('is read back as typed: %s', async (name) => {
    const config = farmOf({ name, stockingDensity: 0.8, land: LAND, others: [group({ name })] });
    const data = dataOf(config);
    // A district with an underscore is refused by the calculator, so it goes in after the figures are worked out.
    data.config = { ...data.config, district: name };
    const ExcelJS = (await import('exceljs')).default;
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await (await buildExcelWorkbook(data)).xlsx.writeBuffer());
    expect(houseRows(book)[0].getCell(2).value).toBe(name);
    expect(book.getWorksheet('Whole farm')!.getCell('A5').value).toBe(`1. ${name} (Broiler)`);
    expect(book.getWorksheet('Whole farm')!.getCell('A2').value).toContain(`1. ${name}, Broiler`);
    expect(book.getWorksheet('Summary')!.getCell('B5').value).toContain(`1. ${name} (Broiler)`);
    expect(String(book.getWorksheet('Summary')!.getCell('A17').value).startsWith(`1. ${name}: `)).toBe(true);
    expect(book.getWorksheet('Shed')!.getCell('B5').value).toBe(name);
  });
});

describe('the PDF', { timeout: 30_000 }, () => {
  it('never breaks a count of birds inside the number', async () => {
    const big = { length: 150, width: 18, shedCount: 50, stockingDensity: 0.4 };
    const config = farmOf({ ...big, others: [group({ ...big })] });
    const data = dataOf(config);
    const texts = await pdfTexts(config);
    for (const count of [...data.landReport.houses.map((house) => house.birds), data.whole!.birds]) {
      expect(count).toBeGreaterThanOrEqual(1_000_000);
      expect(texts).toContain(formatNumber(count));
    }
  });

  it('keeps the note about other letters for a name it cannot draw, not for one that ends in a star', async () => {
    expect((await pdfTexts(farmOf({ name: 'Best shed *' }))).join(' ')).not.toContain('cannot show');
    expect((await pdfTexts(farmOf({ name: 'शेड' }))).join(' ')).toContain('cannot show');
  });
});

describe('the words', () => {
  const oneShed = farmOf({ land: LAND });
  const oneLeftOut = farmOf({ land: { areaSqm: 4 } });

  it.each([
    ['en', 'Yes. The shed could be placed.', 'No. The shed could not be placed.'],
    ['hi', 'हाँ। शेड बैठ गया।', 'नहीं। शेड नहीं बैठ पाया।'],
    ['mr', 'होय. शेड बसले.', 'नाही. शेड बसवता आले नाही.'],
  ] as const)('suit one shed (%s)', async (locale, fits, not) => {
    await loadLocale(locale);
    expect(page(renderReportHtml, oneShed, locale)).toContain(fits);
    expect(page(renderReportHtml, oneLeftOut, locale)).toContain(not);
  });

  it.each([
    ['hi', 'मुर्गीघर'],
    ['mr', 'कोंबडीघर'],
  ] as const)('call a house by one word in %s', async (locale, word) => {
    await loadLocale(locale);
    expect(translate(locale, 'report.land.house', { n: 2 })).toBe(`${word} 2`);
    expect(translate(locale, 'report.col.house')).toBe(word);
    expect(Object.values(messages[locale]).join(' ')).not.toMatch(/शेड-समूह|शेड-गट/);
  });

  it('keep a heading, and the line under it, with the start of its table on paper', () => {
    for (const render of [renderReportHtml, renderBankSummaryHtml]) {
      const style = page(render, MIXED);
      expect(style).toContain('h2 + .meta { break-after: avoid; }');
      expect(style).toContain('thead { break-after: avoid; }');
    }
  });
});
