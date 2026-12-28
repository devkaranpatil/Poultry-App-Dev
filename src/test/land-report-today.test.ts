/** @vitest-environment node */
// A farm with no land and one house gives the same report as before land and houses, line for line. The snapshot was
// written from the code before that work: a change here is a change farmers see on an ordinary farm.
import { describe, expect, it } from 'vitest';
import { translate } from '@/context/I18nContext';
import { buildExcelWorkbook } from '@/lib/export/excelReport';
import { buildPdfReport } from '@/lib/export/pdfReport';
import { renderBankSummaryHtml, renderReportHtml } from '@/lib/export/printReport';
import { buildReportData } from '@/lib/export/reportData';
import type { Locale } from '@/i18n/messages';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const result = sampleResult(SAMPLE_CONFIG, { saleInrPerKg: 110 });
const generatedAt = new Date('2026-11-28T10:00:00Z');
const lines = (html: string) => html.slice(html.indexOf('<body>')).replace(/></g, '>\n<').split('\n');

describe('a farm with no land and one house reports as before', { timeout: 30_000 }, () => {
  it.each(['en', 'hi', 'mr'] as Locale[])('in print and on the bank page (%s)', async (locale) => {
    const t = (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars);
    const data = buildReportData({ config: SAMPLE_CONFIG, result, translate: t, generatedAt });
    expect(lines(renderReportHtml(data, { t, locale }))).toMatchSnapshot('report');
    expect(lines(renderBankSummaryHtml(data, { t, locale }))).toMatchSnapshot('bank');
  });

  it('in the PDF', async () => {
    const doc = await buildPdfReport(buildReportData({ config: SAMPLE_CONFIG, result, generatedAt }));
    expect([...doc.output().matchAll(/\((.*)\) Tj/g)].map((match) => match[1])).toMatchSnapshot();
  });

  it('in Excel', async () => {
    const workbook = await buildExcelWorkbook(buildReportData({ config: SAMPLE_CONFIG, result, generatedAt }));
    const cells: string[] = [];
    workbook.eachSheet((sheet) =>
      sheet.eachRow((row) => row.eachCell((cell) => cells.push(`${sheet.name}!${cell.address} ${JSON.stringify(cell.value)}`)))
    );
    expect(cells).toMatchSnapshot();
  });
});
