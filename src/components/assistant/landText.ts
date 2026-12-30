import { asTyped } from '@/lib/farmLand';
import type { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { houses } from '@/lib/shedGroups';
import { SQM_PER_GUNTHA, SQM_PER_SQFT } from '@/lib/startAnswers';
import type { FarmFact } from '@/services/calculation.service';
import { optionKey, type FarmConfig } from '@/types/farm';
import { costFactText, isShownOnly } from './landCostText';
import { rupees } from './words';

/** The guide's words about land, space and houses: the server sends what it found (backend/services/landTalk.js). */

type TranslateFn = ReturnType<typeof useI18n>['t'];

const SQM_PER_ACRE = 4046.86;
/** Where the farmer named no unit, land smaller than this is said in guntha. */
const HALF_ACRE = SQM_PER_ACRE / 2;

/** The units the farmer may give land in, told back as given. */
export type LandUnit = 'acres' | 'guntha' | 'sqft';
const unitBySize = (sqm: number): LandUnit => (sqm < HALF_ACRE ? 'guntha' : 'acres');

/** Two decimals, as the Land part and the report say land; never "0" for land that is there. */
function landNumber(value: number): string {
  const said = value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return said === '0' && value > 0 ? value.toLocaleString('en-IN', { maximumSignificantDigits: 1 }) : said;
}

/** The unit the farmer last named, and the land it was said of. */
export interface LandSaid {
  sqm: number;
  unit: LandUnit;
}
export const unitFor = (sqm: number | undefined, known: LandSaid | null | undefined) => (known && sqm !== undefined && Math.abs(known.sqm - sqm) < 1 ? known.unit : undefined);
const landOf = (facts: FarmFact[] | undefined) => (facts ?? []).map((fact) => Number(fact.haveSqm ?? fact.areaSqm ?? fact.needSqm)).find((sqm) => sqm > 0);
/** The land these facts tell in the farmer's own unit, to be kept for what is said of it later; null when they do not. */
export function landSaidIn(facts: FarmFact[] | undefined): LandSaid | null {
  const unit = facts?.find((fact) => typeof fact.unit === 'string')?.unit as LandUnit | undefined;
  const sqm = landOf(facts);
  return unit && sqm ? { sqm, unit } : null;
}

export function areaText(area: number, t: TranslateFn, unit: LandUnit = unitBySize(area)): string {
  const sqm = asTyped(area);
  if (unit === 'sqft') return t('land.area.sqft', { n: landNumber(sqm / SQM_PER_SQFT < 1 ? sqm / SQM_PER_SQFT : Math.round(sqm / SQM_PER_SQFT)) });
  if (unit === 'guntha') {
    const guntha = landNumber(sqm / SQM_PER_GUNTHA);
    return guntha === '1' ? t('land.area.gunthaOne') : t('land.area.guntha', { n: guntha });
  }
  const acres = landNumber(sqm / SQM_PER_ACRE);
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

/** One unit for all the land of an answer: the farmer's own, now or of the same land before, else by the size of the land. */
export function unitOf(facts: FarmFact[] | undefined, known?: LandSaid | null): LandUnit | undefined {
  const sqm = landOf(facts);
  return landSaidIn(facts)?.unit ?? (facts?.find((fact) => typeof fact.unit === 'string')?.unit as LandUnit | undefined) ?? unitFor(sqm, known) ?? (sqm ? unitBySize(sqm) : undefined);
}

function factText(fact: FarmFact, t: TranslateFn, unit?: LandUnit): string {
  const area = (sqm: number) => areaText(sqm, t, unit);
  const n = (key: string) => formatNumber(Number(fact[key]));
  const bird = () => t(optionKey('bird', String(fact.bird)));
  const sizes = () => ({ sheds: n('sheds'), length: n('lengthM'), width: n('widthM') });
  if (fact.id.startsWith('cost-')) return costFactText(fact, t, area);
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
 * Marathi ends a noun before "वर": "10 गुंठ्यांवर", not "10 गुंठे वर", and a crop added takes its own gender. The words
 * are put together from a sentence and an area or a crop, so it is mended afterwards; other languages have none of these.
 */
export const marathiCases = (text: string) =>
  text
    .replace(/गुंठे ?(?=(?:वर|वरून|वरील)(?![\u0900-\u097f]))/g, 'गुंठ्यां')
    .replace(/गुंठा ?(?=(?:वर|वरून|वरील)(?![\u0900-\u097f]))/g, 'गुंठ्या')
    .replace(/(मका|भात|ऊस|भुईमूग|कापूस|उडीद|तीळ|रस्ता) जोडले/g, '$1 जोडला')
    .replace(/(ज्वारी|नाचणी) जोडले/g, '$1 जोडली');

/** The Hindi verb takes the gender of the crop or use before it: "फसल ... नहीं रहेगी". */
const FEMININE = '(फसल|मूंगफली|ज्वार|रागी|कपास)';
const hindiGenders = (text: string) =>
  text
    .replace(new RegExp(`${FEMININE} जोड़ा।`, 'g'), '$1 जोड़ी।')
    .replace(new RegExp(`${FEMININE} अब आपके फार्म में नहीं रहेगा`, 'g'), '$1 अब आपके फार्म में नहीं रहेगी')
    .replace(new RegExp(`${FEMININE} ([^।]*घटकर [^।]*)होगा`, 'g'), '$1 $2होगी');

export const mendGrammar = (text: string) => hindiGenders(marathiCases(text));

/**
 * What was found, as it is shown and as it is read aloud. `after` (a question, say) is both. What is only shown comes
 * last, so what is spoken stays the start of what is written and the words light up where they are.
 */
export function factsSaid(facts: FarmFact[] | undefined, t: TranslateFn, after = '', known?: LandSaid | null): { text: string; aloud: string; unit?: LandUnit } {
  const unit = unitOf(facts, known);
  const spoken: string[] = [];
  const shown: string[] = [];
  for (const fact of facts ?? []) {
    // A section of the law is read on the screen, never aloud: said after the rest, with what it is the section of.
    const section = fact.id === 'cost-warn' && fact.spoken && fact.section ? String(fact.section) : null;
    const { section: _, ...bare } = fact;
    const said = factText(section ? (bare as FarmFact) : fact, t, unit);
    (SHOWN_ONLY.has(fact.id) || isShownOnly(fact) ? shown : spoken).push(said);
    if (section) shown.push(t(`land.talk.sectionOf.${String(fact.warn)}`, { section }));
  }
  // A question with rules shown after it stands on its own, not buried among them.
  const apart = after && shown.length > 0 ? '\n\n' : ' ';
  const aloud = mendGrammar([spoken.filter(Boolean).join(' '), after].filter(Boolean).join(apart));
  return { text: [aloud, mendGrammar(shown.filter(Boolean).join(' '))].filter(Boolean).join(apart), aloud, unit };
}

/** Everything found, as it is shown. */
export const factsText = (facts: FarmFact[] | undefined, t: TranslateFn) => factsSaid(facts, t).text;
