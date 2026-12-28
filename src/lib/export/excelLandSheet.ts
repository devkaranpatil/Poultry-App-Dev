// The Land sheet of the workbook: what the land is for, the farm's year with its rent, crop profit and kept manure as
// live formulas, and the land loan. Yellow cells are the farmer's figures.
import type { Worksheet } from 'exceljs';
import { translate } from '@/context/I18nContext';
import { instalmentsInAYear, landLoans } from './landMoneyReport';
import type { ReportData } from './reportData';

const INR_FORMAT = '[>=10000000]"₹"##\\,##\\,##\\,##0;[>=100000]"₹"##\\,##\\,##0;"₹"#,##0';
const BRAND = 'FF1F6F4A';
const INPUT_FILL = 'FFFFF7E0';
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);

type Value = number | string | { formula: string; result: number | string };

export interface LandRefs {
  refs: { profit: string; net: string; payback: string; paybackWithLand: string };
  /** The cell of one line of the farm's year, by its label. */
  lineOf: (label: string) => string;
}

export function writeLandSheet(sheet: Worksheet, data: ReportData, from: { sales: string; running: string; financed: string; subsidy: string }): LandRefs {
  const { totals, config, landMoney, loan } = data;
  const report = landMoney!;
  sheet.columns = [{ width: 46 }, { width: 90 }];
  sheet.getCell('A1').value = en('land.report.title');
  sheet.getCell('A1').font = { bold: true, size: 15, color: { argb: BRAND } };
  sheet.getCell('A2').value = 'Yellow cells are your own figures; the farm’s year below recalculates.';
  sheet.getCell('A2').font = { italic: true };
  let row = 3;

  const head = (title: string) => {
    row += 2;
    const at = sheet.getRow(row);
    at.values = [title];
    at.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    [1, 2].forEach((column) => (at.getCell(column).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } }));
  };
  /** Writes a row and returns its cell as other sheets name it. */
  const put = (label: string, value: Value, format?: string, input = false) => {
    row += 1;
    sheet.getCell(`A${row}`).value = label;
    sheet.getCell(`A${row}`).alignment = { vertical: 'top' };
    const cell = sheet.getCell(`B${row}`);
    cell.value = value;
    cell.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    if (format) cell.numFmt = format;
    if (input) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INPUT_FILL } };
    return `Land!$B$${row}`;
  };
  const words = (title: string, rows: Array<[string, string]>) => {
    if (rows.length === 0) return;
    head(title);
    rows.forEach(([label, value]) => put(label, value));
  };

  words('Whose ground it is', report.tenure);
  words(en('land.uses.list'), report.uses);
  words('Water and manure', report.water);

  const lines = new Map<string, string>();
  const refs = { profit: '', net: '', payback: '', paybackWithLand: '' };
  const money = totals.land;
  if (money) {
    head('Your figures, a year');
    const parts = config.land!.parts ?? [];
    const rents = parts.flatMap((part, index) => (part.kind === 'lease' ? [put(`Rent a year, leased ground ${index + 1}`, part.rentInrPerYear ?? '-', INR_FORMAT, true)] : []));
    const prices = parts.flatMap((part, index) => (part.kind === 'buy' ? [put(`Price, bought ground ${index + 1}`, part.priceInr ?? '-', INR_FORMAT, true)] : []));
    const profits = (config.land!.uses ?? []).flatMap((use, index) =>
      use.kind === 'crop' ? [put(`${use.crop ? en(`land.crop.${use.crop}`) : en('land.uses.crop')}: profit a year (use ${index + 1})`, use.profitInrPerYear ?? '-', INR_FORMAT, true)] : []
    );
    const share = (config.land!.manureToCropsPct ?? 0) / 100;
    const manureAll = put('Value of all the manure a year', share > 0 ? money.manureKeptInrPerYear / share : 0, INR_FORMAT);
    const shareCell = put('Share of the manure used on your own fields', share, '0.0%', true);

    head('The farm’s year');
    const line = (label: string, formula: string, result: number | string, format = INR_FORMAT) => {
      const ref = put(label, { formula, result }, format);
      lines.set(label, ref);
      return ref;
    };
    const sum = (cells: string[]) => (cells.length ? `SUM(${cells.join(',')})` : '0');
    const sales = line(en('report.print.revenueYear'), from.sales, totals.returns.annualRevenue - money.cropProfitInrPerYear + money.manureKeptInrPerYear);
    const crops = line(en('land.report.cropProfit'), sum(profits), money.cropProfitInrPerYear);
    const kept = line(en('land.report.manureKept'), `-${manureAll}*${shareCell}`, -money.manureKeptInrPerYear);
    const running = line(en('report.print.runningYear'), from.running, totals.returns.annualOperatingCost - money.rentInrPerYear);
    const rent = line(en('land.report.rent'), sum(rents), money.rentInrPerYear);
    refs.profit = line(en('report.print.profitYear'), `${sales}+${crops}+${kept}-${running}-${rent}`, totals.returns.annualProfit);
    refs.net = line('Net investment in the sheds', `${from.financed}-MIN(${from.subsidy},${from.financed})`, totals.returns.netInvestment);
    refs.payback = line(en('land.report.paybackSheds'), `IF(${refs.profit}>0,${refs.net}/${refs.profit},"No payback")`, totals.returns.paybackYears ?? 'No payback', '0.0');
    const price = line('Price of the bought land', sum(prices), money.priceInr);
    refs.paybackWithLand = line(en('land.report.paybackLand'), `IF(${refs.profit}>0,(${refs.net}+${price})/${refs.profit},"No payback")`, money.paybackYearsWithLand ?? 'No payback', '0.0');
    data.year.cumulativeCashflow.forEach((value, year) => put(`Cumulative cash, year ${year}`, { formula: `-${refs.net}+${refs.profit}*${year}`, result: value }, INR_FORMAT));
  }

  const loans = landLoans(config);
  if (loans.length > 0) {
    head(en('land.report.loan'));
    const yearly = loans.map(({ part, plan }, index) => {
      const n = loans.length > 1 ? ` ${index + 1}` : '';
      const { terms } = plan;
      const price = put(`Price of the land${n}`, part.priceInr!, INR_FORMAT, true);
      const sharePct = put(`Loan share${n}`, terms.loanSharePct / 100, '0.0%', true);
      const rate = put(`Interest a year${n}`, terms.interestPct / 100, '0.00%', true);
      const years = put(`Years${n}`, terms.tenureYears, '0', true);
      const often = put(`Instalments a year${n}`, plan.periodsPerYear, '0', true);
      const holiday = put(`Interest-only instalments${n}`, plan.moratoriumPeriods, '0', true);
      const amount = put(`Loan amount${n}`, { formula: `${price}*${sharePct}`, result: plan.loanAmount }, INR_FORMAT);
      put(`Your own money for the land${n}`, { formula: `${price}-${amount}`, result: plan.margin }, INR_FORMAT);
      const instalment = put(`Instalment${n}`, { formula: `IF(${amount}<=0,0,PMT(${rate}/${often},${years}*${often}-${holiday},-${amount}))`, result: plan.installment }, INR_FORMAT);
      return put(`Instalments in a full year${n}`, { formula: `${instalment}*MIN(${often},${years}*${often}-${holiday})`, result: instalmentsInAYear(plan) }, INR_FORMAT);
    });
    // The sheds' loan from the Bank loan sheet, so the sum follows a change there.
    const sheds = put('Sheds’ loan in a full year', { formula: `'Bank loan'!$B$14*MIN('Bank loan'!$B$9,'Bank loan'!$B$8*'Bank loan'!$B$9-'Bank loan'!$B$10)`, result: instalmentsInAYear(loan) }, INR_FORMAT);
    put(en('land.report.bothLoans'), { formula: [sheds, ...yearly].join('+'), result: instalmentsInAYear(loan) + loans.reduce((all, each) => all + instalmentsInAYear(each.plan), 0) }, INR_FORMAT);
  }

  const notes = [...report.notes, ...report.warnings];
  if (notes.length > 0) {
    head('Notes and what to check');
    for (const note of notes) {
      put(note, '');
      sheet.mergeCells(`A${row}:B${row}`);
      sheet.getCell(`A${row}`).alignment = { wrapText: true, vertical: 'top' };
      sheet.getRow(row).height = note.length > 135 ? 48 : 30;
    }
  }

  return { refs, lineOf: (label) => lines.get(label)! };
}
