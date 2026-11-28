import { describe, expect, it } from 'vitest';
import { translate } from '@/context/I18nContext';
import { buildReportData } from '@/lib/export/reportData';
import { renderReportHtml, rupees } from '@/lib/export/printReport';
import type { Locale } from '@/i18n/messages';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const result = sampleResult(SAMPLE_CONFIG, { saleInrPerKg: 110 });

function html(locale: Locale, config = SAMPLE_CONFIG) {
  const t = (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars);
  const data = buildReportData({ config, result, translate: t, generatedAt: new Date('2026-11-28T10:00:00Z') });
  return renderReportHtml(data, { t, locale });
}

describe('printable report', () => {
  it('is a whole page in the chosen language, with the report title and key sections', () => {
    const page = html('hi');
    expect(page).toMatch(/^<!doctype html>/i);
    expect(page).toContain('<html lang="hi">');
    expect(page).toContain(translate('hi', 'report.title'));
    expect(page).toContain(translate('hi', 'report.print.capitalCost'));
    expect(page).toContain(translate('hi', 'report.print.returns'));
    expect(page).toContain(translate('hi', 'report.print.loan'));
    expect(page).toContain(translate('hi', 'cost.civil'));
  });

  it('marks Hindi and Marathi as awaiting a native speaker’s review, and English not', () => {
    expect(html('mr')).toContain(translate('mr', 'report.print.reviewPending'));
    expect(html('en')).not.toContain(translate('en', 'report.print.reviewPending'));
  });

  it('writes rupees with Indian digit grouping', () => {
    const page = html('en');
    const capital = Math.round(result.cost.capitalCost).toLocaleString('en-IN');
    expect(page).toContain(`₹${capital}`);
  });

  it('puts the minus sign before the rupee sign for a loss', () => {
    expect(rupees(-18094.4)).toBe('−₹18,094');
    expect(rupees(1234567)).toBe('₹12,34,567');
    expect(rupees(Number.NaN)).toBe('₹0');
  });

  it('escapes text that came from the user', () => {
    const page = html('en', { ...SAMPLE_CONFIG, district: '<img src=x onerror=alert(1)>' });
    expect(page).not.toContain('<img src=x');
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('has every label it uses in all three languages', () => {
    for (const locale of ['en', 'hi', 'mr'] as Locale[]) {
      expect(html(locale)).not.toMatch(/report\.print\.[a-zA-Z]+/);
    }
  });
});
