import type { Locale } from '@/i18n/messages';
import { formatINR } from '@/lib/format';
import { PROJECTION_YEARS } from '@/lib/poultryFinance';
import { priceFieldOf, type PriceField } from '@/lib/priceSensitivity';
import { houseLines, landHeading, placedText, sizeText } from './landReport';
import { boughtPayback, breakEvenNote, farmYearLines, landAdjustments, losingWithLand, priceNotGiven, type Row } from './landMoneyReport';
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

/** ₹12,34,567 (Indian grouping); a loss is -₹18,094. */
const rupees = formatINR;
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
  table.houses { font-size: 9pt; }
  table.houses th:first-child { width: 26%; }
  table.houses th:nth-child(2) { width: 22%; }
  table.houses th { font-size: 8.5pt; }
  table.houses th, table.houses td { padding-left: 1.2mm; padding-right: 1.2mm; }
  table.houses td:first-child, table.land td { overflow-wrap: anywhere; }
  table.land td:first-child { width: 32%; color: #55645c; }
  table.long { break-inside: auto; }
  tr { break-inside: avoid; }
  /* A heading, the line under it and a table's head row go to the next page with what follows them. */
  h2 + .meta { break-after: avoid; }
  thead { break-after: avoid; }
  .note ul { margin: 1mm 0; }
  .note p { margin: 1mm 0 0; }
`;

/** The land, then every house in a row of its own, and on a farm of several the whole farm under them. */
function landHousesHtml({ whole, landReport, openName, totals }: ReportData, t: ReportTranslate, onBankPage = false, tableAlone = false): string {
  const { houses } = landReport;
  const land = tableAlone ? [] : landReport.land;
  if (houses.length === 0) return '';
  const money = (value: number | null) => (value === null ? '–' : rupees(value));
  // `name` and `sheds` are HTML, escaped by the caller.
  const row = (name: string, sheds: string, birds: number, cost: number | null, revenue: number | null, profit: number | null, kind = '') =>
    `<tr${kind}><td>${name}</td><td>${sheds}</td><td class="n">${esc(num(birds, 0))}</td><td class="n">${esc(money(cost))}</td><td class="n">${esc(money(revenue))}</td><td class="n">${esc(money(profit))}</td></tr>`;
  const head = [t('report.col.house'), t('report.col.sheds'), t('report.print.birds'), t('groups.build'), t('report.col.revenue'), t('report.print.profitYear')]
    .map((label, index) => `<th${index > 1 ? ' class="n"' : ''}>${esc(label)}</th>`)
    .join('');
  const rows = houses.map((house) => row(esc(`${house.title} (${house.bird})`), [sizeText(house), placedText(house, t)].filter(Boolean).map(esc).join(tableAlone ? ', ' : '<br>'), house.birds, house.projectCost, house.annualRevenue, house.annualProfit)).join('');
  // Rent, crop profit and kept manure belong to no house: each has its row, so that the table adds up.
  const ofLand = landAdjustments(totals, t)
    .map(({ label, revenue, profit }) => `<tr><td>${esc(label)}</td><td></td><td></td><td></td><td class="n">${revenue === null ? '' : esc(rupees(revenue))}</td><td class="n">${esc(rupees(profit))}</td></tr>`)
    .join('');
  const total = whole || totals.land ? row(esc(t('groups.whole')), '', totals.birds, totals.projectCost, totals.returns.annualRevenue, totals.returns.annualProfit, ' class="total"') : '';
  const landTable = land.length ? `<table class="land"><tbody>${land.map(([label, value]) => `<tr><td>${esc(label)}</td><td>${esc(value)}</td></tr>`).join('')}</tbody></table>` : '';
  // Devanagari marks stand above their line: without the room, a heading moved to the next page leaves them behind.
  // Alone under the land's columns, the table needs no heading, hint or room of its own: its head row says what it is.
  const heading = tableAlone ? '' : `<style>h2 { padding-top: 1.5mm; }</style>\n<h2>${esc(landHeading(landReport, Boolean(whole), t))}</h2>`;
  return `${heading}
${landTable}<table class="houses long"><thead><tr>${head}</tr></thead><tbody>${rows}${ofLand}${total}</tbody></table>
${whole && !tableAlone ? `<p class="meta">${esc(t('groups.wholeHint'))}${onBankPage ? '' : ` ${esc(t('groups.only', { bird: openName }))}`}</p>` : ''}`;
}

const landRows = (rows: Row[]) =>
  rows.length ? `<table class="land long"><tbody>${rows.map(([label, value]) => `<tr><td>${esc(label)}</td><td>${esc(value)}</td></tr>`).join('')}</tbody></table>` : '';

const list = (items: string[]) => `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`;
const block = (inner: string) => `<section>${inner}</section>`;

/** The same for the bank's one page: each part kept whole in its column, without the water sums. */
function bankLandHtml({ landMoney, landReport }: ReportData, t: ReportTranslate): string {
  if (!landMoney) return '';
  const { loan, bank } = landMoney;
  const { tenure } = bank;
  // The land, what is kept and whether the sheds fit; the planner's gaps are in the full report.
  const known = landReport.land.filter((_, i) => i === 0 || i === 2 || i === 3);
  const uses = bank.uses.length ? `<p class="meta">${esc(t('land.uses.list'))}</p>${landRows(bank.uses)}` : '';
  return [
    block(`<h2>${esc(t('land.report.title'))}</h2>${landRows([...known, ...tenure])}`),
    loan.length ? block(landRows(loan)) : '',
    uses || bank.notes.length ? block(`${uses}${bank.notes.length ? list(bank.notes) : ''}`) : '',
  ].join('');
}

/** What to check, across the page under both columns, each law named once. */
function bankWarningsHtml({ landMoney }: ReportData, t: ReportTranslate): string {
  const bank = landMoney?.bank;
  if (!bank?.warnings.length) return '';
  return `<div class="note"><strong>${esc(t('land.report.warnings'))}</strong>${list(bank.warnings)}${bank.sources.map((source) => `<p>${esc(source)}</p>`).join('')}</div>`;
}

/** Leased and bought ground, the land loan, the uses beside the sheds, water, and what to check. */
function landMoneyHtml({ landMoney }: ReportData, t: ReportTranslate): string {
  if (!landMoney) return '';
  const { tenure, loan, warnings } = landMoney;
  const { uses, notes } = landMoney;
  const water = landMoney.water;
  return `
<h2>${esc(t('land.report.title'))}</h2>
${landRows(tenure)}${landRows(loan)}${uses.length ? `<p class="meta">${esc(t('land.uses.list'))}</p>${landRows(uses)}` : ''}${landRows(water)}
${notes.length ? list(notes) : ''}${warnings.length ? `<div class="note"><strong>${esc(t('land.report.warnings'))}</strong>${list(warnings)}</div>` : ''}`;
}

/** The farm's year when the land has money, line by line, and what a losing year means for more land. */
function yearRows({ totals }: ReportData, t: ReportTranslate): Array<[string, string]> {
  return farmYearLines(totals, t).map(([label, value]) => [label, rupees(value)]);
}

const paybackSaid = (years: number | null, t: ReportTranslate) => (years === null ? t('report.print.noPayback') : t('report.print.years', { n: num(years) }));

/** The payback with the bought land as its own row; nothing when no land is bought. */
function boughtRows({ config, totals }: ReportData, t: ReportTranslate): Array<[string, string]> {
  const bought = boughtPayback(config, totals);
  if (!bought) return [];
  return [[t('land.report.paybackLand'), 'years' in bought ? paybackSaid(bought.years, t) : priceNotGiven(bought.missing, t)]];
}

/** Payback told twice when land is bought: without the land and with it. */
function paybackRows(data: ReportData, t: ReportTranslate): Array<[string, string]> {
  return [[paybackTile(data, t), paybackSaid(data.totals.returns.paybackYears, t)], ...boughtRows(data, t)];
}

/** A rent or price that is not given, beside a year, a payback or a loan's cover. */
const missingHtml = ({ missing }: ReportData) => (missing.length ? `<p class="note">${missing.map(esc).join('<br>')}</p>` : '');

/** The first page's payback leaves the price of bought land out, and says so. */
const paybackTile = ({ config, totals }: ReportData, t: ReportTranslate) => t(boughtPayback(config, totals) ? 'land.report.paybackSheds' : 'report.print.payback');

const losingNote = ({ totals, config }: ReportData, t: ReportTranslate) => (losingWithLand(config, totals) ? `<p class="note">${esc(t('land.report.losing'))}</p>` : '');

/** Houses kept tighter than the official figure, told in words at the top of the page. */
function tightHtml({ landReport }: ReportData, t: ReportTranslate): string {
  if (landReport.warnings.length === 0) return '';
  return `<div class="note"><strong>${esc(t('report.tight.title'))}</strong><ul>${landReport.warnings.map((each) => `<li>${esc(each)}</li>`).join('')}</ul><p>${esc(t('report.tight.effect'))}</p></div>`;
}

export function renderReportHtml(data: ReportData, { t, locale }: { t: ReportTranslate; locale: Locale }): string {
  const { config, result, year, loan, labels, totals } = data;
  const date = data.generatedAt.toLocaleDateString(`${locale}-IN`, { day: 'numeric', month: 'long', year: 'numeric' });
  const paybackOf = (years: number | null) => (years === null ? t('report.print.noPayback') : t('report.print.years', { n: num(years) }));
  const payback = paybackOf(year.paybackYears);

  const keys = [
    [t('report.print.capitalCost'), rupees(totals.capitalCost)],
    [t('report.print.birds'), num(totals.birds, 0)],
    [t('report.print.profitYear'), rupees(totals.returns.annualProfit)],
    [paybackTile(data, t), paybackOf(totals.returns.paybackYears)],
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
    ...(totals.land
      ? yearRows(data, t)
      : ([
          [t('report.print.revenueYear'), rupees(year.annualRevenue)],
          [t('report.print.runningYear'), rupees(year.annualOperatingCost)],
          [t('report.print.profitYear'), rupees(year.annualProfit)],
        ] as Array<[string, string]>)),
    [t('report.print.subsidy'), rupees(year.subsidyAmount)],
    [t('report.print.netInvestment'), rupees(year.netInvestment)],
    [t('report.print.roi', { years: PROJECTION_YEARS }), year.roi === null ? '–' : `${num(year.roi * 100)}%`],
    // With no money from the land this table is the open house's; the row for bought land can only say what is missing.
    ...(totals.land ? paybackRows(data, t) : ([[t('report.print.payback'), payback], ...boughtRows(data, t)] as Array<[string, string]>)),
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
${missingHtml(data)}${losingNote(data, t)}${tightHtml(data, t)}${landHousesHtml(data, t)}${landMoneyHtml(data, t)}
<h2>${esc(t('report.print.shed'))}</h2>
${shed}
<h2>${esc(t('report.print.capitalCost'))}</h2>
<p class="meta">${esc(t('report.print.nabardNote'))}</p>
${capital}
${working}
<h2>${esc(t('report.print.returns'))}</h2>
<p class="meta">${esc(t('report.print.estimateNote', { years: PROJECTION_YEARS }))}${totals.land ? ` ${esc(t('land.report.wholeYear'))}` : ''}</p>
${returns}${missingHtml(data)}
<h2>${esc(t('report.print.loan'))}</h2>
${loanTable}${missingHtml(data)}
${siting ? `<h2>${esc(t('report.print.siting'))}</h2>${siting}` : ''}
<h2>${esc(t('report.print.biosecurity'))}</h2>
<ul>${data.biosecurity.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
${advisor}
<footer>${esc(t('report.print.disclaimer'))}</footer>
</body>
</html>`;
}

const PRICE_KEY: Record<PriceField, string> = { saleInrPerKg: 'returns.perKg', growingChargeInrPerKg: 'returns.perKgCharge', eggInr: 'returns.perEgg' };

/** Fits the summary on one A4 page: smaller type and spacing than the full report. */
const ONE_PAGE_STYLE = `
  @page { size: A4; margin: 12mm; }
  body { font-size: 10pt; line-height: 1.35; }
  h1 { font-size: 16pt; }
  h2 { font-size: 11pt; margin: 4mm 0 1mm; }
  .keys { margin-top: 3mm; }
  th, td { padding: 1mm 2mm; }
  ul { margin: 0; }
  footer { margin-top: 4mm; }
`;

/**
 * With leased, bought or used ground there is twice as much to say on the same one page: two columns and closer lines,
 * the type still 9 pt.
 */
const LAND_PAGE_STYLE = `
  @page { size: A4; margin: 8mm; }
  body { font-size: 9pt; line-height: 1.25; }
  h1 { font-size: 14pt; margin-bottom: 1mm; }
  h2 { font-size: 10pt; margin: 2mm 0 0.5mm; padding-top: 0.5mm; }
  p { margin: 1mm 0; }
  .meta { font-size: 8.5pt; }
  .keys { margin-top: 2mm; gap: 2mm; }
  .key { padding: 1.2mm 2mm; }
  .key b { font-size: 11pt; }
  .key span { font-size: 8pt; }
  .note { font-size: 8.5pt; margin: 1.5mm 0; padding: 1mm 2mm; }
  .cols { columns: 2; column-gap: 6mm; margin-top: 1mm; }
  .cols section { break-inside: avoid; }
  th, td { padding: 0.45mm 1mm; }
  table { margin: 0 0 1mm; }
  table.land td:first-child { width: 40%; }
  table.houses, table.houses th { font-size: 8pt; }
  ul { padding-left: 4mm; }
  footer { margin-top: 2mm; font-size: 8pt; }
`;

/**
 * Item 14 of docs/next-steps.md: the one page a bank officer reads first. Cost, own share and loan, the scheme,
 * the year's earnings, repayment and debt cover, and the risks that can be stated without a simulation: how far the
 * price may fall before a loss, the siting rules not yet confirmed and the heat-stress months.
 */
export function renderBankSummaryHtml(data: ReportData, { t, locale }: { t: ReportTranslate; locale: Locale }): string {
  const { config, result, financials, loan, labels, assumptions, totals } = data;
  const date = data.generatedAt.toLocaleDateString(`${locale}-IN`, { day: 'numeric', month: 'long', year: 'numeric' });
  const payback = totals.returns.paybackYears === null ? t('report.print.noPayback') : t('report.print.years', { n: num(totals.returns.paybackYears) });

  const keys = [
    [t('bank.projectCost'), rupees(totals.projectCost)],
    [t('report.print.loanAmount'), rupees(loan.loanAmount)],
    [t('report.print.profitYear'), rupees(totals.returns.annualProfit)],
    [paybackTile(data, t), payback],
  ]
    .map(([label, value]) => `<div class="key"><span>${esc(label)}</span><b>${esc(value)}</b></div>`)
    .join('');

  const best = result.schemes.noneApplies
    ? null
    : [...result.schemes.schemes].filter((scheme) => scheme.status !== 'not-eligible').sort((a, b) => b.amountInr - a.amountInr)[0] ?? null;
  const scheme = best
    ? t(best.status === 'eligible' ? 'bank.schemeEligible' : 'bank.schemeCheck', { name: best.name, amount: rupees(best.amountInr) })
    : t('bank.noScheme');

  const finance = table([
    [t('report.print.capitalCost'), rupees(totals.capitalCost)],
    [t('report.print.workingTotal'), rupees(totals.projectCost - totals.capitalCost)],
    [t('bank.projectCost'), rupees(totals.projectCost)],
    [t('bank.ownShare'), rupees(loan.margin)],
    [t('report.print.loanAmount'), rupees(loan.loanAmount)],
  ]);
  // Its own line, not a table cell: a scheme's full name is long, and the figures' column does not wrap.
  const schemeLine = `<p><b>${esc(t('bank.scheme'))}:</b> ${esc(scheme)}</p>`;

  // On a farm of several houses a price is that of the open one.
  const ofBird = data.whole ? ` (${data.openName})` : '';
  const field = priceFieldOf(financials, assumptions);
  const planPrice = Number((assumptions as unknown as Record<string, number>)[field]);
  const priceText = (value: number) => t(PRICE_KEY[field], { price: num(value, 2) });
  const breakEven = data.breakEven.price;
  const leftOut = breakEvenNote(totals, data.breakEven.landCounted, t);
  const landOut = leftOut ? ` (${leftOut})` : '';
  const earnings = table([
    ...(totals.land
      ? yearRows(data, t)
      : ([
          [t('report.print.revenueYear'), rupees(totals.returns.annualRevenue)],
          [t('report.print.runningYear'), rupees(totals.returns.annualOperatingCost)],
          [t('report.print.profitYear'), rupees(totals.returns.annualProfit)],
        ] as Array<[string, string]>)),
    [`${t('bank.planPrice')}${ofBird}`, Number.isFinite(planPrice) ? priceText(planPrice) : '–'],
    [`${t('bank.breakEven')}${ofBird}${landOut}`, breakEven === null ? '–' : priceText(breakEven)],
    ...paybackRows(data, t),
  ]);

  const repayment = table([
    [t('report.print.instalment'), rupees(loan.installment)],
    [t('report.print.totalInterest'), rupees(loan.totalInterest)],
    [t('report.print.dscr'), loan.minDscr === null ? '–' : `${num(loan.minDscr, 2)} / ${num(loan.avgDscr ?? 0, 2)}`],
  ]);

  const risks: string[] = [];
  if ((totals.land || config.land?.parts?.length) && totals.returns.annualProfit <= 0) {
    // No room for the price to fall is told on a farm whose year, with its land, already loses.
    risks.push(t('land.report.losingFarm'));
  } else if (breakEven !== null && Number.isFinite(planPrice) && planPrice > 0) {
    risks.push(
      (breakEven < planPrice
        ? `${t('bank.headroom', { pct: num(((planPrice - breakEven) / planPrice) * 100, 0) })}${ofBird}`
        : `${t('bank.lossAtPrice', { price: priceText(breakEven) })}${ofBird}`) + landOut
    );
  }
  const open = data.siting.filter((rule) => !rule.ticked).length;
  if (data.siting.length) risks.push(open ? t('bank.sitingOpen', { n: open }) : t('bank.sitingDone'));
  const heat = result.climate.heatStress?.severeMonths ?? [];
  risks.push(heat.length ? t('bank.heat', { months: heat.join(', ') }) : t('bank.noHeat'));

  const review = locale === 'en' ? '' : `<p class="note">${esc(t('report.print.reviewPending'))}</p>`;
  // What the cost below is for: one house as it is, or the whole farm's birds and then each house.
  const about = data.whole
    ? [`<strong>${esc(`${t('groups.whole')}: ${t('land.screen.birds', { n: num(totals.birds, 0) })}`)}</strong>`, ...houseLines(config, data.landReport, t).map(esc)].join('<br>')
    : esc(`${labels.bird}: ${num(result.flock.birds, 0)} · ${labels.housing} · ${num(config.length)} m × ${num(config.width)} m · ${labels.farmingModel}`);

  const parts = [
    `<h2>${esc(t('bank.finance'))}</h2>
${finance}
${schemeLine}`,
    `<h2>${esc(t('bank.earnings'))}</h2>
<p class="meta">${esc(t('report.print.estimateNote', { years: PROJECTION_YEARS }))}</p>
${earnings}${missingHtml(data)}`,
    `<h2>${esc(t('report.print.loan'))}</h2>
${repayment}${missingHtml(data)}`,
    `<h2>${esc(t('bank.risk'))}</h2>
<ul>${risks.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`,
  ];
  // A farm with nothing on its land but its size keeps the page as it was.
  const land = data.landMoney !== null;
  // One unnamed house says nothing in a table that the figures above do not.
  const listed = data.whole || data.landReport.houses.some((house) => house.named);
  const sections = land
    ? `<div class="cols">${parts.map(block).join('')}${bankLandHtml(data, t)}</div>
${bankWarningsHtml(data, t)}${listed ? landHousesHtml(data, t, true, true) : ''}`
    : `${parts.join('\n')}${data.landReport.houses.length ? `\n${landHousesHtml(data, t, true)}` : ''}`;

  return `<!doctype html>
<html lang="${esc(locale)}">
<head>
<meta charset="utf-8">
<title>${esc(t('bank.title'))}${data.location ? ` – ${esc(data.location)}` : ''}</title>
<style>${STYLE}${ONE_PAGE_STYLE}${land ? LAND_PAGE_STYLE : ''}</style>
</head>
<body>
<h1>${esc(t('bank.title'))}</h1>
<p class="meta">${esc(data.title)} · ${esc(data.location || t('report.print.noLocation'))} · ${esc(date)}</p>
<p class="meta">${about}</p>
${review}
<div class="keys">${keys}</div>
${missingHtml(data)}${losingNote(data, t)}${tightHtml(data, t)}
${sections}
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
