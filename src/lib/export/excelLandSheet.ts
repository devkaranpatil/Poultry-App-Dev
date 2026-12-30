// The Land sheet of the workbook: what the land is for, the farm's year with its rent, crop profit and kept manure as
// live formulas, and the land loan. Yellow cells are the farmer's figures; an empty one is a figure not given.
import type { Worksheet } from 'exceljs';
import { translate } from '@/context/I18nContext';
import { shedLoanYears, termsFit } from '@/lib/landCost';
import { computeLoanPlan } from '@/lib/loan';
import { computePoultryReturns, defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import type { BirdType } from '@/types/poultry';
import { instalmentsInAYear, pieceLabel, priceNotGiven } from './landMoneyReport';
import type { ReportData } from './reportData';

const INR_FORMAT = '[>=10000000]"₹"##\\,##\\,##\\,##0;[>=100000]"₹"##\\,##\\,##0;"₹"#,##0';
const BRAND = 'FF1F6F4A';
const INPUT_FILL = 'FFFFF7E0';
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);

type Value = number | string | null | { formula: string; result: number | string };

export interface LandRefs {
  refs: { profit: string; net: string; payback: string; paybackWithLand: string };
  /** What the payback with the bought land says now. */
  paybackWithLand: number | string;
  /** The cells that say a rent or a price is not given: empty while it is, so that a figure emptied later is said. */
  missing: Array<{ ref: string; words: string }>;
  /** The cell of one line of the farm's year, by its label. */
  lineOf: (label: string) => string;
}

/** The rows the other sheets add under their houses: every line a yellow cell can make other than nothing. */
export function sheetAdjustments({ config, totals, landMoney }: ReportData): Array<{ label: string; revenue: number | null; profit: number }> {
  if (!landMoney) return [];
  const { cropProfitInrPerYear: crops = 0, manureKeptInrPerYear: kept = 0, rentInrPerYear: rent = 0 } = totals.land ?? {};
  return [
    ...(config.land!.uses?.some((use) => use.kind === 'crop') ? [{ label: en('land.report.cropProfit'), revenue: crops, profit: crops }] : []),
    { label: en('land.report.manureKept'), revenue: 0 - kept, profit: 0 - kept },
    ...(config.land!.parts?.some((part) => part.kind === 'lease') ? [{ label: en('land.report.rent'), revenue: null, profit: 0 - rent }] : []),
  ];
}

/** A year's money from manure, as the calculator counts it: the revenue less the revenue with manure at no price. */
function manureValue(birdType: BirdType, birds: number, assumptions: PoultryAssumptions): number {
  const revenue = (a: PoultryAssumptions) => computePoultryReturns({ birdType, flockSize: birds, projectCost: 0, assumptions: a }).annualRevenue;
  return revenue(assumptions) - revenue({ ...assumptions, manureInrPerBird: 0, manureInrPerTonne: 0 } as PoultryAssumptions);
}

function otherManure({ config, totals }: ReportData): number {
  return (config.others ?? []).reduce((sum, house) => {
    const birds = totals.kinds.find((kind) => kind.id === house.id)?.birds ?? 0;
    const assumptions = { ...defaultPoultryAssumptions(house.birdType, house.farmingModel, config.state), ...house.prices } as PoultryAssumptions;
    return sum + manureValue(house.birdType, birds, assumptions);
  }, 0);
}

/** `manure` is the open house's manure value a year, as a formula on its sheet. */
export function writeLandSheet(sheet: Worksheet, data: ReportData, from: { sales: string; running: string; financed: string; subsidy: string; manure: string }): LandRefs {
  const { totals, config, landMoney, loan } = data;
  const report = landMoney!;
  const parts = config.land!.parts ?? [];
  sheet.columns = [{ width: 46 }, { width: 90 }];
  sheet.getCell('A1').value = en('land.report.title');
  sheet.getCell('A1').font = { bold: true, size: 15, color: { argb: BRAND } };
  sheet.getCell('A2').value = 'Yellow cells are your own figures; fill an empty one and the farm’s year below recalculates.';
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
    sheet.getCell(`A${row}`).alignment = { wrapText: true, vertical: 'top' };
    if (label.length > 52) sheet.getRow(row).height = 30;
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
  /** A sentence across the sheet, fixed or worked out. */
  const note = (value: Value, length: number) => {
    row += 1;
    sheet.mergeCells(`A${row}:B${row}`);
    sheet.getCell(`A${row}`).value = value;
    sheet.getCell(`A${row}`).alignment = { wrapText: true, vertical: 'top' };
    sheet.getRow(row).height = length > 135 ? 48 : 30;
    return `Land!$A$${row}`;
  };

  words('Whose ground it is', report.sheet.tenure);
  words(en('land.uses.list'), report.sheet.uses);
  words('Water', report.sheet.water);

  head('Your figures, a year');
  const rents: string[] = [];
  const prices: string[] = [];
  const priceOf = new Map<number, string>();
  parts.forEach((part, index) => {
    if (part.kind === 'lease') rents.push(put(`Rent a year, leased ground ${index + 1}`, part.rentInrPerYear ?? null, INR_FORMAT, true));
    else {
      const cell = put(`Price, bought ground ${index + 1}`, part.priceInr ?? null, INR_FORMAT, true);
      prices.push(cell);
      priceOf.set(index, cell);
    }
  });
  const profits = (config.land!.uses ?? []).flatMap((use, index) =>
    use.kind === 'crop' ? [put(`${use.crop ? en(`land.crop.${use.crop}`) : en('land.uses.crop')}: profit a year (use ${index + 1})`, use.profitInrPerYear ?? null, INR_FORMAT, true)] : []
  );
  const share = (config.land!.manureToCropsPct ?? 0) / 100;
  const openValue = manureValue(config.birdType, data.result.flock.birds, data.assumptions);
  const openManure = put('Value of the manure a year, these sheds', { formula: from.manure, result: openValue }, INR_FORMAT);
  const manure = [openManure];
  if (config.others?.length) {
    manure.push(put('Manure value a year, other houses (as worked out; does not follow this workbook)', otherManure(data), INR_FORMAT));
  }
  const shareCell = put('Share of the manure used on your own fields', share, '0.0%', true);

  const sum = (cells: string[]) => (cells.length ? `SUM(${cells.join(',')})` : '0');
  /** Which sentence holds for the cells still empty: `say(k)` with k of them empty, else `otherwise`. */
  const whileEmpty = (cells: string[], say: (k: number) => string, otherwise: string) =>
    cells.reduce((rest, _, at) => `IF(COUNT(${cells.join(',')})=${at},"${say(cells.length - at)}",${rest})`, otherwise);

  head('The farm’s year');
  const money = totals.land;
  const rentInr = money?.rentInrPerYear ?? 0;
  const cropInr = money?.cropProfitInrPerYear ?? 0;
  const keptInr = money?.manureKeptInrPerYear ?? 0;
  const priceInr = money?.priceInr ?? 0;
  const lines = new Map<string, string>();
  const line = (label: string, formula: string, result: number | string, format = INR_FORMAT) => {
    const ref = put(label, { formula, result }, format);
    lines.set(label, ref);
    return ref;
  };
  const sales = line(en('land.report.shedSales'), from.sales, totals.returns.annualRevenue - cropInr + keptInr);
  const crops = line(en('land.report.cropProfit'), sum(profits), cropInr);
  const kept = line(en('land.report.manureKept'), `-(${manure.join('+')})*${shareCell}`, 0 - keptInr);
  const running = line(en('report.print.runningYear'), from.running, totals.returns.annualOperatingCost - rentInr);
  const rent = line(en('land.report.rent'), sum(rents), rentInr);
  const profit = line(en('report.print.profitYear'), `${sales}+${crops}+${kept}-${running}-${rent}`, totals.returns.annualProfit);
  const net = line('Net investment in the sheds', `${from.financed}-MIN(${from.subsidy},${from.financed})`, totals.returns.netInvestment);
  const payback = line(en('land.report.paybackSheds'), `IF(${profit}>0,${net}/${profit},"No payback")`, totals.returns.paybackYears ?? 'No payback', '0.0');
  const notGiven = parts.filter((part) => part.kind === 'buy' && part.priceInr === undefined).length;
  // A price not given is said, never shown as a sum of nothing.
  const price = line(
    'Price of the bought land',
    prices.length ? whileEmpty(prices, (k) => priceNotGiven(k, en), sum(prices)) : sum(prices),
    notGiven ? priceNotGiven(notGiven, en) : priceInr
  );
  const paid = `IF(${profit}>0,(${net}+${price})/${profit},"No payback")`;
  const paidNow = notGiven ? priceNotGiven(notGiven, en) : totals.returns.annualProfit > 0 ? (totals.returns.netInvestment + priceInr) / totals.returns.annualProfit : 'No payback';
  const withLand = line(en('land.report.paybackLand'), prices.length ? whileEmpty(prices, (k) => priceNotGiven(k, en), paid) : paid, paidNow, '0.0');
  data.year.cumulativeCashflow.forEach((_, year) => put(`Cumulative cash, year ${year}`, { formula: `-${net}+${profit}*${year}`, result: totals.returns.annualProfit * year - totals.returns.netInvestment }, INR_FORMAT));

  // Beside the year: what is not counted, and what a losing year means. Each goes away when it is no longer true.
  const missing: LandRefs['missing'] = [];
  const unsaid = (cells: string[], given: number, one: string, many: string) => {
    if (!cells.length) return;
    const say = (k: number) => en(k === 1 ? one : many, { n: k });
    const now = cells.length - given;
    const ref = note({ formula: whileEmpty(cells, say, '""'), result: now ? say(now) : '' }, 80);
    missing.push({ ref, words: now ? say(now) : '' });
  };
  unsaid(rents, parts.filter((part) => part.kind === 'lease' && part.rentInrPerYear !== undefined).length, 'land.report.missingRent', 'land.report.missingRents');
  unsaid(prices, prices.length - notGiven, 'land.report.missingPrice', 'land.report.missingPrices');
  if (parts.length > 0) {
    note({ formula: `IF(${profit}<=0,"${en('land.report.losing')}","")`, result: totals.returns.annualProfit <= 0 ? en('land.report.losing') : '' }, 100);
  }

  // A loan block for each bought piece with terms; its price is the yellow cell above.
  const loans = parts.flatMap((part, index) => (part.kind === 'buy' && part.loan && termsFit(part.loan) ? [{ part, index, plan: computeLoanPlan(part.priceInr ?? 0, 0, { annualRevenue: 0, annualOperatingCost: 0 }, part.loan) }] : []));
  if (loans.length > 0) {
    head(en('land.report.loan'));
    const termCells: string[] = [];
    const yearly = loans.map(({ part, index, plan }) => {
      const n = parts.length > 1 ? ` (${pieceLabel(parts, index, en).toLowerCase()})` : '';
      const { terms } = plan;
      const cost = priceOf.get(index)!;
      const sharePct = put(`Loan share${n}`, terms.loanSharePct / 100, '0.0%', true);
      const rate = put(`Interest a year${n}`, terms.interestPct / 100, '0.00%', true);
      const years = put(`Years${n}`, terms.tenureYears, '0', true);
      const often = put(`Instalments a year${n}`, plan.periodsPerYear, '0', true);
      const holiday = put(`Interest-only instalments${n}`, plan.moratoriumPeriods, '0', true);
      // Without the price or a term there is no loan to work out; a 0 would read as one that costs nothing.
      termCells.push(sharePct, rate, years, often);
      const worked = (label: string, formula: string, result: number) =>
        put(
          label,
          { formula: `IF(COUNT(${cost})=0,"${en('land.report.priceMissing')}",IF(COUNT(${sharePct},${rate},${years},${often})<4,"not given",${formula}))`, result: part.priceInr === undefined ? en('land.report.priceMissing') : result },
          INR_FORMAT
        );
      const amount = worked(`Loan amount${n}`, `${cost}*${sharePct}`, plan.loanAmount);
      worked(`Your own money for the land${n}`, `${cost}-${amount}`, (part.priceInr ?? 0) - plan.loanAmount);
      const instalment = worked(`Instalment${n}`, `IF(${amount}<=0,0,PMT(${rate}/${often},${years}*${often}-${holiday},-${amount}))`, plan.installment);
      return worked(`Instalments in a full year${n}`, `${instalment}*MIN(${often},${years}*${often}-${holiday})`, instalmentsInAYear(plan));
    });
    // The sheds' loan from the Bank loan sheet, so the sum follows a change there.
    const sheds = put('Sheds’ loan in a full year', { formula: `'Bank loan'!$B$14*MIN('Bank loan'!$B$9,'Bank loan'!$B$8*'Bank loan'!$B$9-'Bank loan'!$B$10)`, result: instalmentsInAYear(loan) }, INR_FORMAT);
    const unpriced = loans.filter(({ part }) => part.priceInr === undefined).length;
    // A loan whose terms do not go together has no block here, so no sum of them all is true.
    const termsWrong = parts.some((part) => part.kind === 'buy' && part.loan !== undefined && part.loan.loanSharePct > 0 && !termsFit(part.loan));
    const costs = loans.map(({ index }) => priceOf.get(index)!);
    put(
      en('land.report.bothLoans'),
      termsWrong ? en('land.report.bothMissing') : {
        formula: whileEmpty(costs, (k) => priceNotGiven(k, en), `IF(COUNT(${termCells.join(',')})<${termCells.length},"not given",${[sheds, ...yearly].join('+')})`),
        result: unpriced ? priceNotGiven(unpriced, en) : instalmentsInAYear(loan) + loans.reduce((all, each) => all + instalmentsInAYear(each.plan), 0),
      },
      INR_FORMAT
    );
  }

  const leases = parts.flatMap((part) => (part.kind === 'lease' && part.leaseYears !== undefined ? [part.leaseYears] : []));
  const notes = [...report.notes, ...report.sheet.warnings];
  if (notes.length > 0 || leases.length > 0) {
    head('Notes and what to check');
    for (const each of notes) note(each, each.length);
    if (leases.length > 0) {
      const years = Math.min(...leases);
      const said = en('land.report.warn.lease-shorter-than-loan-sheet', { leaseYears: years });
      note({ formula: `IF(AND('Bank loan'!$B$6>0,${years}<'Bank loan'!$B$8),"${said}","")`, result: years < (shedLoanYears(loan.terms) ?? 0) ? said : '' }, said.length);
    }
  }

  return { refs: { profit, net, payback, paybackWithLand: withLand }, paybackWithLand: paidNow, missing, lineOf: (label) => lines.get(label)! };
}
