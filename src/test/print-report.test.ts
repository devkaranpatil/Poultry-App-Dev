import { describe, expect, it } from 'vitest';
import { translate } from '@/context/I18nContext';
import { buildReportData } from '@/lib/export/reportData';
import { formatINR } from '@/lib/format';
import { renderBankSummaryHtml, renderReportHtml } from '@/lib/export/printReport';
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

describe('one-page bank summary', () => {
  function summary(locale: Locale, saleInrPerKg = 110, config = SAMPLE_CONFIG) {
    const r = sampleResult(SAMPLE_CONFIG, { saleInrPerKg });
    const t = (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars);
    const data = buildReportData({ config, result: r, translate: t, generatedAt: new Date('2026-12-14T10:00:00Z') });
    return { r, data, page: renderBankSummaryHtml(data, { t, locale }) };
  }

  it('gives the project cost, the loan, the own share and the year’s profit', () => {
    const { r, data, page } = summary('en');
    expect(page).toContain(translate('en', 'bank.title'));
    for (const amount of [r.cost.projectCost, data.loan.loanAmount, data.loan.margin, r.returns.annualProfit]) {
      expect(page).toContain(formatINR(amount));
    }
  });

  it('states how far the price may fall before a loss, or that the plan’s price already loses', () => {
    const { r, page } = summary('en', 130);
    const pct = Math.round(((130 - (r.returns.breakEvenPrice as number)) / 130) * 100);
    expect(page).toContain(translate('en', 'bank.headroom', { pct }));
    const losing = summary('en', 60).page;
    expect(losing).toContain('makes a loss; it needs');
  });

  it('names the scheme or says the bank loan carries the project', () => {
    const { r, page } = summary('en');
    if (r.schemes.noneApplies) expect(page).toContain(translate('en', 'bank.noScheme'));
    else expect(page).toContain(translate('en', 'bank.scheme'));
  });

  it('has every label in all three languages and escapes user text', () => {
    for (const locale of ['en', 'hi', 'mr'] as Locale[]) {
      expect(summary(locale).page).not.toMatch(/(bank|report\.print|returns)\.[a-zA-Z]+/);
    }
    const page = summary('en', 110, { ...SAMPLE_CONFIG, district: '<b>x</b>' }).page;
    expect(page).not.toContain('<b>x</b>');
  });
});
