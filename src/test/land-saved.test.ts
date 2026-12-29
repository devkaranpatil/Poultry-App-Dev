/** @vitest-environment node */
// Saved farms, versions and share links keep the land, the house ids and their names, open the same way, and nothing a
// link or a device holds can break the page.
import { createRequire } from 'module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildShareUrl, decodeShareParam, encodeShareParam, loadDraft, saveDraft } from '@/lib/configPersistence';
import { buildExcelWorkbook } from '@/lib/export/excelReport';
import { buildPdfReport } from '@/lib/export/pdfReport';
import { renderBankSummaryHtml, renderReportHtml } from '@/lib/export/printReport';
import { buildReportData } from '@/lib/export/reportData';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { fitOnLand } from '@/lib/landFit';
import { loadOpenFarm, saveOpenFarm, OPEN_FARM_KEY, type OpenFarm } from '@/lib/openFarm';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { addFarm, listConfigurations } from '@/services/configuration.service';
import { translate } from '@/context/I18nContext';
import { normalizeFarmConfig, type FarmConfig, type ShedGroup } from '@/types/farm';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const require = createRequire(import.meta.url);
const { saveConfigurationBody, configurationDesignBody } = require('../../backend/validators/requestSchemas');

const { state: _s, district: _d, beneficiaryCategory: _c, ...SHED } = SAMPLE_CONFIG;
const group = (patch: Partial<ShedGroup>): ShedGroup => ({ ...SHED, id: 'h2', prices: {}, ...patch });
const LAND = { areaSqm: 20_000, lengthM: 200, widthM: 100, reservedSqm: 1000 };
/** Ten houses, each with a name of 40 Devanagari letters and its own prices: about the largest a link can be. */
const TEN: FarmConfig = normalizeFarmConfig({
  ...SAMPLE_CONFIG,
  name: 'क'.repeat(40),
  land: LAND,
  others: Array.from({ length: 9 }, (_, index) =>
    group({ id: `h${index + 2}`, name: `${index + 2}${'ख'.repeat(38)}`, shedCount: 50, stockingDensity: 0.7, prices: { saleInrPerKg: 123.45, chickInr: 41.5, feedInrPerKg: 39.75, mortalityPct: 6.5, fcr: 1.85 } })
  ),
});

function memoryStorage() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
}
const record = (config: unknown) => ({ id: 'f1', owner: null, onServer: false, updatedAt: null, dirty: true, name: 'Farm', config, assumptions: {}, loanTerms: null }) as OpenFarm;

afterEach(() => vi.unstubAllGlobals());

describe('a farm with land and houses is kept whole', () => {
  it('through a share link', () => {
    const opened = decodeShareParam(encodeShareParam(TEN))!;
    expect(opened).toEqual(TEN);
    expect(opened.land).toEqual(LAND);
    expect(houses(opened).map(({ id, name }) => [id, name])).toEqual(houses(TEN).map(({ id, name }) => [id, name]));
  });

  it('through a link no longer than 16,000 characters, ten long names and all', () => {
    const url = buildShareUrl(TEN, 'https://kukkut.pages.dev');
    expect(url.length).toBeLessThan(16_000);
  });

  it('through the open farm and the draft kept on the device', () => {
    vi.stubGlobal('window', { localStorage: memoryStorage() });
    saveOpenFarm(record(TEN));
    expect(loadOpenFarm()!.config).toEqual(TEN);
    saveDraft(TEN);
    expect(loadDraft()).toEqual(TEN);
  });

  it('through the account: what is sent passes the server’s check and comes back the same', async () => {
    let stored: unknown;
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        // What the server keeps is what its check lets through, after a trip through JSON.
        stored = saveConfigurationBody.parse(JSON.parse(init.body as string)).config;
        expect(configurationDesignBody.safeParse({ config: stored, baseUpdatedAt: null }).success).toBe(true);
      }
      const configuration = { id: 'f1', name: 'Farm', configType: 'poultry', config: JSON.parse(JSON.stringify(stored)), updatedAt: '2026-12-27' };
      return new Response(JSON.stringify(init?.method === 'POST' ? { configuration } : { configurations: [configuration] }));
    });
    const saved = await addFarm('token', { id: '123e4567-e89b-42d3-a456-426614174000', name: 'Farm', config: TEN });
    expect(saved.config).toEqual(TEN);
    expect((await listConfigurations('token'))[0].config).toEqual(TEN);
  });
});

describe('a farm or link from before land and houses', () => {
  // The fields a link held then: no id, name or land, and groups with no id.
  const { id: _id, ...old } = SAMPLE_CONFIG;
  const { id: _other, ...oldGroup } = group({ birdType: 'layer-cage', feedingSystem: 'trough' });
  const link = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

  it('opens unchanged', () => {
    const one = decodeShareParam(link(old))!;
    expect(one).toEqual({ ...old, id: 'h1' });
    expect(one).not.toHaveProperty('land');
    const two = decodeShareParam(link({ ...old, others: [oldGroup] }))!;
    expect(two).toEqual({ ...old, id: 'h1', others: [{ ...oldGroup, id: 'h2' }] });
    vi.stubGlobal('window', { localStorage: memoryStorage() });
    window.localStorage.setItem(OPEN_FARM_KEY, JSON.stringify(record(old)));
    expect(loadOpenFarm()!.config).toEqual(one);
  });
});

const BAD: Array<[string, Record<string, unknown>]> = [
  ['land of text', { land: 'all of it' }],
  ['land of no size', { land: { areaSqm: -1, lengthM: 'x' } }],
  ['endless land', { land: { areaSqm: 1e308, lengthM: 1e308, widthM: 1e308, reservedSqm: 1e308 } }],
  ['all of the land kept', { land: { areaSqm: 100, reservedSqm: 1e9 } }],
  ['a sliver of land', { land: { areaSqm: 10_000, lengthM: 10_000, widthM: 1 } }],
  ['ids that are not ids', { id: { a: 1 }, others: [group({ id: '../..' }), group({ id: 'h1' }), group({ id: 'h1' })] }],
  ['names that are not text', { name: { toString: null }, others: [group({ name: 42 as unknown as string })] }],
  ['a name of a million letters', { name: 'a'.repeat(1_000_000) }],
  ['names of marks nobody sees', { name: '\u202E\u200B\u0000\uD800', others: [group({ name: '\uFFFE\uFFFF' })] }],
  ['houses that are not houses', { others: [null, 1, 'x', [], {}, { birdType: '__proto__' }, { birdType: 'broiler', prices: 'no' }, { birdType: 'broiler', prices: null }] }],
  ['a thousand houses', { others: Array.from({ length: 1000 }, () => group({})) }],
  ['odd sizes', { length: 'NaN', width: -5, shedCount: 1e9, stockingDensity: 'x', others: [group({ length: 1e9, shedCount: -1 })] }],
];

describe('the longest farm a link can hold', () => {
  it('opens again: ten named houses, every price of each typed with long decimals, and all the land has', () => {
    const name = 'मुर्गीघर'.repeat(5).slice(0, 40);
    const prices = Object.fromEntries(Object.entries(defaultPoultryAssumptions('layer-cage', 'independent', 'Maharashtra')).filter(([, value]) => typeof value === 'number').map(([key, value]) => [key, (value as number) + 0.123456789012]));
    const farm = normalizeFarmConfig({
      ...SAMPLE_CONFIG, name,
      land: {
        areaSqm: 2_000_000.123, lengthM: 2000.123, widthM: 1000.123, reservedSqm: 900_000.123, manureToCropsPct: 40.123, waterLitresPerHour: 5000.123,
        parts: Array.from({ length: 3 }, () => ({ kind: 'buy' as const, areaSqm: 1000.123, priceInr: 123456789, loan: { interestPct: 9.123, tenureYears: 9, moratoriumMonths: 6, frequency: 'half-yearly' as const, marginPct: 25.123 } })),
        uses: Array.from({ length: 6 }, () => ({ kind: 'crop' as const, areaSqm: 1000.123, crop: 'sunflower', irrigation: 'sprinkler' as const, profitInrPerYear: 123456789 })),
      } as never,
      others: Array.from({ length: 9 }, (_, i) => group({ id: `h${i + 2}`, name, birdType: 'layer-cage', feedingSystem: 'trough', prices })),
    });
    expect(farm.others).toHaveLength(9);
    const value = encodeShareParam(farm);
    expect(value.length).toBeGreaterThan(15_000);
    expect(decodeShareParam(value)).toEqual(farm);
  });
});

describe('nothing a link holds can break the page', { timeout: 60_000 }, () => {
  it.each(BAD)('%s', async (_label, patch) => {
    const value = Buffer.from(JSON.stringify({ ...SAMPLE_CONFIG, ...patch })).toString('base64url');
    // A link too long to be a farm is refused unread; a saved farm of that size still opens through the same check.
    const tooLong = value.length > 40_000;
    if (tooLong) expect(decodeShareParam(value)).toBeNull();
    const config = tooLong ? normalizeFarmConfig({ ...SAMPLE_CONFIG, ...patch } as Partial<FarmConfig>) : decodeShareParam(value)!;
    expect(config).not.toBeNull();
    expect(houses(config).length).toBeLessThanOrEqual(10);
    if (config.land) expect(() => fitOnLand(config.land!, houseFootprints(config))).not.toThrow();
    const result = sampleResult(config);
    const t = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
    const data = buildReportData({ config, result, translate: t });
    for (const page of [renderReportHtml(data, { t, locale: 'en' }), renderBankSummaryHtml(data, { t, locale: 'en' })]) {
      expect(page).not.toMatch(/NaN|Infinity|\[object|undefined/);
    }
    await (await buildPdfReport(data)).output();
    await (await buildExcelWorkbook(data)).xlsx.writeBuffer();
  });

  it.each(['', '!!!', 'bnVsbA', 'W10', Buffer.from('"farm"').toString('base64url'), Buffer.from('['.repeat(100_000)).toString('base64url')])(
    'gives no farm for %.20s',
    (value) => expect(decodeShareParam(value)).toBeNull()
  );
});
