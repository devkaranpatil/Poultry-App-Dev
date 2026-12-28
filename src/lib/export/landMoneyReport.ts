// What every form of the report says about leased and bought ground, the uses beside the sheds, water and the land
// loan, and the lines of the farm's year when the land has money. One place, so print, the bank page and the PDF say
// the same; the Excel sheet takes its words from here too.
import norms from '../../../shared/poultry-norms.json';
import { cropWater, pumpHours } from '@/lib/cropPlan';
import { areaWords } from '@/lib/farmLand';
import { farmTotals, type FarmTotals } from '@/lib/farmTotals';
import { formatINR } from '@/lib/format';
import { LAND_RULES, landLoan, landWarnings } from '@/lib/landCost';
import { PERIODS_PER_YEAR, type LoanPlan } from '@/lib/loan';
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
}

const num = (value: number, digits = 0) => value.toLocaleString('en-IN', { maximumFractionDigits: digits });
const waterRates = norms.care.water as unknown as Record<string, { litresPerBirdPerDay: number }>;

/** The land loan of each bought piece that has a price and terms. */
export const landLoans = (config: FarmConfig): Array<{ part: Extract<LandPart, { kind: 'buy' }>; plan: LoanPlan }> =>
  (config.land?.parts ?? []).flatMap((part) => {
    const plan = landLoan(part);
    return plan && part.kind === 'buy' ? [{ part, plan }] : [];
  });

/** What a loan asks in a year after its interest-only months. */
export const instalmentsInAYear = (plan: LoanPlan) =>
  plan.installment * Math.min(PERIODS_PER_YEAR[plan.terms.frequency], plan.terms.tenureYears * plan.periodsPerYear - plan.moratoriumPeriods);

export function buildLandMoneyReport(config: FarmConfig, result: CalculationResult, shedLoan: LoanPlan, tr: Translate): LandMoneyReport | null {
  const land = config.land;
  if (!land || !(land.parts?.length || land.uses?.length || land.manureToCropsPct || land.waterLitresPerHour)) return null;
  const parts = land.parts ?? [];
  const uses = land.uses ?? [];
  const totals = farmTotals(result);
  const join = (...words: string[]) => words.filter(Boolean).join(' · ');

  const own = land.areaSqm - parts.reduce((sum, part) => sum + part.areaSqm, 0);
  const tenure: Row[] = parts.map((part): Row => {
    if (part.kind === 'lease') {
      const years = part.leaseYears === undefined ? tr('land.report.yearsMissing') : tr(part.leaseYears === 1 ? 'land.report.yearsOne' : 'land.report.years', { n: num(part.leaseYears) });
      const rent = part.rentInrPerYear === undefined ? tr('land.report.rentMissing') : tr('land.report.rentAYear', { money: formatINR(part.rentInrPerYear) });
      return [tr('land.uses.lease'), join(areaWords(part.areaSqm, tr), rent, years)];
    }
    const price = part.priceInr === undefined ? tr('land.report.priceMissing') : tr('land.report.price', { money: formatINR(part.priceInr) });
    return [tr('land.uses.buy'), join(areaWords(part.areaSqm, tr), price, landLoan(part) ? '' : tr('land.report.noLoan'))];
  });
  if (parts.length > 0 && own >= 1) tenure.unshift([tr('land.uses.own'), areaWords(own, tr)]);

  const loans = landLoans(config);
  const loan: Row[] = loans.flatMap(({ plan }, index): Row[] => {
    const often = tr(`land.report.freq.${plan.terms.frequency}`);
    const name = loans.length > 1 ? tr('land.report.loanNumbered', { n: index + 1 }) : tr('land.report.loan');
    return [
      [name, formatINR(plan.loanAmount)],
      [tr('land.report.margin'), formatINR(plan.margin)],
      [tr('land.report.terms'), tr('land.report.termsValue', { share: num(plan.terms.loanSharePct, 1), rate: num(plan.terms.interestPct, 2), years: num(plan.terms.tenureYears), months: num(plan.terms.moratoriumMonths) })],
      [tr('land.report.instalment'), `${formatINR(plan.installment)} ${often}`],
      [tr('report.print.totalInterest'), formatINR(plan.totalInterest)],
    ];
  });
  if (loans.length > 0) {
    const shed = instalmentsInAYear(shedLoan);
    const ofLand = loans.reduce((sum, each) => sum + instalmentsInAYear(each.plan), 0);
    loan.push([tr('land.report.bothLoans'), tr('land.report.bothValue', { shed: formatINR(shed), land: formatINR(ofLand), sum: formatINR(shed + ofLand) })]);
  }

  let cropLitres = 0;
  const useRows: Row[] = uses.map((use): Row => {
    if (use.kind !== 'crop') return [tr(`land.uses.${use.kind}`), areaWords(use.areaSqm, tr)];
    const water = cropWater(use);
    cropLitres += water?.litresPerDay ?? 0;
    const profit = use.profitInrPerYear === undefined ? tr('land.report.profitMissing') : tr('land.report.profitAYear', { money: formatINR(use.profitInrPerYear) });
    return [
      use.crop ? tr(`land.crop.${use.crop}`) : tr('land.uses.crop'),
      join(areaWords(use.areaSqm, tr), use.irrigation ? tr(`land.uses.${use.irrigation}`) : '', water ? tr('land.report.useWater', { n: num(water.litresPerDay) }) : '', profit),
    ];
  });
  const undecided = (land.reservedSqm ?? 0) - uses.reduce((sum, use) => sum + use.areaSqm, 0);
  if (uses.length > 0 && undecided >= 1) useRows.push([tr('land.uses.undecided'), areaWords(undecided, tr)]);

  const water: Row[] = [];
  const hasCrop = uses.some((use) => use.kind === 'crop');
  if (hasCrop || land.waterLitresPerHour) {
    const kinds = totals.kinds.length > 0 ? totals.kinds : [{ birdType: config.birdType, birds: result.flock.birds }];
    const birdLitres = kinds.reduce((sum, kind) => sum + kind.birds * (waterRates[kind.birdType]?.litresPerBirdPerDay ?? 0), 0);
    const litres = (n: number) => tr('land.report.litres', { n: num(n) });
    water.push([tr('land.report.waterCrops'), litres(cropLitres)], [tr('land.report.waterBirds'), litres(birdLitres)], [tr('land.report.waterBoth'), litres(cropLitres + birdLitres)]);
    const hours = land.waterLitresPerHour ? pumpHours(cropLitres + birdLitres, land.waterLitresPerHour) : null;
    if (hours !== null) water.push([tr('land.report.pump'), tr(hours > 24 ? 'land.report.pumpShort' : 'land.report.pumpHours', { l: num(land.waterLitresPerHour!), h: num(hours, 1) })]);
  }
  if (land.manureToCropsPct) {
    water.push([tr('land.report.manureShare'), tr('land.report.manureValue', { pct: num(land.manureToCropsPct, 1), money: formatINR(totals.land?.manureKeptInrPerYear ?? 0) })]);
  }

  const notes = [
    parts.length > 0 ? tr('land.uses.where') : '',
    parts.some((part) => part.kind === 'buy') ? tr('land.report.priceNote') : '',
    loans.length > 0 ? `${tr('land.report.loanNote')} ${tr('land.report.dscrNote')}` : '',
    hasCrop ? tr('land.report.rain') : '',
    uses.some((use) => use.kind === 'crop' && use.irrigation && use.irrigation !== 'surface') ? tr('land.report.noMethod') : '',
    uses.some((use) => use.kind === 'pond') ? tr('land.report.pond') : '',
    land.manureToCropsPct ? tr('land.report.rawManure') : '',
  ].filter(Boolean);

  const warnings = landWarnings({ parts, state: config.state, shedLoanYears: shedLoan.terms.tenureYears, schemes: result.schemes.schemes }).map(({ id, vars }) => {
    const scheme = result.schemes.schemes.find((each) => each.id === vars.scheme)?.name ?? vars.scheme;
    const words = tr(`land.report.warn.${id}`, { ...vars, ...(vars.scheme ? { scheme } : {}) });
    const rule = LAND_RULES.find((each) => each.id === vars.rule);
    if (!rule) return words;
    return `${words} ${tr('land.report.source', { source: rule.source.document })}${rule.source.verified ? '' : ` ${tr('report.tight.verify')}`}`;
  });

  return { tenure, loan, uses: useRows, water, notes, warnings };
}

/**
 * The farm's year line by line when the land has money: sales of the sheds, crop profit, manure that is not sold,
 * running cost, rent and the profit they add up to. A line with nothing in it is left out.
 */
export function farmYearLines({ returns, land }: FarmTotals, tr: Translate): Array<[string, number]> {
  if (!land) return [];
  const { rentInrPerYear: rent, cropProfitInrPerYear: crops, manureKeptInrPerYear: kept } = land;
  const lines: Array<[string, number]> = [[tr('report.print.revenueYear'), returns.annualRevenue - crops + kept]];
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
