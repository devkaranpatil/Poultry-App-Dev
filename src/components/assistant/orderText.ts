import type { useI18n } from '@/context/I18nContext';
import { birdsKept, openBirds } from '@/lib/shedGroups';
import { FARM_ACTIONS, type FarmAction, type Refusal } from '@/lib/farmActions';
import { changedFields, type FarmState } from '@/lib/farmState';
import { flockSize } from '@/lib/flock';
import { formatINR, formatNumber } from '@/lib/format';
import type { ServerQuestion } from '@/services/calculation.service';
import { optionKey, type FarmConfig } from '@/types/farm';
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
  choices: Array<{ id: string; label: string; actions: FarmAction[] }>;
}

const NAME: Record<string, string> = {
  bird: 'design.tab.birds', housing: 'design.tab.housing', farmingModel: 'design.farmingModel', roof: 'design.tab.roof', roofSheet: 'design.tab.roofSheet', frame: 'design.tab.frame',
  sideWalls: 'design.tab.sideWalls', entry: 'design.tab.entry', feeding: 'design.tab.feeding', cageTiers: 'design.cageTiers', state: 'left.state', district: 'left.district', category: 'design.category',
  length: 'left.length', width: 'left.width', eavesHeight: 'left.eaves', ridgeHeight: 'left.ridge', sheds: 'start.result.shedCount', floorSpace: 'design.stockingDensity', birds: 'assist.row.birds',
  addBirds: 'groups.add', openBirds: 'groups.openName', removeBirds: 'groups.openName',
  addHouse: 'groups.add', openHouse: 'groups.openName', removeHouse: 'groups.openName', houseName: 'groups.openName',
  landArea: 'start.result.landAvailable', landLength: 'left.length', landWidth: 'left.width', landReserved: 'start.result.landAvailable',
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

/** What is different about the farm now, also what followed by itself (another bird brings its own feeding). */
export function changeText(farm: FarmState, after: FarmState, t: TranslateFn): string {
  const [had, has] = [birdsKept(farm.config), birdsKept(after.config)];
  const bird = (value: string) => t(optionKey('bird', value));
  // Sheds of another bird: what else changed is told about the sheds that are open now.
  if (has.length > had.length) {
    const added = has.filter((each) => !had.includes(each));
    return [...added.map((each) => t('order.addedBirds', { bird: bird(each) })), t('order.holds', { n: formatNumber(flockOf(after.config)) })].join(' ');
  }
  if (has.length < had.length) return had.filter((each) => !has.includes(each)).map((each) => t('order.removedBirds', { bird: bird(each) })).join(' ');
  const opened = farm.config.birdType === after.config.birdType ? null : openBirds(farm, after.config.birdType);
  const before = opened ?? farm;
  const fields = new Set(changedFields(before, after));
  // Another bird or way of selling brings a whole set of usual prices: said in one sentence, not one by one.
  const newPrices = fields.has('config.birdType') || fields.has('config.farmingModel');
  const said = FARM_ACTIONS.filter((spec) => spec.kind !== 'birds' && spec.group !== 'groups' && fields.has(`${partOf(spec)}.${spec.field}`) && (spec.group === 'settings' || !newPrices))
    .slice(0, MAX_NAMED)
    .map((spec) => t('order.changed', { what: nameOf(spec.id, t), to: valueOf(spec.id, read(after, spec), t), from: valueOf(spec.id, read(before, spec), t) }));
  if (opened) said.unshift(t('order.openedBirds', { bird: bird(after.config.birdType) }));
  const birds = flockOf(after.config);
  if (birds !== flockOf(before.config)) said.push(t('order.holds', { n: formatNumber(birds) }));
  if (newPrices) said.push(t('order.newPrices'));
  return said.join(' ');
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
export function questionText(question: ServerQuestion, t: TranslateFn): Asked {
  const label = (id: string) => {
    if (question.id === 'which-state') return id;
    if (question.id === 'cage-or-floor') return t(optionKey('bird', id));
    return ACTION_CHOICES.has(id) ? nameOf(id, t) : t(`order.choice.${id}`);
  };
  return {
    ...question,
    text: t(`order.ask.${question.id}`, { what: question.expects ? nameOf(question.expects, t) : '' }),
    choices: question.choices.map((each) => ({ ...each, label: label(each.id) })),
  };
}
