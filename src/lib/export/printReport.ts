import type { Locale } from '@/i18n/messages';
import { PROJECTION_YEARS } from '@/lib/poultryFinance';
import type { ReportData, ReportTranslate } from './reportData';

/**
 * The project report as a printable page in the app's language. Hindi and Marathi need the browser's text shaping
 * (vowel signs, conjuncts), which jsPDF does not do, so this page is printed by the browser: "Save as PDF" in the
 * print dialog gives a correct PDF on every phone and computer. The English PDF download stays as it was.
 */

const esc = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** ₹12,34,567 (Indian grouping); a loss is −₹18,094, not ₹-18,094. */
export function rupees(value: number): string {
  const rounded = Math.round(Number.isFinite(value) ? value : 0);
  return `${rounded < 0 ? '−' : ''}₹${Math.abs(rounded).toLocaleString('en-IN')}`;
}
const num = (value: number, digits = 1) => (Number.isFinite(value) ? value : 0).toLocaleString('en-IN', { maximumFractionDigits: digits });

function table(rows: Array<[string, string]>, head?: [string, string]): string {
  const headHtml = head ? `<thead><tr><th>${esc(head[0])}</th><th class="n">${esc(head[1])}</th></tr></thead>` : '';
  return `<table>${headHtml}<tbody>${rows.map(([label, value]) => `<tr><td>${esc(label)}</td><td class="n">${esc(value)}</td></tr>`).join('')}</tbody></table>`;
}

const STYLE = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Mukta', 'Noto Sans Devanagari', 'Nirmala UI', 'Mangal', system-ui, sans-serif; color: #1c2b24; font-size: 11pt; line-height: 1.45; margin: 0; }
  h1 { font-size: 20pt; margin: 0 0 2mm; color: #1d5b44; }
  h2 { font-size: 13pt; margin: 7mm 0 2mm; color: #1d5b44; border-bottom: 1px solid #cfe0d5; padding-bottom: 1mm; break-after: avoid; }
  .meta { color: #55645c; font-size: 10pt; }
  .note { background: #fdf3dc; border-left: 3px solid #e6ac2d; padding: 2mm 3mm; font-size: 9.5pt; margin: 3mm 0; }
  .keys { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3mm; margin-top: 5mm; }
  .key { border: 1px solid #cfe0d5; border-radius: 2mm; padding: 2.5mm; }
  .key b { display: block; font-size: 13pt; }
  .key span { color: #55645c; font-size: 9pt; }
  table { width: 100%; border-collapse: collapse; margin: 1mm 0 2mm; break-inside: avoid; }
  th, td { text-align: left; padding: 1.4mm 2mm; border-bottom: 1px solid #e3ece6; vertical-align: top; }
  th { font-size: 9.5pt; color: #55645c; font-weight: 600; }
  td.n, th.n { text-align: right; white-space: nowrap; }
  tr.total td { font-weight: 700; border-top: 1.5px solid #1d5b44; }
  ul { margin: 1mm 0; padding-left: 5mm; }
  footer { margin-top: 8mm; font-size: 8.5pt; color: #55645c; }
`;

export function renderReportHtml(data: ReportData, { t, locale }: { t: ReportTranslate; locale: Locale }): string {
  const { config, result, financials, loan, labels } = data;
  const date = data.generatedAt.toLocaleDateString(`${locale}-IN`, { day: 'numeric', month: 'long', year: 'numeric' });
  const payback = financials.paybackYears === null ? t('report.print.noPayback') : t('report.print.years', { n: num(financials.paybackYears) });

  const keys = [
    [t('report.print.capitalCost'), rupees(result.cost.capitalCost)],
    [t('report.print.birds'), num(result.flock.birds, 0)],
    [t('report.print.profitYear'), rupees(financials.annualProfit)],
    [t('report.print.payback'), payback],
  ]
    .map(([label, value]) => `<div class="key"><span>${esc(label)}</span><b>${esc(value)}</b></div>`)
    .join('');

  const shed = table([
    [t('report.print.size'), `${num(config.length)} m × ${num(config.width)} m`],
    [t('report.print.floorArea'), `${num(result.area)} m² (${num(result.areaSqft, 0)} sq ft)`],
    [t('report.print.heights'), `${num(config.eavesHeight)} m / ${num(config.ridgeHeight)} m`],
    [t('report.print.housing'), labels.housing],
    [t('report.print.roof'), `${labels.roof}, ${labels.roofSheet}`],
    [t('report.print.frame'), labels.frame],
    [t('report.print.walls'), labels.sideWalls],
    [t('report.print.bird'), `${labels.bird}: ${num(result.flock.birds, 0)}`],
    [t('report.print.feeding'), labels.feeding],
    [t('report.print.model'), labels.farmingModel],
  ]);

  const costRows = data.costItems.map((item) => `<tr><td>${esc(item.label)}</td><td class="n">${esc(rupees(item.amount))}</td></tr>`).join('');
  const capital = `<table><tbody>${costRows}<tr class="total"><td>${esc(t('report.print.capitalCost'))}</td><td class="n">${esc(rupees(result.cost.capitalCost))}</td></tr></tbody></table>`;
  const working = table(
    [...data.workingItems.map((item): [string, string] => [item.label, rupees(item.amount)]), [t('report.print.workingTotal'), rupees(result.cost.workingCapital.total)]],
    [t('report.print.firstBatch'), t('report.print.amount')]
  );

  const returns = table([
    [t('report.print.revenueYear'), rupees(financials.annualRevenue)],
    [t('report.print.runningYear'), rupees(financials.annualOperatingCost)],
    [t('report.print.profitYear'), rupees(financials.annualProfit)],
    [t('report.print.subsidy'), rupees(financials.subsidyAmount)],
    [t('report.print.netInvestment'), rupees(financials.netInvestment)],
    [t('report.print.roi', { years: PROJECTION_YEARS }), financials.roi === null ? '–' : `${num(financials.roi * 100)}%`],
    [t('report.print.payback'), payback],
  ]);

  const loanTable = table([
    [t('report.print.loanAmount'), rupees(loan.loanAmount)],
    [t('report.print.margin'), rupees(loan.margin)],
    [t('report.print.subsidyReserve'), rupees(loan.subsidyInReserve)],
    [t('report.print.instalment'), rupees(loan.installment)],
    [t('report.print.totalInterest'), rupees(loan.totalInterest)],
    [t('report.print.dscr'), loan.minDscr === null ? '–' : `${num(loan.minDscr, 2)} / ${num(loan.avgDscr ?? 0, 2)}`],
  ]);

  const siting = data.siting.length
    ? `<table><thead><tr><th>${esc(t('report.print.rule'))}</th><th class="n">${esc(t('report.print.distance'))}</th><th class="n">${esc(t('report.print.confirmed'))}</th></tr></thead><tbody>${data.siting
        .map(
          (rule) =>
            `<tr><td>${esc(rule.description)}</td><td class="n">${rule.distanceM === null ? '–' : `${esc(num(rule.distanceM, 0))} m`}</td><td class="n">${esc(rule.ticked ? t('common.yes') : t('report.print.notConfirmed'))}</td></tr>`
        )
        .join('')}</tbody></table>`
    : '';

  const advisor = data.advisor ? `<h2>${esc(t('report.print.aiSummary'))}</h2><p>${esc(data.advisor.summary)}</p><p class="meta">${esc(t('report.print.aiNote'))}</p>` : '';
  const review = locale === 'en' ? '' : `<p class="note">${esc(t('report.print.reviewPending'))}</p>`;

  return `<!doctype html>
<html lang="${esc(locale)}">
<head>
<meta charset="utf-8">
<title>${esc(data.title)}${data.location ? ` – ${esc(data.location)}` : ''}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${esc(data.title)}</h1>
<p class="meta">${esc(data.location || t('report.print.noLocation'))} · ${esc(date)}</p>
${review}
<div class="keys">${keys}</div>
<h2>${esc(t('report.print.shed'))}</h2>
${shed}
<h2>${esc(t('report.print.capitalCost'))}</h2>
<p class="meta">${esc(t('report.print.nabardNote'))}</p>
${capital}
${working}
<h2>${esc(t('report.print.returns'))}</h2>
<p class="meta">${esc(t('report.print.estimateNote', { years: PROJECTION_YEARS }))}</p>
${returns}
<h2>${esc(t('report.print.loan'))}</h2>
${loanTable}
${siting ? `<h2>${esc(t('report.print.siting'))}</h2>${siting}` : ''}
<h2>${esc(t('report.print.biosecurity'))}</h2>
<ul>${data.biosecurity.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
${advisor}
<footer>${esc(t('report.print.disclaimer'))}</footer>
</body>
</html>`;
}

/** Opens the browser's print dialog for the report, from a hidden frame so the app itself is not printed. */
export function printReport(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const cleanup = () => window.setTimeout(() => frame.remove(), 1000);
  frame.onload = () => {
    const view = frame.contentWindow;
    if (!view) return cleanup();
    view.addEventListener('afterprint', cleanup, { once: true });
    // Let the fonts settle so Devanagari is laid out before the print preview is drawn.
    void (view.document.fonts?.ready ?? Promise.resolve()).then(() => {
      view.focus();
      view.print();
    });
  };
  frame.srcdoc = html;
}
