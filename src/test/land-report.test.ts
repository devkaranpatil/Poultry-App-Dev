/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import type { Workbook } from 'exceljs';
import { translate } from '@/context/I18nContext';
import { buildExcelWorkbook } from '@/lib/export/excelReport';
import { buildPdfReport } from '@/lib/export/pdfReport';
import { renderBankSummaryHtml, renderReportHtml } from '@/lib/export/printReport';
import { buildReportData, type ReportData } from '@/lib/export/reportData';
import type { Locale } from '@/i18n/messages';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints } from '@/lib/shedGroups';
import { normalizeFarmConfig, type FarmConfig, type ShedGroup } from '@/types/farm';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const { state: _s, district: _d, beneficiaryCategory: _c, ...SHED } = SAMPLE_CONFIG;
const group = (patch: Partial<ShedGroup>): ShedGroup => ({ ...SHED, id: 'h2', prices: {}, ...patch });
const farmOf = (patch: Partial<FarmConfig> = {}) => normalizeFarmConfig({ ...SAMPLE_CONFIG, ...patch });

const LAND = { areaSqm: 20_000, lengthM: 200, widthM: 100, reservedSqm: 1000 };
/** Two broiler houses of different sizes and one layer house; the second house is tight. */
const THREE = farmOf({
  name: 'Road shed',
  land: LAND,
  others: [
    group({ id: 'h2', name: 'Well shed', length: 30, width: 7, shedCount: 2, stockingDensity: 0.7 }),
    group({ id: 'h3', birdType: 'layer-cage', feedingSystem: 'trough', length: 25, width: 6 }),
  ],
});

const at = new Date('2026-12-27T10:00:00Z');
const translator = (locale: Locale) => (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars);
const dataOf = (config: FarmConfig, locale: Locale = 'en'): ReportData => buildReportData({ config, result: sampleResult(config), translate: translator(locale), generatedAt: at });
const printed = (config: FarmConfig, locale: Locale = 'en') => renderReportHtml(dataOf(config, locale), { t: translator(locale), locale });
const banked = (config: FarmConfig, locale: Locale = 'en') => renderBankSummaryHtml(dataOf(config, locale), { t: translator(locale), locale });
/** What the PDF says, one string for each piece of text it draws. */
const pdfTexts = async (config: FarmConfig) => {
  const doc = await buildPdfReport(dataOf(config));
  return [...doc.output().matchAll(/\((.*)\) Tj/g)].map((match) => match[1].replace(/\\([()\\])/g, '$1'));
};
const pdfAll = async (config: FarmConfig) => (await pdfTexts(config)).join(' ');
const cellsOf = (workbook: Workbook) => {
  const cells: Array<{ sheet: string; address: string; value: unknown }> = [];
  workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => cells.push({ sheet: sheet.name, address: cell.address, value: cell.value }))));
  return cells;
};
const excelText = async (config: FarmConfig) => cellsOf(await buildExcelWorkbook(dataOf(config))).map((cell) => (typeof cell.value === 'object' ? '' : String(cell.value))).join('\n');

describe('report data for land and houses', () => {
  it('numbers the houses in the order of their ids, two of one bird apart, each with its own figures', () => {
    const result = sampleResult(THREE);
    const data = dataOf(THREE);
    expect(data.landReport.houses.map((house) => [house.number, house.id, house.label, house.bird])).toEqual([
      [1, 'h1', 'Road shed', 'Broiler'],
      [2, 'h2', 'Well shed', 'Broiler'],
      [3, 'h3', 'House 3', translate('en', 'options.bird.layerCage')],
    ]);
    for (const house of data.landReport.houses) {
      const kind = result.farm!.kinds.find((each) => each.id === house.id)!;
      expect(house).toMatchObject({ birds: kind.birds, shedCount: kind.shedCount, lengthM: kind.lengthM, widthM: kind.widthM, projectCost: kind.projectCost, annualProfit: kind.annualProfit });
    }
  });

  it('keeps each house’s own figures whichever house is open', () => {
    const swapped = farmOf({ ...THREE.others![0], land: LAND, others: [group({ id: 'h1', name: 'Road shed' }), THREE.others![1]] });
    expect(dataOf(swapped).landReport.houses.map((house) => [house.id, house.label, house.birds])).toEqual(dataOf(THREE).landReport.houses.map((house) => [house.id, house.label, house.birds]));
    expect(dataOf(swapped).whole!.names[0]).toBe('2. Well shed (Broiler)');
  });

  it('has no house list or land for an ordinary farm', () => {
    const data = dataOf(SAMPLE_CONFIG);
    expect(data.landReport.houses).toEqual([]);
    expect(data.landReport.land).toEqual([]);
    expect(data.landReport.warnings).toEqual([]);
  });

  it('lists a single house that the farmer named, or that stands on known land', () => {
    expect(dataOf(farmOf({ name: 'Road shed' })).landReport.houses.map((house) => house.label)).toEqual(['Road shed']);
    const onLand = dataOf(farmOf({ land: LAND }));
    expect(onLand.landReport.houses).toHaveLength(1);
    expect(onLand.landReport.houses[0].projectCost).toBe(sampleResult(SAMPLE_CONFIG).cost.projectCost);
  });
});

const EVERY_FORM: Array<[string, (config: FarmConfig) => Promise<string> | string]> = [
  ['print', (config) => printed(config)],
  ['bank page', (config) => banked(config)],
  ['PDF', pdfAll],
  ['Excel', excelText],
];

describe.each(EVERY_FORM)('the %s', { timeout: 30_000 }, (_form, render) => {
  it('tells the land, its sides and what is kept, the free edge and gaps with sources, and that the sheds fit', async () => {
    const text = await render(THREE);
    expect(text).toContain('4.94 acres');
    expect(text).toContain('200 m');
    expect(text).toContain('1,000');
    expect(text).toContain('All 4 sheds could be placed');
    expect(text).toContain('10 m, above 5,000 birds');
    expect(text).toContain('CPCB Environmental Guidelines');
    expect(text).toContain('10 m. Source');
    expect(text).toContain('30.48 m');
    expect(text).toContain('DAHD, General Guidelines for Biosecurity');
    for (const name of ['Road shed', 'Well shed', 'House 3']) expect(text).toContain(name);
  });

  it('keeps 5 m to the edge for a smaller farm, and says that this figure is not official', async () => {
    const text = await render(farmOf({ land: LAND }));
    expect(text).toContain('5 m, up to 5,000 birds');
    expect(text).toContain('Kukkut planner default');
    expect(text).toContain('(verify)');
  });

  it('says how many sheds could not be placed', async () => {
    const config = farmOf({ ...THREE, land: { areaSqm: 1500, lengthM: 50, widthM: 30 } });
    const unplaced = fitOnLand(config.land!, houseFootprints(config)).unplaced;
    expect(unplaced).toBeGreaterThan(0);
    expect(await render(config)).toContain(`${unplaced} of 4 sheds could not be placed`);
  });

  it('warns about every tight house, not only the open one, with the source and verify', async () => {
    const config = farmOf({
      stockingDensity: 0.8,
      others: [group({ id: 'h2', name: 'Fan shed', housingSystem: 'environment-controlled', sideWalls: 'closed-tunnel', stockingDensity: 0.5 })],
    });
    const text = await render(config);
    expect(text).toContain('House 1: 0.8 sq ft a bird. That is 0.2 sq ft (20%) less than the official 1 sq ft.');
    expect(text).toContain('Fan shed: 0.5 sq ft a bird. That is 0.2 sq ft (28.6%) less than the official 0.7 sq ft.');
    expect(text).toContain('NABARD model bank project: Poultry Broiler Farming');
    expect(text).toMatch(/trade and research summaries.{0,40}\(verify\)/s);
    expect(text).toContain('do not count');
    expect(text).not.toMatch(/Poultry Broiler Farming \(10,000 birds\)\.? \(verify\)/);
  });

  it('warns about a tight single house with no land', async () => {
    expect(await render(farmOf({ stockingDensity: 0.8 }))).toContain('0.2 sq ft (20%) less');
  });
});

describe('in Hindi and Marathi', () => {
  it.each(['hi', 'mr'] as Locale[])('print and bank page have the words in %s, with no key or unfilled gap left', (locale) => {
    const t = translator(locale);
    for (const page of [printed(THREE, locale), banked(THREE, locale)]) {
      expect(page).toContain(t('report.land.title'));
      expect(page).toContain(t('report.tight.title'));
      expect(page).not.toMatch(/report\.(land|col|tight)\.[a-zA-Z]+|\{[a-zA-Z]+\}/);
    }
    expect(translate(locale, 'report.land.title')).not.toBe(translate('en', 'report.land.title'));
  });
});

const EVIL = ['=HYPERLINK("http://x.example","pay")', '+1', '-1', '@x', '\t=2+3', '<img src=x onerror=alert(1)>', 'Shed \uFFFE\uFFFF(a)\\'];
const named = (name: string) => farmOf({ name, land: LAND, stockingDensity: 0.8, others: [group({ name })] });

describe('a house name is only ever text', { timeout: 30_000 }, () => {
  it.each(EVIL)('is a plain string cell in Excel, never a formula: %j', async (name) => {
    const workbook = await buildExcelWorkbook(dataOf(named(name)));
    const clean = named(name).name!.replace(/[\uFFFE\uFFFF]/g, '');
    const strings = cellsOf(workbook).filter((cell) => typeof cell.value === 'string' && cell.value.includes(clean));
    expect(strings.length).toBeGreaterThan(0);
    // The name adds no formula and changes none: they are the same as with an ordinary name.
    const formulas = (book: Workbook) => cellsOf(book).flatMap((cell) => (cell.value as { formula?: string } | null)?.formula ?? []);
    const usual = formulas(await buildExcelWorkbook(dataOf(named('Shed'))));
    expect(formulas(workbook)).toEqual(usual);

    const buffer = await workbook.xlsx.writeBuffer();
    const ExcelJS = (await import('exceljs')).default;
    const reloaded = new ExcelJS.Workbook();
    await reloaded.xlsx.load(buffer);
    expect(formulas(reloaded)).toEqual(usual);
    expect(JSON.stringify(cellsOf(reloaded))).not.toMatch(/[\uFFFE\uFFFF]/);
  });

  it('is escaped in print and on the bank page', () => {
    for (const page of [printed(named(EVIL[5])), banked(named(EVIL[5]))]) {
      expect(page).not.toContain('<img');
      expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;');
    }
  });

  it('shows Devanagari in print, and the English PDF says plainly that it cannot', async () => {
    const config = named('विहीर शेड');
    expect(printed(config, 'mr')).toContain('विहीर शेड');
    const texts = await pdfTexts(config);
    const all = texts.join(' ');
    expect(all).toContain('House 1 *');
    expect(all).toContain('this English PDF cannot show');
    // Nothing garbled: the PDF draws Latin-1 only.
    // eslint-disable-next-line no-control-regex
    for (const text of texts) expect(text).not.toMatch(/[^\x00-\xff]/);
    expect(all).not.toContain('\x00');
  });

  it('still tells the two broiler houses apart in the PDF when the open one’s name cannot be drawn', async () => {
    const config = farmOf({ name: 'विहीर शेड', others: [group({ name: 'Old shed' })] });
    expect((await pdfAll(config)).replace(/\s+/g, ' ')).toContain('for these sheds only: House 1 *, Broiler.');
  });

  it('says nothing about other letters when every name can be drawn', async () => {
    expect(await pdfAll(THREE)).not.toContain('cannot show');
  });
});

describe('ten houses', { timeout: 60_000 }, () => {
  const TEN = farmOf({
    name: 'W'.repeat(40),
    land: { areaSqm: 2_000_000 },
    others: Array.from({ length: 9 }, (_, index) => group({ id: `h${index + 2}`, name: `Long house name number ${index + 2} by the road`, stockingDensity: 0.8 })),
  });

  it('are all listed in each form', async () => {
    for (const [, render] of EVERY_FORM) {
      const text = await render(TEN);
      for (let number = 2; number <= 10; number += 1) expect(text.replace(/\s+/g, ' ')).toContain(`number ${number}`);
      expect(text).toContain('A square plot is taken');
    }
  });
});

// The bank officer divides the cost by the birds: page 1 must not give one house's birds beside the whole farm's cost.
describe('the description on page 1 of a farm with several houses', () => {
  const data = dataOf(THREE);
  const n = (value: number) => value.toLocaleString('en-IN');
  const lines = data.landReport.houses.map((house) => `${house.title}: ${house.bird} · ${n(house.birds)} birds`);
  const whole = `The whole farm: ${n(data.totals.birds)} birds`;

  it('gives the farm’s birds and then each house on the bank page', () => {
    const top = banked(THREE).split('class="keys"')[0];
    expect(top).toContain(whole);
    for (const line of lines) expect(top).toContain(line);
    expect(top).toContain('2. Well shed: Broiler');
    expect(top).toContain('2 × 30 m × 7 m');
    expect(top.indexOf(whole)).toBeLessThan(top.indexOf(lines[0]));
    expect(top).not.toContain(`Broiler: ${n(data.result.flock.birds)} · `);
  });

  it('gives the same on page 1 of the PDF', async () => {
    const texts = await pdfTexts(THREE);
    const page = texts.slice(0, texts.findIndex((text) => text.startsWith('PART 1'))).join(' ');
    expect(page).toContain(whole);
    for (const line of lines) expect(page).toContain(line.replace(/ · /g, ', '));
    expect(page).not.toContain('birds in a');
  });

  it.each(['hi', 'mr'] as Locale[])('says it in %s on the bank page', (locale) => {
    const top = banked(THREE, locale).split('<body>')[1].split('class="keys"')[0];
    expect(top).toContain(`${translate(locale, 'groups.whole')}: ${translate(locale, 'land.screen.birds', { n: n(data.totals.birds) })}`);
    expect(top).not.toMatch(/The whole farm|birds|[{}]/);
  });

  it('is unchanged for one house', async () => {
    expect(banked(farmOf({ land: LAND })).split('class="keys"')[0]).toContain(`Broiler: ${n(sampleResult(SAMPLE_CONFIG).flock.birds)} · `);
    expect(await pdfAll(farmOf({ land: LAND }))).toContain('birds in a');
  });
});
