import type { Workbook, Worksheet } from 'exceljs';
import { PROJECTION_YEARS, RUNNING_COST_CYCLE_DAYS } from '@/lib/poultryFinance';
import { translate } from '@/context/I18nContext';
import { landHeading, shedsText } from './landReport';
import { sheetAdjustments, writeLandSheet } from './excelLandSheet';
import { downloadBlob, reportFileName, type ReportData } from './reportData';
import { APP_NAME } from '@/config/app';

/** Indian digit grouping (₹1,23,45,678) — Excel has no built-in lakh format. */
const INR_FORMAT = '[>=10000000]"₹"##\\,##\\,##\\,##0;[>=100000]"₹"##\\,##\\,##0;"₹"#,##0';
const PCT_FORMAT = '0.0%';
const NUMBER_FORMAT = '#,##0';
const DECIMAL_FORMAT = '#,##0.00';
const BRAND = 'FF1F6F4A';
const BRAND_SOFT = 'FFE8F3ED';
const INPUT_FILL = 'FFFFF7E0';
const MUTED = 'FF68726D';

type Cell = number | string | { formula: string; result: number | string };

function styleHeaderRow(sheet: Worksheet, rowNumber: number) {
  const row = sheet.getRow(rowNumber);
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } };
    cell.alignment = { vertical: 'middle' };
  });
}

function sheetTitle(sheet: Worksheet, title: string, subtitle?: string) {
  sheet.getCell('A1').value = title;
  sheet.getCell('A1').font = { bold: true, size: 15, color: { argb: BRAND } };
  if (subtitle) {
    sheet.getCell('A2').value = subtitle;
    sheet.getCell('A2').font = { italic: true, color: { argb: MUTED } };
  }
}

/** Writes label / value rows from `startRow`; inputs are yellow. Returns the row of each key. */
function writeRows(sheet: Worksheet, startRow: number, rows: Array<{ key: string; label: string; value: Cell; format?: string; input?: boolean }>) {
  const at: Record<string, number> = {};
  rows.forEach((row, index) => {
    const r = startRow + index;
    at[row.key] = r;
    sheet.getCell(`A${r}`).value = row.label;
    const cell = sheet.getCell(`B${r}`);
    cell.value = row.value;
    if (row.format) cell.numFmt = row.format;
    if (row.input) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INPUT_FILL } };
  });
  return at;
}

/** Builds the workbook in memory (no download), so it can be tested. */
export async function buildExcelWorkbook(data: ReportData): Promise<Workbook> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = APP_NAME;
  workbook.created = data.generatedAt;

  const { config, labels, result, financials } = data;
  const a = data.assumptions as unknown as Record<string, number>;
  const layer = financials.product === 'eggs';
  const contract = config.farmingModel === 'contract';
  const birds = result.flock.birds;

  // Sheets are created up front so they appear in this order.
  const summary = workbook.addWorksheet('Summary', { properties: { tabColor: { argb: BRAND } } });
  const shedSheet = workbook.addWorksheet('Shed');
  const costSheet = workbook.addWorksheet('Cost');
  const sectionSheet = workbook.addWorksheet('By section');
  const returns = workbook.addWorksheet('Production & returns');
  const wholeSheet = data.whole ? workbook.addWorksheet('Whole farm') : null;
  const { landReport } = data;
  const houseSheet = landReport.houses.length > 0 ? workbook.addWorksheet('Land and houses') : null;
  const landSheet = data.landMoney ? workbook.addWorksheet('Land') : null;
  const loanSheet = workbook.addWorksheet('Bank loan');
  const compliance = workbook.addWorksheet('Schemes & compliance');
  const climate = workbook.addWorksheet('Climate');

  /* -------------------------------- Cost ------------------------------- */
  sheetTitle(costSheet, 'Capital cost and the first batch', 'Edit amounts in column B; the totals recalculate.');
  costSheet.columns = [{ width: 40 }, { width: 18 }, { width: 10 }];
  costSheet.getRow(4).values = ['Item', 'Amount', 'Share'];
  styleHeaderRow(costSheet, 4);
  const firstItemRow = 5;
  const lastItemRow = firstItemRow + data.costItems.length - 1;
  const capitalRow = lastItemRow + 1;
  data.costItems.forEach((item, index) => {
    const r = firstItemRow + index;
    costSheet.getCell(`A${r}`).value = item.label;
    costSheet.getCell(`B${r}`).value = item.amount;
    costSheet.getCell(`B${r}`).numFmt = INR_FORMAT;
    costSheet.getCell(`C${r}`).value = { formula: `IF($B$${capitalRow}=0,0,B${r}/$B$${capitalRow})`, result: item.share };
    costSheet.getCell(`C${r}`).numFmt = PCT_FORMAT;
  });
  costSheet.getCell(`A${capitalRow}`).value = 'Capital cost';
  costSheet.getCell(`B${capitalRow}`).value = { formula: `SUM(B${firstItemRow}:B${lastItemRow})`, result: result.cost.capitalCost };
  const wcHead = capitalRow + 2;
  costSheet.getRow(wcHead).values = ['First batch (working capital)', 'Amount'];
  styleHeaderRow(costSheet, wcHead);
  const firstWcRow = wcHead + 1;
  data.workingItems.forEach((item, index) => {
    const r = firstWcRow + index;
    costSheet.getCell(`A${r}`).value = item.label;
    costSheet.getCell(`B${r}`).value = item.amount;
    costSheet.getCell(`B${r}`).numFmt = INR_FORMAT;
  });
  const lastWcRow = firstWcRow + Math.max(data.workingItems.length, 1) - 1;
  const wcRow = lastWcRow + 1;
  const projectRow = wcRow + 1;
  costSheet.getCell(`A${wcRow}`).value = 'Working capital';
  costSheet.getCell(`B${wcRow}`).value = { formula: `SUM(B${firstWcRow}:B${lastWcRow})`, result: result.cost.workingCapital.total };
  costSheet.getCell(`A${projectRow}`).value = 'Project cost (capital + first batch)';
  costSheet.getCell(`B${projectRow}`).value = { formula: `B${capitalRow}+B${wcRow}`, result: result.cost.projectCost };
  [capitalRow, wcRow, projectRow].forEach((r) => {
    costSheet.getCell(`B${r}`).numFmt = INR_FORMAT;
    costSheet.getRow(r).font = { bold: true };
  });
  costSheet.getRow(projectRow).eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_SOFT } };
  });
  if (result.nabard) {
    const n = result.nabard;
    costSheet.getCell(`A${projectRow + 2}`).value = `NABARD unit cost (${n.state} ${n.year}) for this flock`;
    costSheet.getCell(`B${projectRow + 2}`).value = n.normCostInr;
    costSheet.getCell(`B${projectRow + 2}`).numFmt = INR_FORMAT;
    costSheet.getCell(`A${projectRow + 3}`).value =
      `${n.source.document}: ${n.system}, ` +
      (n.perBirdNorm ? `Rs ${n.unitCostInr} a bird` : `${n.unitBirds} birds for Rs ${n.unitCostInr}`) +
      (n.capitalOnly ? '. A contract unit: compare it with the capital cost.' : '') +
      (n.otherState ? `. No units for this state yet; ${n.state}'s are used.` : '');
    costSheet.getCell(`A${projectRow + 3}`).font = { italic: true, color: { argb: MUTED } };
  }
  /* ------------------------------ By section ------------------------------ */
  // The project cost split the way the app's farm sections show it. Each section sums its lines; the total sums the
  // sections and is checked against the Cost sheet, so a change on either sheet that breaks the match shows "No".
  sheetTitle(sectionSheet, 'Cost by farm section', 'The same project cost as the Cost sheet, split by the sections of the farm.');
  sectionSheet.columns = [{ width: 44 }, { width: 18 }];
  sectionSheet.getRow(4).values = ['Section and item', 'Amount'];
  styleHeaderRow(sectionSheet, 4);
  let sectionRowNo = 5;
  const sectionHeaderRows: number[] = [];
  for (const section of data.sectionItems) {
    const headerRow = sectionRowNo;
    const firstLine = headerRow + 1;
    const lastLine = headerRow + section.lines.length;
    sectionSheet.getCell(`A${headerRow}`).value = section.title;
    sectionSheet.getCell(`B${headerRow}`).value = { formula: `SUM(B${firstLine}:B${lastLine})`, result: section.total };
    sectionSheet.getCell(`B${headerRow}`).numFmt = INR_FORMAT;
    sectionSheet.getRow(headerRow).font = { bold: true };
    section.lines.forEach((line, i) => {
      sectionSheet.getCell(`A${firstLine + i}`).value = `    ${line.label}`;
      sectionSheet.getCell(`B${firstLine + i}`).value = line.amount;
      sectionSheet.getCell(`B${firstLine + i}`).numFmt = INR_FORMAT;
    });
    sectionHeaderRows.push(headerRow);
    sectionRowNo = lastLine + 1;
  }
  const sectionTotalRow = sectionRowNo;
  sectionSheet.getCell(`A${sectionTotalRow}`).value = 'Project cost (capital + first batch)';
  sectionSheet.getCell(`B${sectionTotalRow}`).value = {
    formula: sectionHeaderRows.length > 0 ? sectionHeaderRows.map((r) => `B${r}`).join('+') : '0',
    result: data.sectionTotal,
  };
  sectionSheet.getCell(`B${sectionTotalRow}`).numFmt = INR_FORMAT;
  sectionSheet.getRow(sectionTotalRow).font = { bold: true };
  sectionSheet.getRow(sectionTotalRow).eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_SOFT } };
  });
  sectionSheet.getCell(`A${sectionTotalRow + 1}`).value = 'Matches the Cost sheet';
  sectionSheet.getCell(`B${sectionTotalRow + 1}`).value = {
    formula: `IF(B${sectionTotalRow}=Cost!B${projectRow},"Yes","No")`,
    result: data.sectionTotal === result.cost.projectCost ? 'Yes' : 'No',
  };
  sectionSheet.getCell(`A${sectionTotalRow + 1}`).font = { italic: true, color: { argb: MUTED } };

  const financedRef = `Cost!$B$${contract ? capitalRow : projectRow}`;

  /* -------------------------- Production & returns -------------------------- */
  // The same arithmetic as src/lib/poultryFinance.ts, as live formulas: change a yellow cell and everything follows.
  // With money from the land, this sheet is the open house's year and the Land sheet the farm's.
  const ofLand = data.landMoney ? ' (these sheds, without land)' : '';
  // Where the farm's year stands in the same workbook, the sheds' revenue is called their sales.
  const revenueWord = data.landMoney ? 'Sheds’ sales a year' : 'Revenue a year';
  sheetTitle(returns, 'Production and returns', `Yellow cells are assumptions; change them to model other scenarios.${ofLand ? ' Rent, crops and kept manure are on the Land sheet.' : ''}`);
  returns.columns = [{ width: 40 }, { width: 18 }, { width: 4 }, { width: 10 }, { width: 22 }];
  returns.getRow(4).values = ['Assumption', 'Value'];
  styleHeaderRow(returns, 4);
  const base = [
    { key: 'birds', label: 'Birds housed', value: birds, format: NUMBER_FORMAT, input: true },
    { key: 'financed', label: contract ? 'Financed cost (shed only, contract)' : 'Financed cost (capital + first batch)', value: { formula: financedRef, result: financials.capitalCost }, format: INR_FORMAT },
    { key: 'subsidy', label: 'Subsidy counted', value: a.subsidyInr, format: INR_FORMAT, input: true },
  ];
  let inp: Record<string, number>;
  let out: Record<string, number>;
  const ref = (key: string) => `$B$${inp[key] ?? out[key]}`;
  if (layer) {
    inp = writeRows(returns, 5, [
      ...base,
      { key: 'growerWeeks', label: 'Grower weeks', value: a.growerWeeks, format: NUMBER_FORMAT, input: true },
      { key: 'layingWeeks', label: 'Laying weeks', value: a.layingWeeks, format: NUMBER_FORMAT, input: true },
      { key: 'cleaningDays', label: 'Cleaning days', value: a.cleaningDays, format: NUMBER_FORMAT, input: true },
      { key: 'chicksPerHen', label: 'Chicks bought per hen housed', value: a.chicksPerLayerHoused, format: DECIMAL_FORMAT, input: true },
      { key: 'mortality', label: 'Laying mortality', value: a.layingMortalityPct / 100, format: PCT_FORMAT, input: true },
      { key: 'eggsPerHen', label: 'Eggs a hen', value: a.eggsPerHen, format: NUMBER_FORMAT, input: true },
      { key: 'growerFeed', label: 'Grower feed a chick (kg)', value: a.growerFeedKgPerBird, format: DECIMAL_FORMAT, input: true },
      { key: 'layingFeed', label: 'Laying feed a hen (kg)', value: a.layingFeedKgPerBird, format: DECIMAL_FORMAT, input: true },
      { key: 'growerManure', label: 'Manure a chick a week (kg)', value: a.growerManureKgPerWeek, format: DECIMAL_FORMAT, input: true },
      { key: 'layerManure', label: 'Manure a hen a week (kg)', value: a.layerManureKgPerWeek, format: DECIMAL_FORMAT, input: true },
      { key: 'chick', label: 'Chick price (₹)', value: a.chickInr, format: INR_FORMAT, input: true },
      { key: 'feed', label: 'Feed price (₹/kg)', value: a.feedInrPerKg, format: DECIMAL_FORMAT, input: true },
      { key: 'vaccine', label: 'Vaccines and medicines a hen (₹)', value: a.vaccineInrPerBird, format: DECIMAL_FORMAT, input: true },
      { key: 'insurance', label: 'Bird insurance (share of chick cost)', value: a.insurancePctOfChickCost / 100, format: PCT_FORMAT, input: true },
      { key: 'labour', label: 'Labour a month (₹)', value: a.labourInrPerMonth, format: INR_FORMAT, input: true },
      { key: 'perWorker', label: 'Birds a worker', value: a.labourBirdsPerWorker, format: NUMBER_FORMAT, input: true },
      { key: 'other', label: `Litter, power and other costs a hen per ${RUNNING_COST_CYCLE_DAYS} days (₹)`, value: a.otherCostInrPerBird, format: DECIMAL_FORMAT, input: true },
      { key: 'egg', label: 'Egg price (₹)', value: a.eggInr, format: DECIMAL_FORMAT, input: true },
      { key: 'cull', label: 'Culled hen price (₹)', value: a.culledBirdInr, format: INR_FORMAT, input: true },
      { key: 'manure', label: 'Manure price (₹/tonne)', value: a.manureInrPerTonne, format: INR_FORMAT, input: true },
    ]);
    const start = 5 + Object.keys(inp).length + 2;
    returns.getRow(start - 1).values = ['Result', 'Value'];
    styleHeaderRow(returns, start - 1);
    out = {};
    const cycle = financials.cycleDays;
    const rows: Array<{ key: string; label: string; formula: string; result: number | string; format: string }> = [];
    const add = (key: string, label: string, formula: string, value: number | string, format: string) => rows.push({ key, label, formula, result: value, format });
    // Formulas refer to rows by key; the keys are resolved after placing all rows.
    add('cycleDays', 'Days a flock (with cleaning)', '(@growerWeeks+@layingWeeks)*7+@cleaningDays', cycle, NUMBER_FORMAT);
    add('cycles', 'Flocks a year', 'IF(@cycleDays>0,365/@cycleDays,0)', financials.cyclesPerYear, DECIMAL_FORMAT);
    add('chicks', 'Chicks a flock', '@birds*@chicksPerHen', birds * a.chicksPerLayerHoused, NUMBER_FORMAT);
    add('eggs', 'Eggs a flock', '@birds*(1-@mortality/2)*@eggsPerHen', financials.eggsPerYear / (financials.cyclesPerYear || 1), NUMBER_FORMAT);
    add('culled', 'Hens culled a flock', '@birds*(1-@mortality)', financials.birdsSoldPerYear / (financials.cyclesPerYear || 1), NUMBER_FORMAT);
    add('feedKg', 'Feed a flock (kg)', '@chicks*@growerFeed+@birds*@layingFeed', financials.feedKgPerYear / (financials.cyclesPerYear || 1), NUMBER_FORMAT);
    add(
      'manureKg',
      'Manure a flock (kg)',
      '@chicks*@growerManure*@growerWeeks+@birds*@layerManure*@layingWeeks',
      birds * a.chicksPerLayerHoused * a.growerManureKgPerWeek * a.growerWeeks + birds * a.layerManureKgPerWeek * a.layingWeeks,
      NUMBER_FORMAT
    );
    add('revenueCycle', 'Revenue a flock', '@eggs*@egg+@culled*@cull+@manureKg/1000*@manure', financials.revenuePerCycle, INR_FORMAT);
    add(
      'costCycle',
      'Running cost a flock',
      `@chicks*@chick*(1+@insurance)+@feedKg*@feed+@birds*@vaccine+IF(@perWorker>0,@birds/@perWorker,0)*@labour*(@cycleDays/(365/12))+@birds*@other*(@cycleDays/${RUNNING_COST_CYCLE_DAYS})`,
      financials.costPerCycle,
      INR_FORMAT
    );
    add('revenue', revenueWord, '@revenueCycle*@cycles', financials.annualRevenue, INR_FORMAT);
    add('cost', 'Running cost a year', '@costCycle*@cycles', financials.annualOperatingCost, INR_FORMAT);
    add('profit', `Profit a year${ofLand}`, '@revenue-@cost', financials.annualProfit, INR_FORMAT);
    add('net', 'Net investment', '@financed-MIN(@subsidy,@financed)', financials.netInvestment, INR_FORMAT);
    add('payback', 'Payback (years)', 'IF(@profit>0,@net/@profit,"No payback")', financials.paybackYears ?? 'No payback', '0.0');
    add('roi', `${PROJECTION_YEARS}-year ROI`, `IF(@net>0,(@profit*${PROJECTION_YEARS}-@net)/@net,"-")`, financials.roi ?? '-', PCT_FORMAT);
    add('breakEven', 'Break-even egg price (₹)', 'IF(@eggs>0,(@costCycle-(@revenueCycle-@eggs*@egg))/@eggs,"-")', financials.breakEvenPrice ?? '-', DECIMAL_FORMAT);
    rows.forEach((row, index) => {
      out[row.key] = start + index;
    });
    rows.forEach((row) => {
      const r = out[row.key];
      returns.getCell(`A${r}`).value = row.label;
      const formula = row.formula.replace(/@([a-zA-Z]+)/g, (_, key: string) => ref(key));
      returns.getCell(`B${r}`).value = { formula, result: row.result };
      returns.getCell(`B${r}`).numFmt = row.format;
    });
  } else {
    inp = writeRows(returns, 5, [
      ...base,
      { key: 'contract', label: 'Contract farming (1 = yes, 0 = no)', value: contract ? 1 : 0, format: '0', input: true },
      { key: 'rearing', label: 'Rearing days', value: a.rearingDays, format: NUMBER_FORMAT, input: true },
      { key: 'cleaning', label: 'Cleaning days', value: a.cleaningDays, format: NUMBER_FORMAT, input: true },
      { key: 'mortality', label: 'Mortality', value: a.mortalityPct / 100, format: PCT_FORMAT, input: true },
      { key: 'weight', label: 'Sale weight (kg)', value: a.saleWeightKg, format: DECIMAL_FORMAT, input: true },
      { key: 'fcr', label: 'Feed conversion ratio', value: a.fcr, format: DECIMAL_FORMAT, input: true },
      {
        key: 'price',
        label: contract ? 'Growing charge (₹/kg)' : 'Live-bird price (₹/kg)',
        value: contract ? a.growingChargeInrPerKg : a.saleInrPerKg,
        format: DECIMAL_FORMAT,
        input: true,
      },
      { key: 'chick', label: 'Chick price (₹)', value: a.chickInr, format: INR_FORMAT, input: true },
      { key: 'feed', label: 'Feed price (₹/kg)', value: a.feedInrPerKg, format: DECIMAL_FORMAT, input: true },
      { key: 'vaccine', label: 'Vaccines and medicines a bird (₹)', value: a.vaccineInrPerBird, format: DECIMAL_FORMAT, input: true },
      { key: 'insurance', label: 'Bird insurance (share of chick cost)', value: a.insurancePctOfChickCost / 100, format: PCT_FORMAT, input: true },
      { key: 'labour', label: 'Labour a bird a batch (₹)', value: a.labourInrPerBird, format: DECIMAL_FORMAT, input: true },
      { key: 'other', label: 'Litter, power and other costs a bird a batch (₹)', value: a.otherCostInrPerBird, format: DECIMAL_FORMAT, input: true },
      { key: 'byProducts', label: 'Manure and empty bags a bird (₹)', value: a.manureInrPerBird + a.gunnyBagsInrPerBird, format: DECIMAL_FORMAT, input: true },
    ]);
    // With money from the land, the manure price has a cell of its own, so that the Land sheet can follow it.
    let apart = 0;
    if (data.landMoney) {
      const head = 5 + Object.keys(inp).length;
      returns.getCell(`A${head}`).value = 'Manure and empty bags apart (type here)';
      returns.getCell(`A${head}`).font = { bold: true };
      Object.assign(
        inp,
        writeRows(returns, head + 1, [
          { key: 'manureBird', label: 'Manure a bird (₹)', value: a.manureInrPerBird, format: DECIMAL_FORMAT, input: true },
          { key: 'bags', label: 'Empty bags a bird (₹)', value: a.gunnyBagsInrPerBird, format: DECIMAL_FORMAT, input: true },
        ])
      );
      returns.getCell(`A${inp.byProducts}`).value = 'Manure and empty bags a bird (₹): type in the two cells below';
      const both = returns.getCell(`B${inp.byProducts}`);
      both.value = { formula: `${ref('manureBird')}+${ref('bags')}`, result: a.manureInrPerBird + a.gunnyBagsInrPerBird };
      both.fill = { type: 'pattern', pattern: 'none' };
      apart = 3;
    }
    const start = 5 + Object.keys(inp).length - (apart ? 2 : 0) + apart + 2;
    returns.getRow(start - 1).values = ['Result', 'Value'];
    styleHeaderRow(returns, start - 1);
    out = {};
    const batches = financials.cyclesPerYear || 1;
    const rows: Array<{ key: string; label: string; formula: string; result: number | string; format: string }> = [];
    const add = (key: string, label: string, formula: string, value: number | string, format: string) => rows.push({ key, label, formula, result: value, format });
    add('cycles', 'Batches a year', 'IF(@rearing+@cleaning>0,365/(@rearing+@cleaning),0)', financials.cyclesPerYear, DECIMAL_FORMAT);
    add('sold', 'Birds sold a batch', '@birds*(1-@mortality)', financials.birdsSoldPerYear / batches, NUMBER_FORMAT);
    add('kg', 'Live weight sold a batch (kg)', '@sold*@weight', financials.kgSoldPerYear / batches, NUMBER_FORMAT);
    add('feedKg', 'Feed a batch (kg)', '@kg*@fcr', financials.feedKgPerYear / batches, NUMBER_FORMAT);
    add('revenueCycle', 'Revenue a batch', '@kg*@price+@birds*@byProducts', financials.revenuePerCycle, INR_FORMAT);
    add(
      'costCycle',
      'Running cost a batch',
      '@birds*(@labour+@other)+IF(@contract=1,0,@birds*@chick*(1+@insurance)+@feedKg*@feed+@birds*@vaccine)',
      financials.costPerCycle,
      INR_FORMAT
    );
    add('revenue', revenueWord, '@revenueCycle*@cycles', financials.annualRevenue, INR_FORMAT);
    add('cost', 'Running cost a year', '@costCycle*@cycles', financials.annualOperatingCost, INR_FORMAT);
    add('profit', `Profit a year${ofLand}`, '@revenue-@cost', financials.annualProfit, INR_FORMAT);
    add('net', 'Net investment', '@financed-MIN(@subsidy,@financed)', financials.netInvestment, INR_FORMAT);
    add('payback', 'Payback (years)', 'IF(@profit>0,@net/@profit,"No payback")', financials.paybackYears ?? 'No payback', '0.0');
    add('roi', `${PROJECTION_YEARS}-year ROI`, `IF(@net>0,(@profit*${PROJECTION_YEARS}-@net)/@net,"-")`, financials.roi ?? '-', PCT_FORMAT);
    add('breakEven', contract ? 'Break-even growing charge (₹/kg)' : 'Break-even live-bird price (₹/kg)', 'IF(@kg>0,(@costCycle-@birds*@byProducts)/@kg,"-")', financials.breakEvenPrice ?? '-', DECIMAL_FORMAT);
    rows.forEach((row, index) => {
      out[row.key] = start + index;
    });
    rows.forEach((row) => {
      const r = out[row.key];
      returns.getCell(`A${r}`).value = row.label;
      const formula = row.formula.replace(/@([a-zA-Z]+)/g, (_, key: string) => ref(key));
      returns.getCell(`B${r}`).value = { formula, result: row.result };
      returns.getCell(`B${r}`).numFmt = row.format;
    });
  }
  [out.profit, out.net, out.payback].forEach((r) => {
    returns.getCell(`B${r}`).font = { bold: true };
  });
  const sheetRef = (key: string) => `'Production & returns'!$B$${inp[key] ?? out[key]}`;

  returns.getRow(4).getCell(4).value = 'Year';
  returns.getRow(4).getCell(5).value = `Cumulative cash${ofLand}`;
  financials.cumulativeCashflow.forEach((value, year) => {
    const r = 5 + year;
    returns.getCell(`D${r}`).value = year;
    returns.getCell(`E${r}`).value = { formula: `-${ref('net')}+${ref('profit')}*D${r}`, result: value };
    returns.getCell(`E${r}`).numFmt = INR_FORMAT;
  });

  /* ----------------------------- Whole farm ----------------------------- */
  // The open sheds follow the sheets before this one; the other sheds are figures from the planner.
  const WHOLE_COLUMNS = ['birds', 'capitalCost', 'projectCost', 'financedCost', 'annualRevenue', 'annualOperatingCost', 'annualProfit'] as const;
  const { whole, totals } = data;
  // Under the houses, a row each for what the land adds or takes, so that the columns add up to the farm.
  const adjustments = sheetAdjustments(data);
  const lastKindRow = 4 + (whole?.kinds.length ?? 0);
  const wholeTotalRow = lastKindRow + adjustments.length + 1;
  const wholeRef = (key: (typeof WHOLE_COLUMNS)[number]) => `'Whole farm'!$${'BCDEFGH'[WHOLE_COLUMNS.indexOf(key)]}$${wholeTotalRow}`;
  // The open house's figures are those the other sheets work out, so they follow a price changed in the workbook.
  const live = { birds: sheetRef('birds'), capitalCost: `Cost!$B$${capitalRow}`, projectCost: `Cost!$B$${projectRow}`, financedCost: sheetRef('financed'), annualRevenue: sheetRef('revenue'), annualOperatingCost: sheetRef('cost'), annualProfit: sheetRef('profit') };
  // The Land sheet first: the rows below point at its cells.
  const lands = landSheet
    ? writeLandSheet(landSheet, data, {
        sales: whole ? `SUM('Whole farm'!F5:F${lastKindRow})` : sheetRef('revenue'),
        running: whole ? `SUM('Whole farm'!G5:G${lastKindRow})` : sheetRef('cost'),
        financed: whole ? wholeRef('financedCost') : sheetRef('financed'),
        subsidy: sheetRef('subsidy'),
        manure: layer ? `${sheetRef('manureKg')}/1000*${sheetRef('manure')}*${sheetRef('cycles')}` : `${sheetRef('birds')}*${sheetRef('manureBird')}*${sheetRef('cycles')}`,
      })
    : null;
  // With one house the land's money is in its break-even price too: what the Land sheet adds and takes, over the units.
  // Also before any is given: a rent typed into its empty cell later changes the year, and so this price.
  if (lands && !whole && data.breakEven.price !== null) {
    const cell = returns.getCell(`B${out.breakEven}`);
    const land = `${lands.lineOf(translate('en', 'land.report.cropProfit'))}+${lands.lineOf(translate('en', 'land.report.manureKept'))}-${lands.lineOf(translate('en', 'land.report.rent'))}`;
    // The cells of this sheet, so named without it.
    const here = (key: string) => sheetRef(key).split('!')[1];
    const units = `(${here(layer ? 'eggs' : 'kg')}*${here('cycles')})`;
    const own = (cell.value as { formula: string }).formula.replace(/^IF\(([^,]+),(.*),"-"\)$/, (_, sells: string, price: string) => `IF(${sells},MAX(0,${price}-(${land})/${units}),"-")`);
    cell.value = { formula: own, result: data.breakEven.price };
    const label = returns.getCell(`A${out.breakEven}`);
    label.value = `${label.value}, with the land`;
  }
  if (whole && wholeSheet) {
    sheetTitle(wholeSheet, 'The whole farm', `The other sheets, except the bank loan${data.landMoney ? ' and Land' : ''}, are for these sheds only: ${data.openName}.`);
    wholeSheet.columns = [{ width: 40 }, { width: 12 }, ...WHOLE_COLUMNS.slice(1).map(() => ({ width: 18 }))];
    wholeSheet.getRow(4).values = ['Birds', 'Housed', 'Capital cost', 'Cost to start', 'Financed cost', 'Revenue a year', 'Running cost a year', 'Profit a year'];
    styleHeaderRow(wholeSheet, 4);
    whole.kinds.forEach((kind, index) => {
      const r = 5 + index;
      wholeSheet.getCell(`A${r}`).value = whole.names[index];
      WHOLE_COLUMNS.forEach((key, column) => {
        const cell = wholeSheet.getCell(`${'BCDEFGH'[column]}${r}`);
        cell.value = index === 0 ? { formula: live[key], result: kind[key] } : kind[key];
        cell.numFmt = key === 'birds' ? NUMBER_FORMAT : INR_FORMAT;
      });
    });
    adjustments.forEach(({ label, revenue, profit }, index) => {
      const r = lastKindRow + 1 + index;
      wholeSheet.getCell(`A${r}`).value = label;
      const set = (column: string, formula: string, result: number) => {
        wholeSheet.getCell(`${column}${r}`).value = { formula, result };
        wholeSheet.getCell(`${column}${r}`).numFmt = INR_FORMAT;
      };
      // Rent is a running cost; the other two change what is sold.
      const from = lands!.lineOf(label);
      if (revenue === null) {
        set('G', from, -profit);
        set('H', `-${from}`, profit);
      } else {
        set('F', from, revenue);
        set('H', from, profit);
      }
    });
    wholeSheet.getCell(`A${wholeTotalRow}`).value = 'The whole farm';
    WHOLE_COLUMNS.forEach((key, column) => {
      const letter = 'BCDEFGH'[column];
      const cell = wholeSheet.getCell(`${letter}${wholeTotalRow}`);
      const result = key === 'annualRevenue' || key === 'annualOperatingCost' || key === 'annualProfit' ? whole.returns[key] : whole.kinds.reduce((sum, kind) => sum + kind[key], 0);
      cell.value = { formula: `SUM(${letter}5:${letter}${wholeTotalRow - 1})`, result };
      cell.numFmt = key === 'birds' ? NUMBER_FORMAT : INR_FORMAT;
    });
    wholeSheet.getRow(wholeTotalRow).font = { bold: true };
  }

  /* -------------------------- Land and houses -------------------------- */
  // Names are the farmer's text. They go in as strings, which Excel never works out as formulas.
  if (houseSheet) {
    const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
    sheetTitle(houseSheet, landHeading(landReport, Boolean(whole), en));
    houseSheet.columns = [{ width: 34 }, { width: 40 }, { width: 22 }, { width: 36 }, { width: 10 }, { width: 18 }, { width: 18 }, { width: 18 }];
    let row = 3;
    for (const [label, value] of landReport.land) {
      houseSheet.getCell(`A${row}`).value = label;
      houseSheet.getCell(`B${row}`).value = value;
      houseSheet.mergeCells(`B${row}:H${row}`);
      houseSheet.getCell(`B${row}`).alignment = { wrapText: true, vertical: 'top' };
      if (value.length > 110) houseSheet.getRow(row).height = 30;
      row += 1;
    }
    row += 1;
    houseSheet.getRow(row).values = ['House', 'Name', 'Bird', 'Sheds and size', 'Birds', 'Cost to start', 'Revenue a year', 'Profit a year'];
    styleHeaderRow(houseSheet, row);
    const first = row + 1;
    for (const house of landReport.houses) {
      row += 1;
      const at = houseSheet.getRow(row);
      const figure = (key: 'birds' | 'projectCost' | 'annualRevenue' | 'annualProfit', value: number | null): Cell =>
        value === null ? '-' : house.open ? { formula: live[key], result: value } : value;
      at.values = [house.number, house.label, house.bird, shedsText(house, en), figure('birds', house.birds), figure('projectCost', house.projectCost), figure('annualRevenue', house.annualRevenue), figure('annualProfit', house.annualProfit)];
      at.alignment = { wrapText: true, vertical: 'top' };
      at.getCell(1).alignment = { horizontal: 'left', vertical: 'top' };
      at.getCell(5).numFmt = NUMBER_FORMAT;
      [6, 7, 8].forEach((column) => (at.getCell(column).numFmt = INR_FORMAT));
    }
    for (const { label, revenue, profit } of adjustments) {
      row += 1;
      const at = houseSheet.getRow(row);
      at.getCell(2).value = label;
      const from = lands!.lineOf(label);
      if (revenue !== null) at.getCell(7).value = { formula: from, result: revenue };
      at.getCell(8).value = { formula: revenue === null ? `-${from}` : from, result: profit };
      [7, 8].forEach((column) => (at.getCell(column).numFmt = INR_FORMAT));
    }
    if (whole || lands) {
      const figures = [totals.birds, totals.projectCost, totals.returns.annualRevenue, totals.returns.annualProfit];
      const at = houseSheet.getRow(row + 1);
      at.getCell(2).value = 'The whole farm';
      figures.forEach((result, index) => {
        const letter = 'EFGH'[index];
        const cell = at.getCell(5 + index);
        cell.value = { formula: `SUM(${letter}${first}:${letter}${row})`, result };
        cell.numFmt = index === 0 ? NUMBER_FORMAT : INR_FORMAT;
      });
      at.font = { bold: true };
    }
  }

  /* ----------------------------- Bank loan ----------------------------- */
  // Same rules as src/lib/loan.ts: interest only during the moratorium, then equal instalments; the subsidy waits in
  // reserve and closes the loan once the balance falls within it (back-ended subsidy).
  const { loan } = data;
  sheetTitle(loanSheet, 'Bank term loan and repayment schedule', 'Edit the yellow cells; the schedule recalculates. Add rows below if you lengthen the loan.');
  loanSheet.columns = [{ width: 32 }, { width: 18 }, { width: 4 }, { width: 9 }, { width: 8 }, { width: 15 }, { width: 13 }, { width: 13 }, { width: 13 }, { width: 15 }, { width: 15 }];
  loanSheet.getRow(4).values = ['Loan input / result', 'Value'];
  styleHeaderRow(loanSheet, 4);
  const L = (row: number) => `$B$${row}`;
  const loanRows: Array<[string, Cell, string, boolean?]> = [
    ['Financed cost', { formula: whole ? wholeRef('financedCost') : sheetRef('financed'), result: loan.projectCost }, INR_FORMAT],
    ['Loan share (% of cost)', loan.terms.loanSharePct / 100, PCT_FORMAT, true],
    ['Interest (% a year)', loan.terms.interestPct / 100, '0.00%', true],
    ['Repayment years (with moratorium)', loan.terms.tenureYears, '0', true],
    ['Instalments a year (12, 4 or 2)', loan.periodsPerYear, '0', true],
    ['Moratorium (instalment periods)', loan.moratoriumPeriods, '0', true],
    ['Loan amount', { formula: `${L(5)}*${L(6)}`, result: loan.loanAmount }, INR_FORMAT],
    ['Your margin', { formula: `${L(5)}-${L(11)}`, result: loan.margin }, INR_FORMAT],
    ['Subsidy in reserve (capped at loan)', { formula: `MIN(${sheetRef('subsidy')},${L(5)},${L(11)})`, result: loan.subsidyInReserve }, INR_FORMAT],
    ['Instalment after moratorium', { formula: `IF(${L(11)}<=0,0,PMT(${L(7)}/${L(9)},${L(8)}*${L(9)}-${L(10)},-${L(11)}))`, result: loan.installment }, INR_FORMAT],
  ];
  loanRows.forEach(([label, value, format, isInput], index) => {
    const r = 5 + index;
    loanSheet.getCell(`A${r}`).value = label;
    const cell = loanSheet.getCell(`B${r}`);
    cell.value = value;
    cell.numFmt = format;
    if (isInput) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INPUT_FILL } };
  });
  const scheduleHead = 4;
  loanSheet.getRow(scheduleHead).getCell(4).value = 'Period';
  ['Month', 'Opening', 'Interest', 'Principal', 'You pay', 'Subsidy adjusted', 'Closing'].forEach((label, index) => {
    loanSheet.getRow(scheduleHead).getCell(5 + index).value = label;
  });
  ['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].forEach((column) => {
    const cell = loanSheet.getCell(`${column}${scheduleHead}`);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } };
  });
  const totalPeriods = loan.terms.tenureYears * loan.periodsPerYear;
  for (let index = 0; index < totalPeriods; index++) {
    const r = scheduleHead + 1 + index;
    const row = loan.schedule[index];
    const set = (column: string, formula: string, value: number, format = INR_FORMAT) => {
      const cell = loanSheet.getCell(`${column}${r}`);
      cell.value = { formula, result: value };
      cell.numFmt = format;
    };
    loanSheet.getCell(`D${r}`).value = index + 1;
    set('E', `D${r}*12/${L(9)}`, (index + 1) * (12 / loan.periodsPerYear), '0');
    set('F', index === 0 ? L(11) : `K${r - 1}`, row?.opening ?? 0);
    set('G', `F${r}*${L(7)}/${L(9)}`, row?.interest ?? 0);
    set('H', `IF(D${r}<=${L(10)},0,MIN(F${r},${L(14)}-G${r}))`, row?.principal ?? 0);
    set('I', `G${r}+H${r}`, row?.payment ?? 0);
    set('J', `IF(AND(D${r}>${L(10)},F${r}-H${r}>0.005,F${r}-H${r}<=${L(13)}),F${r}-H${r},0)`, row?.subsidyAdjusted ?? 0);
    set('K', `F${r}-H${r}-J${r}`, row?.closing ?? 0);
  }
  const lastScheduleRow = scheduleHead + totalPeriods;
  const totalsRow = 5 + loanRows.length + 1;
  loanSheet.getCell(`A${totalsRow}`).value = 'Total interest';
  loanSheet.getCell(`B${totalsRow}`).value = { formula: `SUM(G${scheduleHead + 1}:G${lastScheduleRow})`, result: loan.totalInterest };
  loanSheet.getCell(`B${totalsRow}`).numFmt = INR_FORMAT;
  loanSheet.getCell(`A${totalsRow + 1}`).value = 'Total you pay the bank';
  loanSheet.getCell(`B${totalsRow + 1}`).value = { formula: `SUM(I${scheduleHead + 1}:I${lastScheduleRow})`, result: loan.totalPaidByFarmer };
  loanSheet.getCell(`B${totalsRow + 1}`).numFmt = INR_FORMAT;
  const yearColumns = ['M', 'N', 'O', 'P', 'Q', 'R', 'S'];
  ['Year', 'Farm cash', 'Loan payments', 'Subsidy released', 'Left over', 'Cumulative', 'DSCR'].forEach((label, index) => {
    const cell = loanSheet.getCell(`${yearColumns[index]}${scheduleHead}`);
    cell.value = label;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } };
  });
  yearColumns.forEach((column, index) => {
    loanSheet.getColumn(column).width = index === 0 ? 7 : 15;
  });
  loan.years.forEach((row, index) => {
    const r = scheduleHead + 1 + index;
    const values = [row.year, row.farmCash, row.debtService, row.subsidyReleased, row.netCash, row.cumulative, row.dscr ?? '-'];
    values.forEach((value, column) => {
      const cell = loanSheet.getCell(`${yearColumns[column]}${r}`);
      cell.value = value;
      cell.numFmt = column === 0 ? '0' : column === 6 ? '0.00' : INR_FORMAT;
    });
  });
  loanSheet.getCell(`A${totalsRow + 3}`).value =
    'DSCR = farm cash / loan payments in the year (below 1.0 the farm cannot pay the bank that year). Default terms: NABARD model bank projects for poultry.';
  loanSheet.getCell(`A${totalsRow + 3}`).font = { italic: true, color: { argb: MUTED } };

  /* ------------------------------ Summary ------------------------------ */
  // With money from the land, one house's year is worked out on the Land sheet; several add up on Whole farm.
  const own = !whole && lands ? lands.refs : null;
  // A rent or price not given, said beside every sheet's year by the Land sheet's own words.
  const saidAt = (sheet: Worksheet, column: string, from: number) =>
    lands?.missing.forEach(({ ref, words }, index) => {
      sheet.getCell(`${column}${from + index}`).value = { formula: ref, result: words };
    });
  sheetTitle(summary, data.title, `${data.location || 'Location not set'} · ${data.generatedAt.toLocaleDateString('en-IN')}`);
  summary.columns = [{ width: 32 }, { width: 24 }];
  summary.getRow(4).values = ['Metric', 'Value'];
  styleHeaderRow(summary, 4);
  writeRows(summary, 5, [
    { key: 'bird', label: 'Birds', value: whole ? whole.kinds.map((kind, index) => `${whole.names[index]}: ${kind.birds.toLocaleString('en-IN')}`).join(', ') : `${labels.bird}: ${birds.toLocaleString('en-IN')}` },
    { key: 'capital', label: 'Capital cost', value: { formula: whole ? wholeRef('capitalCost') : `Cost!$B$${capitalRow}`, result: totals.capitalCost }, format: INR_FORMAT },
    { key: 'project', label: 'Project cost (with the first batch)', value: { formula: whole ? wholeRef('projectCost') : `Cost!$B$${projectRow}`, result: totals.projectCost }, format: INR_FORMAT },
    { key: 'net', label: 'Net investment', value: { formula: whole ? `${wholeRef('financedCost')}-MIN(${sheetRef('subsidy')},${wholeRef('financedCost')})` : (own?.net ?? sheetRef('net')), result: totals.returns.netInvestment }, format: INR_FORMAT },
    { key: 'profit', label: 'Profit a year', value: { formula: whole ? wholeRef('annualProfit') : (own?.profit ?? sheetRef('profit')), result: totals.returns.annualProfit }, format: INR_FORMAT },
    { key: 'payback', label: 'Payback (years)', value: { formula: whole ? 'IF(B9>0,B8/B9,"No payback")' : (own?.payback ?? sheetRef('payback')), result: totals.returns.paybackYears ?? 'No payback' }, format: '0.0' },
    { key: 'schemes', label: 'Schemes', value: result.schemes.noneApplies ? 'None applies: bank loan only' : `Up to Rs ${result.schemes.bestAmountInr.toLocaleString('en-IN')} (check the verdicts)` },
    { key: 'siting', label: 'Siting items not confirmed', value: data.siting.filter((rule) => !rule.ticked).length, format: '0' },
  ]);
  // Also for a price of 0: the row is there to follow a price typed in later.
  if (lands && config.land?.parts?.some((part) => part.kind === 'buy')) {
    writeRows(summary, 13, [{ key: 'paybackLand', label: translate('en', 'land.report.paybackLand'), value: { formula: lands.refs.paybackWithLand, result: lands.paybackWithLand }, format: '0.0' }]);
    summary.getCell('A10').value = `${translate('en', 'land.report.paybackSheds')} (years)`;
  }
  saidAt(summary, 'C', 9);
  if (wholeSheet) saidAt(wholeSheet, 'A', wholeTotalRow + 2);
  if (houseSheet) saidAt(houseSheet, 'B', houseSheet.rowCount + 2);
  saidAt(loanSheet, 'A', loanSheet.rowCount + 2);
  // The sentences beside the Summary's year are wrapped, and the sheet is printed one page wide, so that none is cut.
  if (lands?.missing.length) {
    summary.getColumn(3).width = 30;
    lands.missing.forEach((_, index) => {
      summary.getCell(`C${9 + index}`).alignment = { wrapText: true, vertical: 'top' };
      ['A', 'B'].forEach((column) => (summary.getCell(`${column}${9 + index}`).alignment = { vertical: 'top' }));
      summary.getRow(9 + index).height = 48;
    });
    summary.pageSetup = { ...summary.pageSetup, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }
  summary.getCell('A14').value = 'Planning estimate, not a quotation. Confirm prices, schemes and siting locally.';
  summary.getCell('A14').font = { italic: true, color: { argb: MUTED } };
  if (data.whole) summary.getCell('B5').alignment = { wrapText: true, vertical: 'top' };
  if (landReport.warnings.length > 0) {
    summary.getCell('A16').value = translate('en', 'report.tight.title');
    summary.getCell('A16').font = { bold: true, color: { argb: 'FFA66814' } };
    [...landReport.warnings, translate('en', 'report.tight.effect')].forEach((words, index) => {
      const row = 17 + index;
      summary.getCell(`A${row}`).value = words;
      summary.mergeCells(`A${row}:D${row}`);
      summary.getCell(`A${row}`).alignment = { wrapText: true, vertical: 'top' };
      summary.getRow(row).height = 48;
    });
  }

  /* -------------------------------- Shed ------------------------------- */
  sheetTitle(shedSheet, 'The shed and the birds');
  shedSheet.columns = [{ width: 30 }, { width: 34 }];
  shedSheet.getRow(3).values = ['Parameter', 'Value'];
  styleHeaderRow(shedSheet, 3);
  const shedRows: Array<[string, string | number]> = [
    ['State', config.state],
    ['District', config.district],
    ['Length (m)', config.length],
    ['Width (m)', config.width],
    ['Floor area (m²)', result.area],
    ['Floor area (sq ft)', result.areaSqft],
    ['Eaves height (m)', config.eavesHeight],
    ['Ridge height (m)', config.ridgeHeight],
    ['Housing', labels.housing],
    ['Roof', labels.roof],
    ['Frame', labels.frame],
    ['Roof sheet', labels.roofSheet],
    ['Side walls', labels.sideWalls],
    ['Entry', labels.entry],
    ['Birds', labels.bird],
    ['Birds housed', birds],
    ['Floor space a bird (sq ft)', result.flock.sqftPerBird ?? '-'],
    ['Feeding', labels.feeding],
    ['Farming model', labels.farmingModel],
    ['Beneficiary category', labels.category],
  ];
  shedRows.forEach(([label, value], index) => {
    shedSheet.getRow(4 + index).values = [label, value];
  });
  const calendarStart = 4 + shedRows.length + 2;
  shedSheet.getRow(calendarStart).values = [layer ? 'Flock' : 'Batch', 'Placed / sold / ready (day)'];
  styleHeaderRow(shedSheet, calendarStart);
  result.calendar.forEach((batch, index) => {
    shedSheet.getRow(calendarStart + 1 + index).values = [batch.batch, `${batch.placeDay} / ${batch.saleDay} / ${batch.readyDay}`];
  });

  /* ------------------------ Schemes & compliance ------------------------ */
  sheetTitle(compliance, 'Schemes, siting and biosecurity');
  compliance.columns = [{ width: 52 }, { width: 16 }, { width: 22 }, { width: 70 }];
  compliance.getRow(3).values = ['Scheme', 'Verdict', 'Support', 'Why'];
  styleHeaderRow(compliance, 3);
  result.schemes.schemes.forEach((scheme, index) => {
    compliance.getRow(4 + index).values = [
      scheme.name,
      scheme.status,
      scheme.status === 'not-eligible' ? '-' : scheme.interestSubventionPct !== null ? `${scheme.interestSubventionPct}% subvention` : scheme.amountInr,
      [...scheme.reasons, scheme.verified ? '' : 'Unverified rules.'].filter(Boolean).join(' '),
    ];
    compliance.getRow(4 + index).getCell(4).alignment = { wrapText: true, vertical: 'top' };
  });
  let row = 4 + result.schemes.schemes.length + 1;
  compliance.getRow(row).values = ['Siting or registration rule', 'Distance (m)', 'Confirmed'];
  styleHeaderRow(compliance, row);
  data.siting.forEach((rule) => {
    row += 1;
    compliance.getRow(row).values = [rule.description, rule.distanceM ?? '-', rule.ticked ? 'Yes' : 'NOT CONFIRMED'];
    if (!rule.ticked) compliance.getRow(row).getCell(3).font = { bold: true, color: { argb: 'FFBE4034' } };
  });
  row += 2;
  compliance.getRow(row).values = ['Biosecurity'];
  styleHeaderRow(compliance, row);
  data.biosecurity.forEach((item) => {
    row += 1;
    compliance.getCell(`A${row}`).value = item;
  });
  row += 2;
  compliance.getRow(row).values = ['Assumption', 'Value', 'Verified', 'Source'];
  styleHeaderRow(compliance, row);
  data.assumptionRows.forEach((item) => {
    row += 1;
    compliance.getRow(row).values = [item.label, item.value, item.source ? (item.verified ? 'Yes' : 'Verify') : 'Your figure', item.source ?? ''];
  });

  /* ------------------------------ Climate ------------------------------ */
  sheetTitle(climate, 'Site climate and heat stress', data.location);
  climate.columns = [{ width: 24 }, { width: 14 }, { width: 14 }, { width: 18 }, { width: 70 }];
  climate.getRow(4).values = ['Climate zone', 'Temperature', 'Humidity', 'Annual rainfall', 'Advice'];
  styleHeaderRow(climate, 4);
  climate.getRow(5).values = [
    result.climate.climateZone,
    `${result.climate.avgTemperature} °C`,
    `${result.climate.humidity}%`,
    `${result.climate.rainfall} mm`,
    result.climate.advisories.join(' '),
  ];
  climate.getRow(5).getCell(5).alignment = { wrapText: true, vertical: 'top' };
  const heat = result.climate.heatStress;
  if (heat) {
    climate.getRow(7).values = ['Month', 'THI', 'Severe (above threshold)'];
    styleHeaderRow(climate, 7);
    heat.thiByMonth.forEach((month, index) => {
      climate.getRow(8 + index).values = [month.month, month.thi, month.thi > heat.threshold ? 'Yes' : ''];
    });
  }

  /* -------------------- AI summary (only when chosen) ------------------- */
  // Excel renders every language, so the review is included as generated.
  if (data.advisor) {
    const advisor = workbook.addWorksheet('AI summary');
    sheetTitle(advisor, `AI summary (AI-generated) — verdict: ${data.advisor.verdict}`, "Written by an open-source AI model from this project's figures and official documents. Verify before acting.");
    advisor.columns = [{ width: 32 }, { width: 14 }, { width: 70 }, { width: 32 }];
    advisor.getCell('A4').value = data.advisor.summary;
    advisor.mergeCells('A4:D4');
    advisor.getCell('A4').alignment = { wrapText: true, vertical: 'top' };
    advisor.getRow(4).height = 60;
    let r = 6;
    advisor.getRow(r).values = ['Strength'];
    styleHeaderRow(advisor, r);
    data.advisor.strengths.forEach((strength) => {
      r += 1;
      advisor.getCell(`A${r}`).value = strength;
      advisor.mergeCells(`A${r}:D${r}`);
    });
    r += 2;
    advisor.getRow(r).values = ['Risk', 'Severity', 'Detail'];
    styleHeaderRow(advisor, r);
    data.advisor.risks.forEach((risk) => {
      r += 1;
      advisor.getRow(r).values = [risk.title, risk.severity, risk.detail];
      advisor.getRow(r).getCell(3).alignment = { wrapText: true, vertical: 'top' };
    });
    r += 2;
    advisor.getRow(r).values = ['Recommendation', 'Area', 'Detail', 'Expected impact'];
    styleHeaderRow(advisor, r);
    data.advisor.recommendations.forEach((rec) => {
      r += 1;
      advisor.getRow(r).values = [rec.title, rec.category, rec.detail, rec.impact];
      advisor.getRow(r).getCell(3).alignment = { wrapText: true, vertical: 'top' };
    });
  }

  // Excel reads "_x0041_" in a text cell as the letter A. A farmer's name must stay as typed, so the underscore that
  // starts such a run is written as Excel's own code for an underscore. Done once, over every text cell.
  workbook.eachSheet((sheet) =>
    sheet.eachRow((row) =>
      row.eachCell((cell) => {
        if (cell.type !== ExcelJS.ValueType.Merge && typeof cell.value === 'string') cell.value = cell.value.replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_');
      })
    )
  );

  return workbook;
}

export async function exportExcelReport(data: ReportData): Promise<void> {
  const workbook = await buildExcelWorkbook(data);
  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), reportFileName(data, 'xlsx'));
}
