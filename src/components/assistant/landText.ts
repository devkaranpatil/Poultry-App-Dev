import type { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { houses } from '@/lib/shedGroups';
import type { FarmFact } from '@/services/calculation.service';
import { optionKey, type FarmConfig } from '@/types/farm';
import { rupees } from './words';

/** The guide's words about land, space and houses: the server sends what it found (backend/services/landTalk.js). */

type TranslateFn = ReturnType<typeof useI18n>['t'];

const SQM_PER_ACRE = 4046.86;
/** Smaller land than this is said in square metres. */
const HALF_ACRE = SQM_PER_ACRE / 2;

export function areaText(sqm: number, t: TranslateFn): string {
  if (sqm < HALF_ACRE) return t('land.area.sqm', { n: formatNumber(Math.round(sqm)) });
  const acres = formatNumber(sqm / SQM_PER_ACRE);
  return acres === '1' ? t('land.area.acre') : t('land.area.acres', { n: acres });
}

/** A house as it is named aloud: the farmer's own name for it, shown as text only, else its number and bird. */
export function houseLabel(config: FarmConfig, id: string, t: TranslateFn): string {
  const all = houses(config);
  const at = all.findIndex((each) => each.id === id);
  if (at < 0) return id;
  return all[at].name ?? t('land.house', { n: at + 1, bird: t(optionKey('bird', all[at].birdType)) });
}

function factText(fact: FarmFact, t: TranslateFn): string {
  const n = (key: string) => formatNumber(Number(fact[key]));
  const bird = () => t(optionKey('bird', String(fact.bird)));
  const sizes = () => ({ sheds: n('sheds'), length: n('lengthM'), width: n('widthM') });
  switch (fact.id) {
    case 'space': {
      const source = t(`land.source.${String(fact.source)}`);
      return fact.sqft === fact.normSqft ? t('land.fact.space', { sqft: n('sqft'), source }) : t('land.fact.spaceOwn', { sqft: n('sqft'), norm: n('normSqft'), source });
    }
    case 'shed': {
      const key = fact.said ? 'land.fact.shedSaid' : fact.sheds === 1 ? 'land.fact.shedOne' : 'land.fact.sheds';
      return t(key, { ...sizes(), birds: n('birds'), bird: bird() });
    }
    case 'shed-asked':
      return t(fact.fits ? 'land.fact.shedAskedYes' : 'land.fact.shedAskedNo', { asked: n('asked') });
    case 'land-most': {
      const most = t('land.fact.most', { area: areaText(Number(fact.areaSqm), t), birds: n('birds'), bird: bird(), ...sizes() });
      if (fact.costInr === undefined) return most;
      const year = t(Number(fact.yearInr) < 0 ? 'assist.loss' : 'assist.profit', { amount: rupees(Number(fact.yearInr), t) });
      return `${most} ${t('land.fact.money', { cost: rupees(Number(fact.costInr), t), year })}`;
    }
    case 'asked-fit': {
      const about = { asked: n('asked'), bird: bird(), area: areaText(Number(fact.areaSqm), t) };
      return fact.fits ? t('land.fact.askedYes', { ...about, ...sizes() }) : t('land.fact.askedNo', about);
    }
    case 'land-needed':
    case 'land-short': {
      const need = Number(fact.needSqm);
      const have = Number(fact.haveSqm);
      const plot = t(fact.id === 'land-short' ? 'land.fact.short' : 'land.fact.needed', { need: areaText(need, t), have: areaText(have, t) });
      // A long thin plot can be larger than the square one and still not take the sheds.
      return `${plot} ${need > have ? t('land.fact.shortBy', { short: areaText(need - have, t) }) : t('land.fact.shape')}`;
    }
    case 'land-enough':
      return t('land.fact.enough', { birds: n('birds'), area: areaText(Number(fact.areaSqm), t) });
    case 'no-room':
    case 'by-profit':
      return t(`land.fact.${fact.id}`, { area: areaText(Number(fact.areaSqm), t) });
    case 'reserved':
      return t('land.fact.reserved', { area: areaText(Number(fact.sqm), t) });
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

/** Everything found, in the order the server gives it. */
export const factsText = (facts: FarmFact[] | undefined, t: TranslateFn) => (facts ?? []).map((fact) => factText(fact, t)).join(' ');
