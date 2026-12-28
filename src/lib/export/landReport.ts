// What every form of the report says about the land, the houses on it and tight space. One place, so print, the bank
// page, the PDF and Excel cannot say different things.
import limits from '../../../shared/poultry-limits.json';
import norms from '../../../shared/poultry-norms.json';
import { SQFT_PER_SQM, spaceFor, sqftPerBird } from '@/lib/flock';
import { fitOnLand, readLand } from '@/lib/landFit';
import { sourceById } from '@/lib/poultrySources';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { optionKey, type CalculationResult, type FarmConfig } from '@/types/farm';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

export interface ReportHouse {
  /** 1 for the first house in the order of their ids, whichever one is open. */
  number: number;
  id: string;
  /** The farmer's name, or "House 2". The name is their text: every form shows it as text only. */
  label: string;
  /** The label with its number before it, for lists where no number column says it. */
  title: string;
  /** The farmer gave this house a name. */
  named: boolean;
  /** It has a name this form cannot draw, so `label` is the number with a mark. */
  unshown: boolean;
  bird: string;
  open: boolean;
  shedCount: number;
  lengthM: number;
  widthM: number;
  birds: number;
  /** Sheds the planner could place on the land; null when the land is not known. */
  placed: number | null;
  /** Null only when the result carries no figures for this house. */
  projectCost: number | null;
  annualRevenue: number | null;
  annualProfit: number | null;
}

export interface LandReport {
  /** Label and value pairs; empty when the land is not known. */
  land: Array<[string, string]>;
  /** Empty for a farm of one unnamed house on unknown land, whose report stays as it always was. */
  houses: ReportHouse[];
  /** One sentence or more for each house kept tighter than the official figure. */
  warnings: string[];
}

const SQM_PER_ACRE = 4046.86;
const num = (value: number, digits = 1) => value.toLocaleString('en-IN', { maximumFractionDigits: digits });
// Characters no file may hold: Excel would not open a workbook with one in a name.
const NONCHARACTERS = /[\uFDD0-\uFDEF\uFFFE\uFFFF]/g;
const spaceSources = norms.birdTypes as unknown as Record<string, { sqftPerBirdSources: Record<string, string> }>;

/** The farm's houses as configs, in the order the calculator returns their figures: the open one first. */
const sheds = (config: FarmConfig) => [config, ...(config.others ?? [])];

export function buildLandReport(
  config: FarmConfig,
  result: CalculationResult,
  tr: Translate,
  /** Whether a form can draw this name; it gets "House 2" and a mark when it cannot. */
  canShow: (name: string) => boolean = () => true
): LandReport {
  const known = config.land ? readLand(config.land) : null;
  const fit = known ? fitOnLand(known, houseFootprints(config)) : null;
  const all = sheds(config);
  const list: ReportHouse[] = houses(config).map((house, index) => {
    const number = index + 1;
    const name = house.name?.replace(NONCHARACTERS, '').trim();
    const numbered = tr('report.land.house', { n: number });
    const named = Boolean(name) && canShow(name!);
    const label = named ? name! : name ? `${numbered} *` : numbered;
    const kinds = result.farm?.kinds;
    const kind = kinds?.find((each) => each.id === house.id) ?? kinds?.[all.findIndex((shed) => shed.id === house.id)];
    const alone = !config.others?.length;
    return {
      number,
      id: house.id,
      label,
      title: named ? `${number}. ${label}` : label,
      named: Boolean(name),
      unshown: Boolean(name) && !named,
      bird: tr(optionKey('bird', house.birdType)),
      open: house.open,
      shedCount: house.shedCount,
      lengthM: house.length,
      widthM: house.width,
      birds: kind?.birds ?? (alone ? result.flock.birds : house.birds),
      placed: fit ? fit.placed.filter((shed) => shed.houseId === house.id).length : null,
      projectCost: kind?.projectCost ?? (alone ? result.cost.projectCost : null),
      annualRevenue: kind?.annualRevenue ?? (alone ? result.returns.annualRevenue : null),
      annualProfit: kind?.annualProfit ?? (alone ? result.returns.annualProfit : null),
    };
  });

  const warnings = list.flatMap((house) => {
    const shed = all.find((each) => each.id === house.id)!;
    const space = spaceFor(shed.birdType, shed.housingSystem, shed.stockingDensity);
    const norm = sqftPerBird(shed.birdType, shed.housingSystem);
    if (space === null || norm === null || !(space < norm)) return [];
    const source = sourceById(spaceSources[shed.birdType].sqftPerBirdSources[shed.housingSystem]);
    const words = tr('report.tight.house', { house: house.title, space: num(space, 2), less: num(norm - space, 2), pct: num(((norm - space) / norm) * 100), norm: num(norm, 2) });
    const from = source ? ` ${tr('report.tight.source', { source: source.document })}${source.verified ? '' : ` ${tr('report.tight.verify')}`}` : '';
    return [words + from];
  });

  const listed = Boolean(fit) || list.length > 1 || list.some((house) => house.named);
  return { land: fit ? landLines(config, result, fit, tr) : [], houses: listed ? list : [], warnings };
}

function landLines(config: FarmConfig, result: CalculationResult, fit: ReturnType<typeof fitOnLand>, tr: Translate): Array<[string, string]> {
  const land = readLand(config.land)!;
  const sheds = fit.placed.length + fit.unplaced;
  const planner = sourceById('planner-default')!.document;
  const dahd = sourceById('dahd-biosecurity-general-2015')!.document;
  const cpcb = result.siting.find((rule) => rule.id === 'boundary')?.source.document ?? 'CPCB Environmental Guidelines for Poultry Farms';
  const one = sheds === 1;
  const fits = fit.fits
    ? tr(one ? 'report.land.fitsOne' : 'report.land.fits', { n: sheds })
    : `${tr(one ? 'report.land.unplacedOne' : 'report.land.unplaced', { k: fit.unplaced, n: sheds })} ${tr('report.land.method')}`;
  return [
    [tr('report.land.area'), tr('report.land.areaValue', { sqm: num(land.areaSqm, 0), acres: num(land.areaSqm / SQM_PER_ACRE, 2), sqft: num(land.areaSqm * SQFT_PER_SQM, 0) })],
    [tr('report.land.sides'), land.lengthM && land.widthM ? tr('report.land.sidesValue', { a: num(land.lengthM), b: num(land.widthM) }) : tr('report.land.square')],
    [tr('report.land.reserved'), land.reservedSqm ? tr('report.land.sqm', { sqm: num(land.reservedSqm, 0) }) : tr('report.land.nothing')],
    [tr('report.land.fit'), fits],
    [
      tr('report.land.edge'),
      fit.edgeM === limits.edgeGapSmall
        ? tr('report.land.edgeSmall', { m: num(fit.edgeM), birds: num(limits.edgeGapAboveBirds, 0), source: planner })
        : tr('report.land.edgeLarge', { m: num(fit.edgeM), birds: num(limits.edgeGapAboveBirds, 0), source: cpcb }),
    ],
    [tr('report.land.sameGap'), tr('report.land.sameGapValue', { m: num(limits.plannerShedGap), source: planner })],
    [tr('report.land.otherGap'), tr('report.land.otherGapValue', { m: num(limits.birdsGap, 2), source: dahd })],
    [tr('report.land.notCounted'), tr('report.land.notCountedValue')],
  ];
}

/** A line for each house for the first page: a bank officer must not read the farm's cost beside one house's birds. */
export function houseLines(config: FarmConfig, { houses }: LandReport, tr: Translate, between = ' · '): string[] {
  const all = sheds(config);
  return houses.map((house) => {
    const shed = all.find((each) => each.id === house.id)!;
    const words = [house.bird, tr('land.screen.birds', { n: num(house.birds, 0) }), tr(optionKey('housing', shed.housingSystem)), sizeText(house), tr(optionKey('farming', shed.farmingModel))];
    return `${house.title}: ${words.join(between)}`;
  });
}

/** "2 × 30 m × 7 m", and how many of them stand on the land when the land is known. */
export const sizeText = (house: ReportHouse) => `${house.shedCount} × ${num(house.lengthM)} m × ${num(house.widthM)} m`;
export const placedText = (house: ReportHouse, tr: Translate) => {
  if (house.placed === null) return '';
  if (house.shedCount === 1) return tr(house.placed ? 'report.land.placedOne' : 'report.land.notPlacedOne');
  return tr('report.land.placed', { k: house.placed, n: house.shedCount });
};
export const shedsText = (house: ReportHouse, tr: Translate) => sizeText(house) + (house.placed === null ? '' : ` (${placedText(house, tr)})`);

/** The heading over the land and the houses. */
export const landHeading = ({ land }: LandReport, mixed: boolean, tr: Translate) => tr(land.length ? 'report.land.title' : mixed ? 'groups.whole' : 'report.land.houses');
