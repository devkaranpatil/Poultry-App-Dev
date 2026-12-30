// What every form of the report says about leased and bought ground, the uses beside the sheds, water and the land
// loan, and the lines of the farm's year when the land has money. One place, so print, the bank page, the PDF, Excel
// and the share message say the same.
import cropNorms from '../../../shared/crop-norms.json';
import norms from '../../../shared/poultry-norms.json';
import { cropWater, pumpHours } from '@/lib/cropPlan';
import { areaWords } from '@/lib/farmLand';
import { farmTotals, type FarmTotals } from '@/lib/farmTotals';
import { formatINR } from '@/lib/format';
import { LAND_RULES, landLoan, landWarnings, loanUnknown, shedLoanYears, termsFit } from '@/lib/landCost';
import { landMissing } from '@/lib/landMissing';
import { PERIODS_PER_YEAR, type LoanPlan } from '@/lib/loan';
import { sourceById } from '@/lib/poultrySources';
import { SQM_PER_ACRE, SQM_PER_SQFT } from '@/lib/startAnswers';
import type { CalculationResult, FarmConfig } from '@/types/farm';
import type { LandPart } from '@/types/land';

type Translate = (key: string, vars?: Record<string, string | number>) => string;
export type Row = [string, string];

export interface LandMoneyReport {
  /** Own, leased and bought ground, with rent, years and price. */
  tenure: Row[];
  /** The land loans and both loans in a year; empty without a land loan. */
  loan: Row[];
  uses: Row[];
  /** Water for the crops and the birds, the pump, and the manure kept. */
  water: Row[];
  notes: string[];
  /** What to check about leased land, each with its source. */
  warnings: string[];
  /** The bank page: the ground and the money, without water and farming advice. */
  /** `warnings` without their sources, and `sources` naming each law once with its sections: the bank page is one sheet. */
  bank: { tenure: Row[]; warnings: string[]; sources: string[]; uses: Row[]; notes: string[] };
  /** The Excel Land sheet: no money and no sentence that an edit there would make false. */
  sheet: { tenure: Row[]; uses: Row[]; water: Row[]; warnings: string[] };
}

const num = (value: number, digits = 0) => value.toLocaleString('en-IN', { maximumFractionDigits: digits });
const waterCare = norms.care.water as unknown as Record<string, { litresPerBirdPerDay: number; source: string }>;
const cropSources = cropNorms.sources as unknown as Record<string, { document: string; verified: boolean }>;

/** A rent or a price that was not given, in words: it is in no figure, and this is said beside every year. */
export function missingWords(config: FarmConfig, tr: Translate): string[] {
  const { rents, prices } = landMissing(config.land);
  return [
    rents ? tr(rents === 1 ? 'land.report.missingRent' : 'land.report.missingRents', { n: rents }) : '',
    prices ? tr(prices === 1 ? 'land.report.missingPrice' : 'land.report.missingPrices', { n: prices }) : '',
  ].filter(Boolean);
}

export const priceNotGiven = (n: number, tr: Translate) => tr(n === 1 ? 'land.report.paybackNoPrice' : 'land.report.paybackNoPrices', { n });

/**
 * The payback with the bought ground: null when no ground is bought, `missing` when a price is not given (no number is
 * then true), else the years (null: never).
 */
export function boughtPayback(config: FarmConfig, { land }: FarmTotals): { missing: number } | { missing: 0; years: number | null } | null {
  const { prices } = landMissing(config.land);
  if (prices > 0) return { missing: prices };
  return land && land.priceInr > 0 ? { missing: 0, years: land.paybackYearsWithLand } : null;
}

/** Ground is leased or bought, so a losing farm is told that more of it will not help. */
export const losingWithLand = (config: FarmConfig, { returns }: FarmTotals) => Boolean(config.land?.parts?.length) && returns.annualProfit <= 0;

/** What the break-even price leaves out; empty when it leaves nothing of the land out. */
export function breakEvenNote({ land }: FarmTotals, landCounted: boolean, tr: Translate): string {
  if (!land || landCounted) return '';
  if (land.rentInrPerYear > 0) return tr('land.report.breakEvenNote');
  return land.cropProfitInrPerYear > 0 || land.manureKeptInrPerYear > 0 ? tr('land.report.breakEvenLand') : '';
}

/** "Bought ground", with its number among the pieces when there are several. */
export const pieceLabel = (parts: LandPart[], index: number, tr: Translate) =>
  `${tr(`land.uses.${parts[index].kind}`)}${parts.length > 1 ? ` ${index + 1}` : ''}`;

/** The land loan of each bought piece that has a price and terms that go together. */
export const landLoans = (config: FarmConfig): Array<{ index: number; plan: LoanPlan }> =>
  (config.land?.parts ?? []).flatMap((part, index) => {
    const plan = landLoan(part);
    return plan ? [{ index, plan }] : [];
  });

/** What a loan asks in a year after its interest-only months. */
export const instalmentsInAYear = (plan: LoanPlan) =>
  plan.installment * Math.min(PERIODS_PER_YEAR[plan.terms.frequency], plan.terms.tenureYears * plan.periodsPerYear - plan.moratoriumPeriods);

/** Each document once: sections of one law are listed after its name, not the name again for each. */
function sourcesOnce(all: ReadonlyArray<{ document: string; verified: boolean }>) {
  const found = new Map<string, { head: string; tail: string; sections: string[]; verified: boolean }>();
  for (const { document, verified } of all) {
    const [, head = document, section, tail = ''] = /^(.*?), sections? (.+?)(, [A-Z][A-Z ]*copy)?$/.exec(document) ?? [];
    const key = `${head}|${tail}|${verified}`;
    const one = found.get(key) ?? { head, tail, sections: [], verified };
    if (section && !one.sections.includes(section)) one.sections.push(section);
    found.set(key, one);
  }
  return [...found.values()].map(({ head, tail, sections, verified }) => ({
    document: `${head}${sections.length ? `, section${sections.length > 1 ? 's' : ''} ${sections.join('; ')}` : ''}${tail}`,
    verified,
  }));
}

export function buildLandMoneyReport(config: FarmConfig, result: CalculationResult, shedLoan: LoanPlan, tr: Translate): LandMoneyReport | null {
  const land = config.land;
  if (!land || !(land.parts?.length || land.uses?.length || land.manureToCropsPct || land.waterLitresPerHour)) return null;
  const parts = land.parts ?? [];
  const uses = land.uses ?? [];
  const totals = farmTotals(result);
  const join = (...words: string[]) => words.filter(Boolean).join(' · ');
  const verify = (verified: boolean) => (verified ? '' : ` ${tr('report.tight.verify')}`);

  const own = land.areaSqm - parts.reduce((sum, part) => sum + part.areaSqm, 0);
  /** `money` false leaves out rent and price, for the sheet, where they are cells of their own. */
  const tenureRows = (money: boolean, area = (sqm: number) => areaWords(sqm, tr)): Row[] => [
    ...(parts.length > 0 && own >= 1 ? [[tr('land.uses.own'), area(own)] as Row] : []),
    ...parts.map((part, index): Row => {
      const label = pieceLabel(parts, index, tr);
      if (part.kind === 'lease') {
        const years = part.leaseYears === undefined ? tr('land.report.yearsMissing') : tr(part.leaseYears === 1 ? 'land.report.yearsOne' : 'land.report.years', { n: num(part.leaseYears) });
        const rent = part.rentInrPerYear === undefined ? tr('land.report.rentMissing') : tr('land.report.rentAYear', { money: formatINR(part.rentInrPerYear) });
        return [label, join(area(part.areaSqm), money ? rent : '', years)];
      }
      const price = part.priceInr === undefined ? tr('land.report.priceMissing') : tr('land.report.price', { money: formatINR(part.priceInr) });
      const loan = !part.loan ? tr('land.report.noLoan') : !termsFit(part.loan) ? tr('land.report.loanTermsWrong') : money && part.priceInr === undefined ? tr('land.report.loanNeedsPrice') : '';
      return [label, join(area(part.areaSqm), money ? price : '', loan)];
    }),
  ];

  const loans = landLoans(config);
  const loan: Row[] = loans.flatMap(({ index, plan }): Row[] => {
    const often = tr(`land.report.freq.${plan.terms.frequency}`);
    const name = loans.length > 1 ? `${tr('land.report.loan')}, ${pieceLabel(parts, index, tr)}` : tr('land.report.loan');
    const terms = { share: num(plan.terms.loanSharePct, 1), rate: num(plan.terms.interestPct, 2), years: num(plan.terms.tenureYears), months: num(plan.terms.moratoriumMonths) };
    return [
      [name, formatINR(plan.loanAmount)],
      [tr('land.report.margin'), formatINR(plan.margin)],
      [tr('land.report.terms'), tr(plan.terms.moratoriumMonths > 0 ? 'land.report.termsValue' : 'land.report.termsNoHoliday', terms)],
      [tr('land.report.instalment'), `${formatINR(plan.installment)} ${often}`],
      [tr('report.print.totalInterest'), formatINR(plan.totalInterest)],
    ];
  });
  if (loans.length > 0) {
    const shed = instalmentsInAYear(shedLoan);
    const ofLand = loans.reduce((sum, each) => sum + instalmentsInAYear(each.plan), 0);
    const sum = tr('land.report.bothValue', { shed: formatINR(shed), land: formatINR(ofLand), sum: formatINR(shed + ofLand) });
    loan.push([tr('land.report.bothLoans'), parts.some(loanUnknown) ? tr('land.report.bothMissing') : sum]);
  }

  // A crop without a name has no figure for water: it is said, and the sums say that it is left out.
  const crops = uses.filter((use) => use.kind === 'crop');
  const waters = crops.map(cropWater);
  const cropLitres = waters.reduce((sum, water) => sum + (water?.litresPerDay ?? 0), 0);
  const leftOut = waters.some((water) => !water) ? tr('land.report.cropLeftOut') : '';
  const noCropKnown = leftOut !== '' && !waters.some(Boolean);

  // Ground too little for two places of an acre is said in square feet: it is never called 0 acres.
  const acresOnly = (sqm: number) => {
    if (sqm < 0.1 * SQM_PER_ACRE) return tr('land.area.sqft', { n: num(Math.max(1, Math.round(sqm / SQM_PER_SQFT)), 0) });
    const n = Math.round((sqm / SQM_PER_ACRE) * 100) / 100;
    return n === 1 ? tr('land.area.acre') : tr('land.area.acres', { n: num(n, 2) });
  };
  const rowsOfUses = (bank: boolean, money: boolean): Row[] => {
    const area = bank ? acresOnly : (sqm: number) => areaWords(sqm, tr);
    const rows = uses.map((use): Row => {
      if (use.kind !== 'crop') return [tr(`land.uses.${use.kind}`), area(use.areaSqm)];
      const water = cropWater(use);
      const profit = use.profitInrPerYear === undefined ? tr('land.report.profitMissing') : tr('land.report.profitAYear', { money: formatINR(use.profitInrPerYear) });
      return [
        use.crop ? tr(`land.crop.${use.crop}`) : tr('land.uses.crop'),
        join(
          area(use.areaSqm),
          !bank && use.irrigation ? tr(`land.uses.${use.irrigation}`) : '',
          bank ? '' : water ? tr('land.report.useWater', { n: num(water.litresPerDay) }) : tr('land.report.useWaterUnknown'),
          money ? profit : ''
        ),
      ];
    });
    const undecided = (land.reservedSqm ?? 0) - uses.reduce((sum, use) => sum + use.areaSqm, 0);
    if (uses.length > 0 && undecided >= 1) rows.push([tr('land.uses.undecided'), area(undecided)]);
    return rows;
  };

  const water: Row[] = [];
  const sources: string[] = [];
  if (crops.length > 0 || land.waterLitresPerHour) {
    const kinds = totals.kinds.length > 0 ? totals.kinds : [{ birdType: config.birdType, birds: result.flock.birds }];
    const birdLitres = kinds.reduce((sum, kind) => sum + kind.birds * (waterCare[kind.birdType]?.litresPerBirdPerDay ?? 0), 0);
    const litres = (n: number) => tr('land.report.litres', { n: num(n) });
    water.push(
      [tr('land.report.waterCrops'), noCropKnown ? tr('land.report.cropUnknown') : join(litres(cropLitres), leftOut)],
      [tr('land.report.waterBirds'), litres(birdLitres)],
      [tr('land.report.waterBoth'), join(litres(cropLitres + birdLitres), leftOut)]
    );
    const hours = land.waterLitresPerHour ? pumpHours(cropLitres + birdLitres, land.waterLitresPerHour) : null;
    if (hours !== null) {
      water.push([tr('land.report.pump'), join(tr(hours > 24 ? 'land.report.pumpShort' : 'land.report.pumpHours', { l: num(land.waterLitresPerHour!), h: num(hours, 1) }), leftOut)]);
    }
    const crop = cropSources['tnau-water'];
    if (crops.length > 0) sources.push(`${tr('land.report.cropWaterSource', { source: crop.document })}${verify(crop.verified)}`);
    for (const id of new Set(kinds.map((kind) => waterCare[kind.birdType]?.source))) {
      const birds = sourceById(id);
      if (birds) sources.push(`${tr('land.report.birdWaterSource', { source: birds.document })}${verify(birds.verified)}`);
    }
  }
  const sheetWater = [...water];
  if (land.manureToCropsPct) {
    water.push([tr('land.report.manureShare'), tr('land.report.manureValue', { pct: num(land.manureToCropsPct, 1), money: formatINR(totals.land?.manureKeptInrPerYear ?? 0) })]);
  }

  const bankNotes = [
    parts.some((part) => part.kind === 'buy') ? tr('land.report.priceNote') : '',
    loans.length > 0 ? `${tr('land.report.loanNote')} ${tr('land.report.dscrNote')}` : '',
  ].filter(Boolean);
  const notes = [
    ...bankNotes,
    ...sources,
    crops.length > 0 ? tr('land.report.rain') : '',
    crops.some((use) => use.irrigation && use.irrigation !== 'surface') ? tr('land.report.noMethod') : '',
    uses.some((use) => use.kind === 'pond') ? tr('land.report.pond') : '',
    land.manureToCropsPct ? tr('land.report.rawManure') : '',
  ].filter(Boolean);

  const found = landWarnings({ parts, state: config.state, shedLoanYears: shedLoanYears(shedLoan.terms), schemes: result.schemes.schemes });
  const warned = found.map(({ id, vars }) => {
    const scheme = result.schemes.schemes.find((each) => each.id === vars.scheme);
    const words = tr(`land.report.warn.${id}`, { ...vars, ...(vars.scheme ? { scheme: scheme?.name ?? vars.scheme } : {}) });
    const rule = LAND_RULES.find((each) => each.id === vars.rule);
    const from = rule ? { document: rule.source.document, verified: rule.source.verified } : scheme ? { document: scheme.source.document, verified: scheme.verified } : null;
    return { id, words: from ? `${words} ${tr('land.report.source', { source: from.document })}${verify(from.verified)}` : words, short: words, from };
  });

  return {
    tenure: tenureRows(true),
    loan,
    uses: rowsOfUses(false, true),
    water,
    notes,
    warnings: warned.map((each) => each.words),
    bank: {
      tenure: tenureRows(true, acresOnly),
      uses: rowsOfUses(true, true),
      notes: bankNotes,
      warnings: warned.map((each) => each.short),
      sources: sourcesOnce(warned.flatMap((each) => (each.from ? [each.from] : []))).map((from) => `${tr('land.report.source', { source: from.document })}${verify(from.verified)}`),
    },
    // The sheds' loan can be changed in the workbook, so that warning is a formula there.
    sheet: { tenure: tenureRows(false), uses: rowsOfUses(false, false), water: sheetWater, warnings: warned.filter((each) => each.id !== 'lease-shorter-than-loan').map((each) => each.words) },
  };
}

/**
 * The farm's year line by line when the land has money: sales of the sheds, crop profit, manure that is not sold,
 * running cost, rent and the profit they add up to. A line with nothing in it is left out.
 */
export function farmYearLines({ returns, land }: FarmTotals, tr: Translate): Array<[string, number]> {
  if (!land) return [];
  const { rentInrPerYear: rent, cropProfitInrPerYear: crops, manureKeptInrPerYear: kept } = land;
  const lines: Array<[string, number]> = [[tr('land.report.shedSales'), returns.annualRevenue - crops + kept]];
  if (crops > 0) lines.push([tr('land.report.cropProfit'), crops]);
  if (kept > 0) lines.push([tr('land.report.manureKept'), -kept]);
  lines.push([tr('report.print.runningYear'), returns.annualOperatingCost - rent]);
  if (rent > 0) lines.push([tr('land.report.rent'), rent]);
  lines.push([tr('report.print.profitYear'), returns.annualProfit]);
  return lines;
}

/** What the land adds to the table of houses, so that it adds up to the farm: each line's revenue and profit. */
export function landAdjustments({ land }: FarmTotals, tr: Translate): Array<{ label: string; revenue: number | null; profit: number }> {
  if (!land) return [];
  const { rentInrPerYear: rent, cropProfitInrPerYear: crops, manureKeptInrPerYear: kept } = land;
  return [
    ...(crops > 0 ? [{ label: tr('land.report.cropProfit'), revenue: crops, profit: crops }] : []),
    ...(kept > 0 ? [{ label: tr('land.report.manureKept'), revenue: -kept, profit: -kept }] : []),
    ...(rent > 0 ? [{ label: tr('land.report.rent'), revenue: null, profit: -rent }] : []),
  ];
}
