import type { useI18n } from '@/context/I18nContext';
import { formatINR, formatNumber } from '@/lib/format';
import { CROPS } from '@/lib/cropPlan';
import { landMissing } from '@/lib/landMissing';
import type { FarmFact } from '@/services/calculation.service';
import { optionKey } from '@/types/farm';
import type { FarmLand } from '@/types/land';

/** The guide's words about paying for land and farming beside the sheds (backend/services/landCostTalk.js). */

type TranslateFn = ReturnType<typeof useI18n>['t'];

/** Crops with water figures have their names with the drawing of the land; the others only here. */
const WITH_FIGURES = new Set<string>(CROPS.map((crop) => crop.id));
export const cropName = (id: unknown, t: TranslateFn) => t(WITH_FIGURES.has(String(id)) ? `land.crop.${String(id)}` : `land.talk.crop.${String(id)}`);

/** That rents and prices not given are not counted; '' when none is missing. */
function uncountedText(rents: number, prices: number, t: TranslateFn): string {
  const said = (count: number, one: string, many: string) => (count > 0 ? t(`land.talk.${count === 1 ? one : many}`, { n: formatNumber(count) }) : '');
  return [said(rents, 'noRent', 'noRents'), said(prices, 'noPrice', 'noPrices')].filter(Boolean).join(' ');
}

/** Said beside every year's profit of a farm with such land. */
export function missingText(land: FarmLand | null | undefined, t: TranslateFn): string {
  const { rents, prices } = landMissing(land);
  return uncountedText(rents, prices, t);
}

/** The server marks the warnings that are read aloud; the other rules of leasing, with their Act, are on the screen only. */
export const isShownOnly = (fact: FarmFact) => fact.id === 'cost-law-act' || (fact.id === 'cost-warn' && !fact.spoken);

/** A capital to begin with; Devanagari has none and is left as it is. */
const capital = (said: string) => said.charAt(0).toUpperCase() + said.slice(1);

export function costFactText(fact: FarmFact, t: TranslateFn, area: (sqm: number) => string): string {
  return capital(wordsFor(fact, t, area));
}

function wordsFor(fact: FarmFact, t: TranslateFn, area: (sqm: number) => string): string {
  const say = (key: string, vars?: Record<string, string | number>) => t(`land.talk.${key}`, vars);
  const num = (key: string) => formatNumber(Number(fact[key]));
  const money = (key: string) => formatINR(Number(fact[key]));
  const ground = (key = 'areaSqm') => area(Number(fact[key]));
  const year = (key: string) => t(Number(fact[key]) < 0 ? 'assist.loss' : 'assist.profit', { amount: formatINR(Math.abs(Number(fact[key]))) });
  // A crop inside a sentence is small; a sentence that begins with it gets its capital back.
  const crop = () => cropName(fact.crop, t).toLowerCase();
  const join = (...said: string[]) => said.filter(Boolean).map(capital).join(' ');
  const list = (group: string, ids: unknown) => (ids as string[]).map((id) => say(`${group}.${id}`)).join(', ');
  const both = (group: string, ids: unknown) => (ids as string[]).map((id) => say(`${group}.${id}`)).join(` ${say('and')} `);

  switch (fact.id) {
    case 'cost-uncounted':
      return uncountedText(Number(fact.rents), Number(fact.prices), t);
    case 'cost-add-part':
    case 'cost-had-part': {
      const kind = fact.kind === 'buy' ? 'Buy' : 'Lease';
      const vars = { area: ground(), amount: money('amountInr'), total: ground('totalSqm') };
      const said = say(`${fact.id === 'cost-had-part' ? 'had' : 'add'}${kind}`, vars);
      return join(said, fact.years ? say('forYears', { n: num('years') }) : '');
    }
    case 'cost-fill-part': {
      const kind = fact.kind === 'buy' ? 'Buy' : 'Lease';
      return join(say(`fill${kind}`, { area: ground(), amount: money('amountInr') }), fact.years ? say('forYears', { n: num('years') }) : '');
    }
    case 'cost-crop-unnamed':
      return say('crop-unnamed', { crop: crop() });
    case 'cost-year-after':
      return say('yearAfter', { before: year('beforeInr'), after: year('yearInr') });
    case 'cost-less-room':
      return say('lessRoom', { asked: ground('askedSqm'), area: ground() });
    case 'cost-add-crop': {
      const vars = { crop: crop(), area: ground() };
      return fact.irrigation ? say('addCropWatered', { ...vars, how: t(`land.uses.${String(fact.irrigation)}`) }) : say('addCrop', vars);
    }
    case 'cost-crop-already':
      return say('cropAlready', { crop: crop(), area: ground() });
    case 'cost-kept':
      return say('kept', { area: ground('sqm'), from: ground('fromSqm') });
    case 'cost-no-room':
      return say('noRoom', { area: ground() });
    case 'cost-crop-nofigure':
      return say('cropNoFigure', { crop: crop() });
    case 'cost-water-crop':
      return say('waterCrop', { crop: crop(), area: ground(), day: num('litresDay'), season: num('litresSeason') });
    case 'cost-water-birds':
      return say('waterBirds', { day: num('litresDay') });
    case 'cost-water-total':
      return say('waterTotal', { day: num('litresDay') });
    case 'cost-pump':
    case 'cost-pump-over':
      return say(fact.id === 'cost-pump' ? 'pump' : 'pumpOver', { litres: num('litresHour'), hours: num('hours') });
    case 'cost-manure':
      return say('manure', { tonnes: num('tonnes'), n: num('n'), p: num('p'), k: num('k') });
    case 'cost-manure-acres': {
      const short = fact.short as unknown as string[];
      return join(say(fact.pct ? 'manureAcresShare' : 'manureAcres', { ...(fact.pct ? { pct: num('pct') } : {}),  nutrient: say(`nutrient.${String(fact.limitedBy)}`), area: ground(), crop: crop() }), short.length ? say('manureShort', { list: both('nutrient', short) }) : '');
    }
    case 'cost-manure-share':
      return Number(fact.pct) > 0 ? say('manureShare', { pct: num('pct') }) : say('manureShareNone');
    case 'cost-drip': {
      // Which ground it is for, said once: one's own, a lease long enough, and what a shorter lease does not get.
      const which = !fact.own ? 'dripLeasedOnly' : fact.barred ? 'dripOwnOnly' : fact.leased ? 'dripOnLease' : '';
      return join(say('drip', { small: num('small'), other: num('other') }), which ? say(which) : '', say('dripOnce'));
    }
    case 'cost-drip-lease':
      return say('dripLease', { years: num('years') });
    case 'cost-beside': {
      const kept = Number(fact.keptSqm) > 0 ? say('besideKept', { area: ground('keptSqm'), free: ground('undecidedSqm') }) : say('besideNone');
      return join(kept, Number(fact.moreSqm) > 0 ? say('besideMore', { area: ground('moreSqm') }) : say('besideFull'));
    }
    case 'cost-other-size':
      return say('other-size', { birds: num('birds') });
    case 'cost-ways':
      return say('ways', { area: ground() });
    case 'cost-way-fewer':
      return say('wayFewer', { birds: num('birds'), year: year('yearInr') });
    case 'cost-way-lease':
      return say('wayLease', { area: ground(), amount: money('amountInr'), year: year('yearInr') });
    case 'cost-way-buy':
      return say('wayBuy', { area: ground(), amount: money('amountInr'), year: year('yearInr') });
    case 'cost-need-rent':
      return say('needRent', { area: ground() });
    case 'cost-need-price':
      return say('needPrice', { area: ground() });
    case 'cost-need-both':
      return say('needBoth', { area: ground() });
    case 'cost-compare-lease':
      return say('compareLease', { area: ground(), years: num('years'), each: money('perYearInr'), all: money('inAllInr') });
    case 'cost-compare-buy':
      return say('compareBuy', { area: ground(), years: num('years'), start: money('atStartInr'), each: money('perYearInr'), all: money('inAllInr') });
    case 'cost-warn': {
      const vars: Record<string, string | number> = {};
      if (fact.leaseYears !== undefined) vars.lease = num('leaseYears');
      if (fact.loanYears !== undefined) vars.loan = num('loanYears');
      if (fact.askedYears !== undefined) vars.asked = num('askedYears');
      if (fact.scheme !== undefined) vars.scheme = String(fact.scheme);
      const said = say(`warn.${String(fact.warn)}`, vars);
      return fact.section ? join(said, say('section', { section: String(fact.section) })) : said;
    }
    case 'cost-law-act':
      return say(fact.verified === false ? 'actVerify' : 'act', { act: String(fact.act) });
    case 'cost-bank': {
      const name = String(fact.name);
      return join(
        say('bank', { name, margin: num('marginPct'), min: num('minYears'), max: num('maxYears'), months: num('months') }),
        fact.maxInr === null ? '' : say('bankMax', { amount: money('maxInr') }),
        fact.freeInr === null ? '' : say('bankFree', { amount: money('freeInr') })
      );
    }
    case 'cost-bank-check': {
      const problems = fact.problems as unknown as string[];
      const open = fact.notChecked as unknown as string[];
      const name = String(fact.name);
      return join(
        problems.length ? say('bankProblems', { name, list: list('problem', problems) }) : fact.judged ? say('bankNoProblem', { name }) : '',
        open.length ? say(fact.judged ? 'bankOpen' : 'bankOpenFor', { name, list: list('open', open) }) : ''
      );
    }
    case 'cost-loan-figures':
      return say('loanFigures', { price: money('priceInr'), loan: money('loanInr'), margin: money('marginInr'), instalment: money('installmentInr'), often: t(`loan.freq.${String(fact.frequency)}`) });
    case 'cost-rent-basis':
      return say('rentBasis', { year: year('yearInr'), instalments: money('instalmentInr') });
    case 'cost-rent-acre':
      return say('rentAcre', { amount: money('amountInr'), area: ground(), total: money('totalInr') });
    case 'cost-rent-total':
      return say('rentTotal', { total: money('totalInr') });
    case 'cost-rent-now':
      return say('rentNow', { amount: money('amountInr') });
    case 'cost-parts-over':
      return say('partsOver', { area: ground('haveSqm') });
    default:
      // The rest are a sentence alone; `max` and `years` where one is named.
      return say(fact.id.slice('cost-'.length), { max: Number(fact.max ?? 0), years: Number(fact.years ?? 0) });
  }
}
