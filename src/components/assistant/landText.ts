import type { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { houses } from '@/lib/shedGroups';
import { SQM_PER_GUNTHA, SQM_PER_SQFT } from '@/lib/startAnswers';
import type { FarmFact } from '@/services/calculation.service';
import { optionKey, type FarmConfig } from '@/types/farm';
import { rupees } from './words';

/** The guide's words about land, space and houses: the server sends what it found (backend/services/landTalk.js). */

type TranslateFn = ReturnType<typeof useI18n>['t'];

const SQM_PER_ACRE = 4046.86;
/** Where the farmer named no unit, land smaller than this is said in guntha. */
const HALF_ACRE = SQM_PER_ACRE / 2;

/** The units the farmer may give land in, told back as given. */
export type LandUnit = 'acres' | 'guntha' | 'sqft';
const unitBySize = (sqm: number): LandUnit => (sqm < HALF_ACRE ? 'guntha' : 'acres');

export function areaText(sqm: number, t: TranslateFn, unit: LandUnit = unitBySize(sqm)): string {
  if (unit === 'sqft') return t('land.area.sqft', { n: formatNumber(Math.round(sqm / SQM_PER_SQFT)) });
  if (unit === 'guntha') {
    const guntha = formatNumber(sqm / SQM_PER_GUNTHA);
    return guntha === '1' ? t('land.area.gunthaOne') : t('land.area.guntha', { n: guntha });
  }
  const acres = formatNumber(sqm / SQM_PER_ACRE);
  return acres === '1' ? t('land.area.acre') : t('land.area.acres', { n: acres });
}

/**
 * A house by its place in the farm's list and its bird. This is what may be read aloud: a hosted voice is given what
 * is spoken, and the farmer's own name for a house is promised to no one.
 */
export function houseSpoken(config: FarmConfig, id: string, t: TranslateFn): string {
  const all = houses(config);
  const at = all.findIndex((each) => each.id === id);
  return at < 0 ? id : t('land.house', { n: at + 1, bird: t(optionKey('bird', all[at].birdType)) });
}

/** A house as it is shown on the screen: with the farmer's own name for it, as text only, where it has one. */
export function houseLabel(config: FarmConfig, id: string, t: TranslateFn): string {
  const all = houses(config);
  const at = all.findIndex((each) => each.id === id);
  const name = all[at]?.name;
  return name ? t('land.house.named', { n: at + 1, name }) : houseSpoken(config, id, t);
}

/** One unit for all the land of an answer: the farmer's own, else by the size of the land spoken of. */
export function unitOf(facts: FarmFact[] | undefined): LandUnit | undefined {
  const given = facts?.find((fact) => typeof fact.unit === 'string')?.unit as LandUnit | undefined;
  if (given) return given;
  const sizes = (facts ?? []).map((fact) => Number(fact.haveSqm ?? fact.areaSqm ?? fact.needSqm)).filter((sqm) => sqm > 0);
  return sizes.length > 0 ? unitBySize(sizes[0]) : undefined;
}

function factText(fact: FarmFact, t: TranslateFn, unit?: LandUnit): string {
  const area = (sqm: number) => areaText(sqm, t, unit);
  const n = (key: string) => formatNumber(Number(fact[key]));
  const bird = () => t(optionKey('bird', String(fact.bird)));
  const sizes = () => ({ sheds: n('sheds'), length: n('lengthM'), width: n('widthM') });
  switch (fact.id) {
    case 'space': {
      const source = t(`land.source.${String(fact.source)}`);
      // Only a confirmed figure is called official.
      const own = fact.sqft !== fact.normSqft;
      const key = fact.verified === false ? (own ? 'land.fact.spaceOwnUnconfirmed' : 'land.fact.spaceUnconfirmed') : own ? 'land.fact.spaceOwn' : 'land.fact.space';
      return t(key, { sqft: n('sqft'), norm: n('normSqft'), source });
    }
    case 'shed': {
      const key = fact.said ? 'land.fact.shedSaid' : fact.sheds === 1 ? 'land.fact.shedOne' : 'land.fact.sheds';
      return t(key, { ...sizes(), birds: n('birds'), bird: bird() });
    }
    case 'shed-asked':
      return t(fact.fits ? 'land.fact.shedAskedYes' : 'land.fact.shedAskedNo', { asked: n('asked') });
    case 'land-most': {
      const size = { area: area(Number(fact.areaSqm)), birds: n('birds'), bird: bird(), ...sizes() };
      // With other houses the farm's total is said, and what of it is the open house's.
      const total = fact.totalBirds === undefined ? null : n('totalBirds');
      const most = total === null ? t(fact.sheds === 1 ? 'land.fact.mostOne' : 'land.fact.most', size) : t(fact.sheds === 1 ? 'land.fact.mostFarmOne' : 'land.fact.mostFarm', { ...size, total });
      if (fact.costInr === undefined) return most;
      const year = t(Number(fact.yearInr) < 0 ? 'assist.loss' : 'assist.profit', { amount: rupees(Number(fact.yearInr), t) });
      return `${most} ${t(total === null ? 'land.fact.money' : 'land.fact.moneyFarm', { cost: rupees(Number(fact.costInr), t), year })}`;
    }
    case 'farm-after': {
      const year = t(Number(fact.yearInr) < 0 ? 'assist.loss' : 'assist.profit', { amount: rupees(Number(fact.yearInr), t) });
      return `${t('land.fact.farmAfter', { birds: n('birds') })} ${t('land.fact.moneyFarm', { cost: rupees(Number(fact.costInr), t), year })}`;
    }
    case 'asked-open':
      return t('land.fact.askedOpen', { asked: n('asked') });
    case 'whole-farm':
      return t('land.fact.wholeFarm');
    case 'asked-fit': {
      const about = { asked: n('asked'), bird: bird(), area: area(Number(fact.areaSqm)) };
      if (fact.fits) return t(fact.sheds === 1 ? 'land.fact.askedYesOne' : 'land.fact.askedYes', { ...about, ...sizes() });
      return t(fact.usual ? 'land.fact.askedNoUsual' : fact.asNow ? 'land.fact.askedNoAsNow' : 'land.fact.askedNo', about);
    }
    case 'land-needed':
    case 'land-short': {
      const need = Number(fact.needSqm);
      const have = Number(fact.haveSqm);
      const plot = t(fact.id === 'land-short' ? 'land.fact.short' : 'land.fact.needed', { need: area(need), have: area(have) });
      // A long thin plot can be larger than the square one and still not take the sheds.
      return `${plot} ${need > have ? t('land.fact.shortBy', { short: area(need - have) }) : t('land.fact.shape')}`;
    }
    case 'no-more':
      return t('land.fact.no-more', { birds: n('birds') });
    case 'keep-now':
      return t('land.fact.keepNow', { birds: n('birds') });
    case 'land-need':
      return t('land.fact.needFor', { asked: n('asked'), bird: bird(), need: areaText(Number(fact.needSqm), t) });
    case 'land-enough':
      return t('land.fact.enough', { birds: n('birds'), area: area(Number(fact.areaSqm)) });
    case 'no-room':
    case 'by-profit':
    case 'for-land':
      return t(`land.fact.${fact.id}`, { area: area(Number(fact.areaSqm)) });
    case 'kept-ground':
      return t(fact.holds ? 'land.fact.keptChoice' : 'land.fact.kept-ground', { area: area(Number(fact.sqm)) });
    case 'money-limit':
      return t('land.fact.money-limit', { cost: rupees(Number(fact.costInr), t) });
    case 'reserved':
      return t(`land.fact.${fact.id}`, { area: area(Number(fact.sqm)) });
    case 'can-add-house':
      return t('land.fact.canAdd', { max: n('max'), houses: n('houses'), bird: bird(), birds: n('birds') });
    case 'more-loses':
      return t('assist.moreLoses');
    case 'planner-ceiling':
    case 'shed-limit':
    case 'houses-full':
      return t(`land.fact.${fact.id}`, { max: n('max') });
    case 'land-too-big':
      return t('land.fact.land-too-big', { acres: n('acres') });
    default:
      return t(`land.fact.${fact.id}`);
  }
}

/** Shown with an answer and left out of what is read aloud, so a spoken answer stays short. */
const SHOWN_ONLY = new Set(['not-counted', 'assumed-square']);

/**
 * What was found, as it is shown and as it is read aloud. `after` (a question, say) is both. What is only shown comes
 * last, so what is spoken stays the start of what is written and the words light up where they are.
 */
export function factsSaid(facts: FarmFact[] | undefined, t: TranslateFn, after = ''): { text: string; aloud: string; unit?: LandUnit } {
  const unit = unitOf(facts);
  const spoken: string[] = [];
  const shown: string[] = [];
  // The note on a long thin plot follows the size of the square one.
  const shape = t('land.fact.shape');
  for (const fact of facts ?? []) {
    const said = factText(fact, t, unit);
    if (SHOWN_ONLY.has(fact.id)) shown.push(said);
    else if (said.endsWith(shape)) {
      spoken.push(said.slice(0, -shape.length).trim());
      shown.push(shape);
    } else spoken.push(said);
  }
  const aloud = [...spoken, after].filter(Boolean).join(' ');
  return { text: [aloud, ...shown].filter(Boolean).join(' '), aloud, unit };
}

/** Everything found, as it is shown. */
export const factsText = (facts: FarmFact[] | undefined, t: TranslateFn) => factsSaid(facts, t).text;
