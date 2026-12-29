import type { useI18n } from '@/context/I18nContext';
import { birdsKept, birdsOnFarm, houseFootprints, houses, openHouse } from '@/lib/shedGroups';
import { tightHouses } from '@/lib/farmLand';
import { fitOnLand } from '@/lib/landFit';
import { FARM_ACTIONS, type FarmAction, type Refusal } from '@/lib/farmActions';
import { changedFields, type FarmState } from '@/lib/farmState';
import { flockSize } from '@/lib/flock';
import { formatINR, formatNumber } from '@/lib/format';
import type { ServerQuestion } from '@/services/calculation.service';
import type { LandPart, LandUse } from '@/types/land';
import { optionKey, type FarmConfig } from '@/types/farm';
import { cropName } from './landCostText';
import { areaText, houseLabel, houseSpoken, type LandUnit, marathiCases } from './landText';
import { compareHouseIds } from '@/lib/houseRules';
import { rupees } from './words';

type TranslateFn = ReturnType<typeof useI18n>['t'];
type ActionSpec = (typeof FARM_ACTIONS)[number];

/** What a farm costs to start and makes in a year, as the calculator worked it out. */
export interface Money {
  financedCostInr: number;
  annualProfitInr: number;
}

/** One question of the guide, with the answers that can also be tapped. */
export interface Asked extends ServerQuestion {
  text: string;
  /** What is read aloud, where that is less than what is written. */
  aloud?: string;
  choices: Array<{ id: string; label: string; actions: FarmAction[] }>;
}

const NAME: Record<string, string> = {
  bird: 'design.tab.birds', housing: 'design.tab.housing', farmingModel: 'design.farmingModel', roof: 'design.tab.roof', roofSheet: 'design.tab.roofSheet', frame: 'design.tab.frame',
  sideWalls: 'design.tab.sideWalls', entry: 'design.tab.entry', feeding: 'design.tab.feeding', cageTiers: 'design.cageTiers', state: 'left.state', district: 'left.district', category: 'design.category',
  length: 'left.length', width: 'left.width', eavesHeight: 'left.eaves', ridgeHeight: 'left.ridge', sheds: 'start.result.shedCount', floorSpace: 'design.stockingDensity', birds: 'assist.row.birds',
  addBirds: 'groups.add', openBirds: 'groups.openName', removeBirds: 'groups.openName',
  addHouse: 'land.name.addHouse', openHouse: 'land.name.openHouse', removeHouse: 'land.name.removeHouse', houseName: 'land.name.houseName',
  landArea: 'land.name.landArea', landLength: 'land.name.landLength', landWidth: 'land.name.landWidth', landReserved: 'land.name.landReserved',
  loanSharePct: 'loan.share', interestPct: 'loan.interest', tenureYears: 'loan.tenure', moratoriumMonths: 'loan.moratorium', loanFrequency: 'loan.frequency',
};
/** The options.* group a choice's values are named under. */
const VALUES: Record<string, string> = {
  bird: 'bird', addBirds: 'bird', openBirds: 'bird', removeBirds: 'bird', housing: 'housing', farmingModel: 'farming', roof: 'roof', roofSheet: 'roofSheet', frame: 'frame', sideWalls: 'sideWalls', entry: 'entry', feeding: 'feeding', category: 'category',
};
const MAX_NAMED = 4;

const specOf = (id: string) => FARM_ACTIONS.find((each) => each.id === id);

/** What an action changes, as the screens call it, without the unit in brackets: the unit is said with the number. */
export function nameOf(id: string, t: TranslateFn): string {
  return t(NAME[id] ?? `assumption.${specOf(id)?.field ?? id}`).replace(/\s*\([^)]*\)/g, '');
}

/** A value with its unit, as it is said: "20 metres", "₹45", "Monitor". */
export function valueOf(id: string, value: unknown, t: TranslateFn): string {
  if (value === null || value === undefined || value === '') return t('order.usual');
  if (VALUES[id]) return t(optionKey(VALUES[id], String(value)));
  if (id === 'loanFrequency') return t(`loan.freq.${String(value)}`);
  if ((id === 'landArea' || id === 'landReserved') && typeof value === 'number') return areaText(value, t);
  if (typeof value !== 'number') return String(value);
  if (id === 'cageTiers') return t('options.cageTiers.n', { n: value });
  const unit = specOf(id)?.unit;
  if (unit === 'inr') return formatINR(value);
  if (unit === 'percent') return `${formatNumber(value)}%`;
  const said = ['m', 'years', 'months', 'days', 'weeks', 'kg', 'sqft-per-bird'].includes(unit ?? '') ? `order.unit.${unit}` : null;
  return said ? t(said, { n: formatNumber(value) }) : formatNumber(value);
}

const flockOf = ({ length, width, birdType, housingSystem, stockingDensity, shedCount }: FarmConfig) =>
  (flockSize({ length, width, birdType, housing: housingSystem, stockingDensity }) ?? 0) * shedCount;

const partOf = (spec: ActionSpec) => (spec.group === 'price' ? 'assumptions' : spec.group === 'loan' ? 'loanTerms' : 'config');
const read = (farm: FarmState, spec: ActionSpec) => (farm[partOf(spec)] as unknown as Record<string, unknown>)[spec.field];

const areaOfAll = (items: Array<{ areaSqm: number }>) => items.reduce((sum, item) => sum + item.areaSqm, 0);

/** The items of `list` that `had` does not hold, each counted once. */
function added<T>(had: T[], list: T[]): T[] {
  const left = had.map((each) => JSON.stringify(each));
  return list.filter((each) => {
    const at = left.indexOf(JSON.stringify(each));
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

function addedPart(part: LandPart, t: TranslateFn, unit?: LandUnit): string {
  const money = part.kind === 'lease' ? part.rentInrPerYear : part.priceInr;
  const key = `land.talk.said.added${part.kind === 'lease' ? 'Lease' : 'Buy'}${money === undefined ? (part.kind === 'lease' ? 'NoRent' : 'NoPrice') : ''}`;
  return t(key, { area: areaText(part.areaSqm, t, unit), amount: formatINR(money ?? 0) });
}

/** The rent, price or lease years a piece did not have before, or has anew. */
function filledText(had: LandPart, has: LandPart, t: TranslateFn, unit?: LandUnit): string[] {
  const area = areaText(has.areaSqm, t, unit);
  const said = (key: string, vars: Record<string, string>) => t(`land.talk.said.${key}`, { area, ...vars });
  const [was, now] = [had, has] as Array<Partial<{ rentInrPerYear: number; priceInr: number; leaseYears: number }>>;
  return [
    now.rentInrPerYear !== undefined && now.rentInrPerYear !== was.rentInrPerYear ? said('rentSet', { amount: formatINR(now.rentInrPerYear) }) : '',
    now.priceInr !== undefined && now.priceInr !== was.priceInr ? said('priceSet', { amount: formatINR(now.priceInr) }) : '',
    now.leaseYears !== undefined && now.leaseYears !== was.leaseYears ? said('yearsSet', { n: formatNumber(now.leaseYears) }) : '',
  ].filter(Boolean);
}

type Piece = { kind: string; areaSqm: number; crop?: string };

/** The same piece or use, whatever its size and figures now are. */
const isSameThing = (a: Piece, b: Piece) => a.kind === b.kind && a.crop === b.crop;

/** Each item that was there, with what is left of it (the identical one first), and the items that are new. */
function paired<T extends Piece>(had: T[], has: T[]) {
  const left: Array<T | null> = [...has];
  const now = had.map((each) => {
    const at = left.findIndex((other) => other !== null && JSON.stringify(other) === JSON.stringify(each));
    return at < 0 ? undefined : left.splice(at, 1, null)[0]!;
  });
  had.forEach((each, i) => {
    if (now[i]) return;
    const at = left.findIndex((other) => other !== null && isSameThing(other, each));
    if (at >= 0) now[i] = left.splice(at, 1, null)[0]!;
  });
  return { now, fresh: left.filter((each): each is T => each !== null) };
}

const thingName = (use: LandUse, t: TranslateFn) => (use.crop ? cropName(use.crop, t).toLowerCase() : t(`land.uses.${use.kind}`));

/** Each lease, purchase and use that is gone or smaller, one sentence each. */
function losses(had: FarmConfig['land'], has: FarmConfig['land'], t: TranslateFn, unit?: LandUnit): string[] {
  const area = (sqm: number) => areaText(sqm, t, unit);
  const of = <T extends Piece>(before: T[], after: T[], key: (item: T) => string, vars: (item: T) => Record<string, string>) => {
    const { now } = paired(before, after);
    return before.flatMap((item, i) => {
      const left = now[i];
      if (!left) return [t(`land.talk.said.removed${key(item)}`, { ...vars(item), area: area(item.areaSqm) })];
      return left.areaSqm < item.areaSqm - 0.5 ? [t(`land.talk.said.cut${key(item)}`, { ...vars(item), from: area(item.areaSqm), area: area(left.areaSqm) })] : [];
    });
  };
  return [
    ...of<LandPart>(had?.parts ?? [], has?.parts ?? [], (part) => (part.kind === 'lease' ? 'Lease' : 'Buy'), () => ({})),
    ...of<LandUse>(had?.uses ?? [], has?.uses ?? [], () => 'Use', (use) => ({ what: thingName(use, t) })),
  ];
}

/** What an action list would drop or cut, said before a yes to it; "" when nothing goes. */
export function lossText(had: FarmConfig, has: FarmConfig, t: TranslateFn, unit?: LandUnit): string {
  return marathiCases(losses(had.land, has.land, t, unit).join(' '));
}

/** What changed in the leased and bought pieces and in what the kept ground is for. */
function piecesText(had: FarmConfig['land'], has: NonNullable<FarmConfig['land']>, t: TranslateFn, unit?: LandUnit): string[] {
  const said: string[] = [];
  const [parts, uses] = [has.parts ?? [], has.uses ?? []];
  const [oldParts, oldUses] = [had?.parts ?? [], had?.uses ?? []];
  const gone = losses(had, has, t, unit);
  if (gone.length > 0) {
    // What went is named piece by piece; what is new beside it is added after.
    const { fresh: newParts } = paired<LandPart>(oldParts, parts);
    const { fresh: newUses } = paired<LandUse>(oldUses, uses);
    return [
      ...gone,
      ...newParts.map((part) => addedPart(part, t, unit)),
      ...newUses.map((use) => t('land.talk.said.addedUse', { what: thingName(use, t), area: areaText(use.areaSqm, t, unit) })),
    ];
  }
  if (JSON.stringify(parts) !== JSON.stringify(oldParts)) {
    const fresh = added(oldParts, parts);
    // Pieces only added are named one by one; anything else (a cut, a removal) by what they come to.
    if (fresh.length > 0 && parts.length === oldParts.length + fresh.length) {
      said.push(...fresh.map((part) => addedPart(part, t, unit)));
    } else if (parts.length === oldParts.length && parts.every((part, i) => part.kind === oldParts[i].kind && part.areaSqm === oldParts[i].areaSqm)) {
      // A figure given to a piece that was there: what was filled in.
      parts.forEach((part, i) => said.push(...filledText(oldParts[i], part, t, unit)));
    } else said.push(t('land.talk.said.parts', { area: areaText(areaOfAll(parts), t, unit) }));
  }
  if (JSON.stringify(uses) !== JSON.stringify(oldUses)) {
    const fresh = added(oldUses, uses);
    if (fresh.length > 0 && uses.length === oldUses.length + fresh.length) {
      for (const use of fresh) said.push(t('land.talk.said.addedUse', { what: thingName(use, t), area: areaText(use.areaSqm, t, unit) }));
    } else said.push(t('land.talk.said.uses', { area: areaText(areaOfAll(uses), t, unit) }));
  }
  return said;
}

/** What is said of the land when it changed. */
function landText({ config: { land: had } }: FarmState, { config: { land } }: FarmState, t: TranslateFn, unit?: LandUnit): string {
  if (JSON.stringify(had) === JSON.stringify(land)) return '';
  if (!land) return [t('land.said.noLand'), ...losses(had, land, t, unit)].join(' ');
  const kept = land.reservedSqm ?? 0;
  const size = land.lengthM && land.widthM
    ? t('land.said.sides', { length: formatNumber(land.lengthM), width: formatNumber(land.widthM) })
    : t('land.said.area', { area: areaText(land.areaSqm, t, unit) });
  const resized = !had || had.areaSqm !== land.areaSqm || had.lengthM !== land.lengthM || had.widthM !== land.widthM;
  const reserved = kept !== (had?.reservedSqm ?? 0) ? t('land.said.reserved', { area: areaText(kept, t, unit) }) : '';
  const pieces = piecesText(had, land, t, unit);
  // Of a change of the pieces alone, the land's size is not said again.
  return [resized || (!reserved && pieces.length === 0) ? size : '', reserved, ...pieces].filter(Boolean).join(' ');
}

/** What is different about the farm now, also what followed by itself (another bird brings its own feeding). */
export function changeText(farm: FarmState, after: FarmState, t: TranslateFn, aloud = false, unit?: LandUnit): string {
  return marathiCases(changedText(farm, after, t, aloud, unit));
}

function changedText(farm: FarmState, after: FarmState, t: TranslateFn, aloud: boolean, unit?: LandUnit): string {
  const [had, has] = [birdsKept(farm.config), birdsKept(after.config)];
  const [count, next] = [houses(farm.config).length, houses(after.config).length];
  const bird = (value: string) => t(optionKey('bird', value));
  const land = landText(farm, after, t, unit);
  const with_ = (...said: string[]) => [land, ...said].filter(Boolean).join(' ');
  // Houses added or taken away; with as many houses as before, another bird is a change in the open house, told below.
  if (next !== count) {
    // Sheds of another bird: what else changed is told about the sheds that are open now.
    const added = next > count ? has.filter((each) => !had.includes(each)) : [];
    if (added.length > 0) return with_(...added.map((each) => t('order.addedBirds', { bird: bird(each) })), t('order.holds', { n: formatNumber(birdsOnFarm(after.config)) }));
    const removed = next < count ? had.filter((each) => !has.includes(each)) : [];
    if (removed.length > 0) return with_(...removed.map((each) => t('order.removedBirds', { bird: bird(each) })));
    // Another house of a bird the farm keeps already.
    const said = next > count ? 'land.said.addedHouse' : 'land.said.removedHouse';
    return with_(t(next === 1 ? 'land.said.removedToOne' : said, { n: formatNumber(next) }), t('order.holds', { n: formatNumber(birdsOnFarm(after.config)) }));
  }
  const opened = farm.config.id === after.config.id ? null : openHouse(farm, after.config.id);
  const before = opened ?? farm;
  const fields = new Set(changedFields(before, after));
  // Another bird or way of selling brings a whole set of usual prices: said in one sentence, not one by one.
  const newPrices = fields.has('config.birdType') || fields.has('config.farmingModel');
  const said = FARM_ACTIONS.filter((spec) => spec.kind !== 'birds' && spec.group !== 'groups' && fields.has(`${partOf(spec)}.${spec.field}`) && (spec.group === 'settings' || !newPrices))
    .slice(0, MAX_NAMED)
    .map((spec) => t('order.changed', { what: nameOf(spec.id, t), to: valueOf(spec.id, read(after, spec), t), from: valueOf(spec.id, read(before, spec), t) }));
  if (opened) {
    const other = farm.config.birdType !== after.config.birdType;
    said.unshift(other ? t('order.openedBirds', { bird: bird(after.config.birdType) }) : t('land.said.openedHouse', { house: (aloud ? houseSpoken : houseLabel)(after.config, after.config.id, t) }));
  }
  if (before.config.name !== after.config.name) {
    // A hosted voice is given what is read aloud, and is never given the name.
    const named = aloud ? t('land.said.namedQuiet') : t('land.said.named', { name: after.config.name ?? '' });
    said.push(after.config.name ? named : t('land.said.unnamed'));
  }
  // With several houses another bird is a change in one of them: which one is said.
  if (!opened && next > 1 && before.config.birdType !== after.config.birdType) said.push(t('land.said.changedHouse', { house: (aloud ? houseSpoken : houseLabel)(after.config, after.config.id, t) }));
  // "The farm" holds the birds of all its houses.
  const total = birdsOnFarm(after.config);
  if (total !== birdsOnFarm(farm.config) || flockOf(after.config) !== flockOf(before.config)) said.push(t('order.holds', { n: formatNumber(total) }));
  if (newPrices) said.push(t('order.newPrices'));
  return with_(...said);
}

/** Said after an order that leaves the sheds not fitting the farm's land. `said` is the rest of the reply, which may say it already. */
export function misfitText(before: FarmState, after: FarmState, t: TranslateFn, said = ''): string {
  const { land } = after.config;
  if (!land) return '';
  const ground = (farm: FarmState) => JSON.stringify([farm.config.land, houseFootprints(farm.config).map((each) => [each.length, each.width, each.shedCount])]);
  if (fitOnLand(land, houseFootprints(after.config)).fits) return '';
  // Sheds that fitted and do not now are told whatever changed: another bird, or more birds, may need a wider gap. On
  // land that was too small already, only a change of the sheds or the land is.
  const fitted = !before.config.land || fitOnLand(before.config.land, houseFootprints(before.config)).fits;
  if (!fitted && ground(before) === ground(after)) return '';
  const misfit = t('land.fact.now-misfit');
  return said.includes(misfit) || said.includes(t('land.fact.house-misfit')) ? '' : misfit;
}

/** Said after an order that gives a house's birds less than the usual space, or less than before: what it brings. */
export function tightText(before: FarmState, after: FarmState, t: TranslateFn): string {
  const had = new Map(tightHouses(before.config).map((house) => [house.id, house.sqftPerBird]));
  return tightHouses(after.config).some((house) => house.sqftPerBird < (had.get(house.id) ?? Infinity)) ? t('land.screen.tightMore') : '';
}

/** What a change did to the money. */
export function moneyText(before: Money | null, after: Money, t: TranslateFn): string {
  const year = (money: Money) => t(money.annualProfitInr < 0 ? 'assist.loss' : 'assist.profit', { amount: rupees(money.annualProfitInr, t) });
  if (!before) return t('order.yearOnly', { after: year(after) });
  const cost = after.financedCostInr - before.financedCostInr;
  const said = [
    Math.abs(cost) >= 1000 ? t(cost < 0 ? 'assist.costLess' : 'assist.costMore', { amount: rupees(cost, t) }) : '',
    Math.abs(after.annualProfitInr - before.annualProfitInr) >= 1 ? t('order.year', { after: year(after), before: year(before) }) : '',
  ].filter(Boolean);
  return said.join(' ') || t('order.sameMoney');
}

/** Why an order was not carried out, and what can be done instead: the limit, or the choices that do suit. */
export function refusalQuestion({ action, reason, limits, suits }: Refusal, actions: FarmAction[], farm: FarmState, t: TranslateFn): Asked {
  const id = action.action;
  const what = nameOf(id, t);
  /** The whole order with this one part put right, so nothing else that was said is lost. */
  const instead = (to: string | number) => (actions.includes(action) ? actions.map((each) => (each === action ? { action: id, to } : each)) : [...actions, { action: id, to }]);
  const spec = specOf(id);
  // A list has no one value to put right.
  if (id === 'landParts' || id === 'landUses') return { id: 'refused', text: t('land.talk.listRefused'), choices: [] };
  if (reason === 'outside-limits' && limits && spec) {
    const now = id === 'birds' ? flockOf(farm.config) : Number(read(farm, spec));
    const asked = typeof action.to === 'number' ? action.to : now + (action.by ?? 0);
    const limit = asked > limits.max ? limits.max : limits.min;
    const range = { what, min: valueOf(id, limits.min, t), max: valueOf(id, limits.max, t), limit: valueOf(id, limit, t) };
    return {
      id: 'limit',
      text: t(id === 'birds' ? 'order.birdLimit' : 'order.limit', range),
      choices: [
        { id: 'yes', label: t('order.makeIt', { limit: range.limit }), actions: instead(limit) },
        { id: 'no', label: t('order.leaveIt'), actions: [] },
      ],
    };
  }
  if (reason === 'whole-number') return { id: 'refused', text: t('order.wholeNumber', { what }), choices: [] };
  // Several houses keep the bird named: which one is asked, and the order goes to that house.
  const ids = new Set(houses(farm.config).map((each) => each.id));
  if (suits?.length && suits.every((value) => ids.has(String(value)))) {
    const one = id.startsWith('remove') ? 'removeHouse' : 'openHouse';
    const choose = (to: string) => actions.map((each) => (each === action ? { action: one, to } : each));
    return { id: 'which-house', text: t('order.ask.which-house'), choices: suits.map(String).sort(compareHouseIds).map((value) => ({ id: value, label: houseLabel(farm.config, value, t), actions: choose(value) })) };
  }
  const now = spec ? read(farm, spec) : undefined;
  const others = (suits ?? []).filter((value) => value !== now).slice(0, MAX_NAMED);
  const label = (value: string | number) => valueOf(id, value, t);
  if (others.length === 0 || id === 'state' || id === 'district') return { id: 'refused', text: t('order.notHere', { what }), choices: [] };
  return {
    id: 'suits',
    text: t('order.doesNotSuit', { what, choice: action.to === undefined ? '' : label(action.to as string | number), others: others.map(label).join(', ') }),
    choices: others.map((value) => ({ id: String(value), label: label(value), actions: instead(value) })),
  };
}

const ACTION_CHOICES = new Set(['length', 'width', 'eavesHeight', 'ridgeHeight', 'birds']);

/** The server's question in words. */
export function questionText(question: ServerQuestion, t: TranslateFn, config?: FarmConfig): Asked {
  const ofLand = question.id.startsWith('land-cost-');
  const label = (id: string) => {
    if (ofLand) return t(`land.talk.choice.${id}`);
    if (question.id === 'which-state') return id;
    if (question.id === 'which-house' && config) return houseLabel(config, id, t);
    if (question.id === 'cage-or-floor' || question.id === 'land-layer') return t(optionKey('bird', id));
    return ACTION_CHOICES.has(id) ? nameOf(id, t) : t(`order.choice.${id}`);
  };
  return {
    ...question,
    text: ofLand ? t(`land.talk.ask.${question.id}`) : t(`order.ask.${question.id}`, { what: question.expects ? nameOf(question.expects, t) : '' }),
    choices: question.choices.map((each) => ({ ...each, label: label(each.id) })),
  };
}
