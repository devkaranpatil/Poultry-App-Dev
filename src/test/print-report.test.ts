import { describe, expect, it } from 'vitest';
import { translate } from '@/context/I18nContext';
import { buildReportData } from '@/lib/export/reportData';
import { renderReportHtml } from '@/lib/export/printReport';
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
    const loss = sampleResult(SAMPLE_CONFIG, { saleInrPerKg: 60 });
    expect(loss.returns.annualProfit).toBeLessThan(0);
    const t = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
    const page = renderReportHtml(buildReportData({ config: SAMPLE_CONFIG, result: loss, translate: t }), { t, locale: 'en' });
    expect(page).toContain(`-₹${Math.abs(Math.round(loss.returns.annualProfit)).toLocaleString('en-IN')}`);
    expect(page).not.toContain('₹-');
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
