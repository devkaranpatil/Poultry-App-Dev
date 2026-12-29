/** @vitest-environment node */
/** M8: with leased and bought ground the bank's page stays one page: two columns, each law named once. Page count was measured in Chrome. */
import { describe, expect, it } from 'vitest';
import { translate } from '@/context/I18nContext';
import { renderBankSummaryHtml, renderReportHtml } from '@/lib/export/printReport';
import { buildReportData } from '@/lib/export/reportData';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const ACRE = 4046.86;
const t = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
const land: FarmConfig['land'] = {
  areaSqm: 4 * ACRE,
  parts: [{ kind: 'lease', areaSqm: ACRE, rentInrPerYear: 40000, leaseYears: 5 }, { kind: 'buy', areaSqm: ACRE, priceInr: 1500000 }],
};
const dataOf = (more: Partial<FarmConfig>) => {
  const config = normalizeFarmConfig({ ...SAMPLE_CONFIG, state: 'Maharashtra', ...more });
  return buildReportData({ config, result: sampleResult(config), translate: t } as never);
};
const bank = (more: Partial<FarmConfig>) => renderBankSummaryHtml(dataOf(more), { t, locale: 'en' });
const times = (text: string, words: string) => text.split(words).length - 1;

describe('the bank page with leased and bought ground', () => {
  it('is set in two columns, with type no smaller than 8 pt', () => {
    const page = bank({ land });
    expect(page).toContain('<div class="cols">');
    for (const [, size] of page.matchAll(/font-size: ([\d.]+)pt/g)) expect(Number(size)).toBeGreaterThanOrEqual(8);
  });

  it('names the law once, with every section, and keeps every thing to check', () => {
    const page = bank({ land });
    expect(times(page, 'Maharashtra Agricultural Land Leasing Act')).toBe(1);
    for (const section of ['5(i) and (j)', '3(4)', '3(1) proviso', '3(3)']) expect(page).toContain(section);
    expect(page).toContain(t('land.report.warn.lease-mh-written-registered'));
    expect(times(renderReportHtml(dataOf({ land }), { t, locale: 'en' }), 'Maharashtra Agricultural Land Leasing Act')).toBeGreaterThan(1);
  });

  it('keeps rent, price, area and the year', () => {
    const page = bank({ land });
    for (const words of ['1 acre', '₹40,000', '₹15,00,000', t('land.report.rent')]) expect(page).toContain(words);
  });

  it('is as it was for a farm with only the size of its land', () => {
    expect(bank({ land: { areaSqm: 4 * ACRE } })).not.toContain('class="cols"');
  });
});
