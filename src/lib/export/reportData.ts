import { translate } from '@/context/I18nContext';
import { farmTotals, landBreakEven, type FarmTotals } from '@/lib/farmTotals';
import { computeLoanPlan, poultryLoanTerms, type LoanPlan, type LoanTerms } from '@/lib/loan';
import { buildLandReport, type LandReport } from './landReport';
import { buildLandMoneyReport, missingWords, type LandMoneyReport } from './landMoneyReport';
import { PROJECTION_YEARS, type PoultryAssumptions, type PoultryReturns } from '@/lib/poultryFinance';
import { assumptionSource } from '@/lib/poultrySources';
import { sectionCostLabel } from '@/lib/sectionCosts';
import type { AdvisorReport } from '@/services/ai.service';
import { optionKey, type CalculationResult, type FarmConfig } from '@/types/farm';
import type { SectionId } from '@/types/plan';

/** The PDF and Excel exports are English (jsPDF cannot shape Devanagari); the printable report passes its own language. */
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
export type ReportTranslate = (key: string, vars?: Record<string, string | number>) => string;

/** The biosecurity measures the report lists (DAHD guidelines and NABARD's lending terms). */
export const BIOSECURITY_KEYS = ['bio.footbath', 'bio.anteroom', 'bio.allInAllOut', 'bio.visitors', 'bio.quarantine', 'bio.disposal', 'bio.pests', 'bio.disinfect', 'bio.vaccination'];

export interface ReportAssumptionRow {
  field: string;
  label: string;
  value: number;
  source: string | null;
  verified: boolean;
}

export interface ReportSitingRow {
  description: string;
  distanceM: number | null;
  ticked: boolean;
  source: string;
}

export interface ReportSectionItem {
  id: SectionId;
  title: string;
  total: number;
  /** This section's part of the project cost, 0–1. */
  share: number;
  lines: Array<{ label: string; amount: number }>;
}

export interface ReportData {
  generatedAt: Date;
  title: string;
  location: string;
  config: FarmConfig;
  labels: Record<'housing' | 'roof' | 'frame' | 'roofSheet' | 'sideWalls' | 'entry' | 'bird' | 'feeding' | 'farmingModel' | 'category', string>;
  result: CalculationResult;
  /** The assumptions the figures were worked out with. */
  assumptions: PoultryAssumptions;
  financials: PoultryReturns;
  /**
   * The year the report states: the farm's when its land has money (all the sheds, rent, crops and kept manure), else
   * `financials`. Its margin a bird is still the open house's.
   */
  year: PoultryReturns;
  /** The price below which the year loses, and whether the land's money is counted in it. */
  breakEven: { price: number | null; landCounted: boolean };
  /** Leased and bought ground, uses, water and the land loan; null on a farm without them. */
  landMoney: LandMoneyReport | null;
  /** A rent or price not given: said beside every year, payback and cash. */
  missing: string[];
  /**
   * All the sheds of a farm with several houses, or null; everything else in the report but the loan is about the open
   * sheds. `names` follow `kinds`, each house by its number, name and bird.
   */
  whole: (FarmTotals & { names: string[] }) | null;
  /** The land, every house on it, and the houses kept tighter than the official figure. */
  landReport: LandReport;
  /** The open house, as the notes about "these sheds only" name it. */
  openName: string;
  /** What the first page states: the whole farm's birds, cost and year. */
  totals: FarmTotals;
  /** Bank loan, repayment schedule and debt cover for the project. */
  loan: LoanPlan;
  costItems: Array<{ label: string; amount: number; share: number }>;
  workingItems: Array<{ label: string; amount: number }>;
  /** The project cost split as the farm's sections show it; sections with nothing to pay for are left out. */
  sectionItems: ReportSectionItem[];
  /** The sum of `sectionItems`: always the project cost. */
  sectionTotal: number;
  assumptionRows: ReportAssumptionRow[];
  siting: ReportSitingRow[];
  biosecurity: string[];
  advisor: AdvisorReport | null;
  snapshot: string | null;
}

export interface BuildReportInput {
  config: FarmConfig;
  result: CalculationResult;
  /** Kept for the caller's convenience; the report uses the assumptions the result was worked out with. */
  assumptions?: PoultryAssumptions;
  /** Loan terms from the Loan step; NABARD's model-project terms for the bird when omitted. */
  loanTerms?: LoanTerms;
  /** Siting rules the farmer confirmed on the Site step. */
  sitingTicks?: Record<string, boolean>;
  advisor?: AdvisorReport | null;
  snapshot?: string | null;
  generatedAt?: Date;
  /** Labels in this language; English when not given. */
  translate?: ReportTranslate;
}

const MEAT_FIELDS = ['saleInrPerKg', 'chickInr', 'feedInrPerKg', 'vaccineInrPerBird', 'mortalityPct', 'saleWeightKg', 'fcr', 'rearingDays', 'cleaningDays', 'labourInrPerBird', 'otherCostInrPerBird'];
const CONTRACT_FIELDS = ['growingChargeInrPerKg', 'mortalityPct', 'saleWeightKg', 'fcr', 'rearingDays', 'cleaningDays', 'labourInrPerBird', 'otherCostInrPerBird'];
const LAYER_FIELDS = ['eggInr', 'chickInr', 'feedInrPerKg', 'vaccineInrPerBird', 'layingMortalityPct', 'eggsPerHen', 'growerWeeks', 'layingWeeks', 'growerFeedKgPerBird', 'layingFeedKgPerBird', 'culledBirdInr', 'labourInrPerMonth'];

export function buildReportData(input: BuildReportInput): ReportData {
  const { config, result } = input;
  const tr: ReportTranslate = input.translate ?? en;
  const cost = result.cost;
  const assumptions = result.assumptions;
  const financials = result.returns;
  const totals = farmTotals(result);
  const landReport = buildLandReport(config, result, tr);
  const houseOf = (id: string | undefined) => landReport.houses.find((each) => each.id === id);
  const items = [
    { label: tr('cost.civil'), amount: cost.civilCost },
    { label: tr('cost.roofSheet'), amount: cost.roofSheetCost },
    { label: tr('cost.sideWalls'), amount: cost.sideWallCost },
    { label: tr('cost.entry'), amount: cost.entryCost },
    { label: tr('cost.equipment'), amount: cost.equipmentCost },
    { label: tr('cost.feedStore'), amount: cost.feedStoreCost },
    { label: tr('cost.fencing'), amount: cost.fencingCost },
    { label: tr('cost.water'), amount: cost.waterSupplyCost },
    { label: tr('cost.electrical'), amount: cost.electricalCost },
  ].filter((item) => item.amount !== 0);
  const itemsTotal = items.reduce((sum, item) => sum + item.amount, 0) || 1;
  const wc = cost.workingCapital;
  const fields = financials.product === 'eggs' ? LAYER_FIELDS : config.farmingModel === 'contract' ? CONTRACT_FIELDS : MEAT_FIELDS;
  const values = assumptions as unknown as Record<string, number>;
  const ticks = input.sitingTicks ?? {};
  const chickCount = wc.chicks.toLocaleString('en-IN');
  const projectCost = cost.projectCost || 1;
  const sectionItems: ReportSectionItem[] = (result.sections ?? [])
    .map((section) => {
      const lines = section.costs.filter((line) => line.inr !== 0).map((line) => ({ label: sectionCostLabel(line.item, tr, chickCount), amount: line.inr }));
      const total = lines.reduce((sum, line) => sum + line.amount, 0);
      return { id: section.id, title: tr(`farm.section.${section.id}`), total, share: total / projectCost, lines };
    })
    .filter((section) => section.lines.length > 0);

  const loan = computeLoanPlan(totals.returns.capitalCost, totals.returns.subsidyAmount, totals.returns, input.loanTerms ?? poultryLoanTerms(config.birdType));

  return {
    generatedAt: input.generatedAt ?? new Date(),
    title: tr('report.title'),
    location: [config.district, config.state].filter(Boolean).join(', '),
    config,
    labels: {
      housing: tr(optionKey('housing', config.housingSystem)),
      roof: tr(optionKey('roof', config.roofType)),
      frame: tr(optionKey('frame', config.frameMaterial)),
      roofSheet: tr(optionKey('roofSheet', config.roofSheet)),
      sideWalls: tr(optionKey('sideWalls', config.sideWalls)),
      entry: tr(optionKey('entry', config.entry)),
      bird: tr(optionKey('bird', config.birdType)),
      feeding: tr(optionKey('feeding', config.feedingSystem)),
      farmingModel: tr(optionKey('farming', config.farmingModel)),
      category: tr(optionKey('category', config.beneficiaryCategory)),
    },
    result,
    assumptions,
    financials,
    year: totals.land ? farmYear(totals, financials) : financials,
    // With one house the land's money is that house's too, as Pay says it; several houses keep the open one's own.
    breakEven: { price: landBreakEven(result), landCounted: Boolean(totals.land) && totals.kinds.length === 0 },
    landMoney: buildLandMoneyReport(config, result, loan, tr),
    missing: missingWords(config, tr),
    whole: totals.kinds.length > 0 ? { ...totals, names: totals.kinds.map((kind) => {
      const house = houseOf(kind.id);
      return house ? `${house.title} (${house.bird})` : tr(optionKey('bird', kind.birdType));
    }) } : null,
    landReport,
    // Without brackets of its own: the notes put it in theirs.
    openName: totals.kinds.length > 0 && houseOf(config.id) ? `${houseOf(config.id)!.title}, ${houseOf(config.id)!.bird}` : tr(optionKey('bird', config.birdType)),
    totals,
    loan,
    costItems: items.map((item) => ({ ...item, share: item.amount / itemsTotal })),
    workingItems: [
      { label: tr('cost.chicks', { chicks: wc.chicks.toLocaleString('en-IN') }), amount: wc.chickCost },
      { label: tr('cost.feed'), amount: wc.feedCost },
      { label: tr('cost.insurance'), amount: wc.insuranceCost },
      { label: tr('cost.vaccines'), amount: wc.vaccineCost },
      { label: tr('cost.labour'), amount: wc.labourCost },
    ].filter((item) => item.amount > 0),
    sectionItems,
    sectionTotal: sectionItems.reduce((sum, section) => sum + section.total, 0),
    assumptionRows: fields.map((field) => {
      const source = assumptionSource(config.birdType, config.farmingModel, field, config.state);
      return { field, label: tr(`assumption.${field}`), value: values[field], source: source?.document ?? null, verified: source?.verified ?? false };
    }),
    siting: result.siting.map((rule) => ({ description: rule.description, distanceM: rule.distanceM, ticked: Boolean(ticks[rule.id]), source: rule.source.document })),
    biosecurity: BIOSECURITY_KEYS.map((key) => tr(key)),
    advisor: input.advisor ?? null,
    snapshot: input.snapshot ?? null,
  };
}

/** The farm's money in the shape of a house's returns, with the return and cash worked out from the farm's figures. */
function farmYear({ returns }: FarmTotals, house: PoultryReturns): PoultryReturns {
  const { netInvestment: net, annualProfit: profit } = returns;
  return {
    ...house,
    ...returns,
    roi: net > 0 ? (profit * PROJECTION_YEARS - net) / net : null,
    cumulativeCashflow: house.cumulativeCashflow.map((_, year) => -net + profit * year),
  };
}

export function reportFileName(data: ReportData, extension: 'pdf' | 'xlsx'): string {
  const place = (data.config.district || data.config.state || 'project')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const date = data.generatedAt.toISOString().slice(0, 10);
  return `farm-${place}-${date}.${extension}`;
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before revoking.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
