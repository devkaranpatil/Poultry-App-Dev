import { formatINRCompact, formatNumber } from '@/lib/format';
import type { FarmFacts } from '@/lib/planConfig';
import type { PlanSection, SectionId } from '@/types/plan';
import norms from '../../../../shared/poultry-norms.json';
import { BIOSECURITY_KEYS } from '@/lib/export/reportData';

export type T = (key: string, vars?: Record<string, string | number>) => string;

export const SECTION_ORDER: SectionId[] = ['sheds', 'water', 'feed', 'chickens', 'manure', 'climate', 'money'];

export const isSectionId = (value: string | undefined): value is SectionId => SECTION_ORDER.includes(value as SectionId);

export const sectionTitleKey = (id: SectionId) => `farm.section.${id}`;

export const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** The one figure each card on the farm home shows. */
export function headline(section: PlanSection, t: T): string {
  const q = section.quantities;
  switch (section.id) {
    case 'sheds': {
      const count = num(q.shedCount);
      const area = num(q.areaSqm);
      return count !== null && area !== null ? t(count === 1 ? 'farm.headline.shedsOne' : 'farm.headline.sheds', { count: formatNumber(count), area: formatNumber(Math.round(area)) }) : t('farm.notSourced');
    }
    case 'water': {
      const litres = num(q.litresPerDay);
      return litres !== null ? t('farm.headline.water', { litres: formatNumber(litres) }) : t('farm.notSourced');
    }
    case 'feed': {
      const kg = num(q.kgPerMonth);
      return kg !== null ? t('farm.headline.feed', { kg: formatNumber(kg) }) : t('farm.notSourced');
    }
    case 'chickens': {
      const birds = num(q.birds);
      return birds !== null ? t('farm.headline.chickens', { birds: formatNumber(birds) }) : t('farm.notSourced');
    }
    case 'manure': {
      const kg = num(q.kgPerWeek);
      return kg !== null ? t('farm.headline.manure', { kg: formatNumber(kg) }) : t('farm.notSourced');
    }
    case 'climate': {
      const months = Array.isArray(q.hotMonths) ? q.hotMonths : [];
      return months.length > 0 ? t(months.length === 1 ? 'farm.headline.climateOne' : 'farm.headline.climate', { count: months.length }) : t('farm.headline.climateNone');
    }
    case 'money': {
      const profit = num(q.monthlyProfitInr);
      if (profit === null) return t('farm.notSourced');
      return t(profit < 0 ? 'farm.headline.loss' : 'farm.headline.profit', { amount: formatINRCompact(Math.abs(profit)) });
    }
  }
}

type Source = { document: string; url: string | null; verified: boolean };
const SOURCES = (norms as unknown as { sources: Record<string, Source> }).sources;
const CARE = (norms as unknown as { care: Record<string, Record<string, { source?: string }>> }).care;

// Cost line items (backend/services/poultry/sections.js) → the existing cost wording.
const COST_KEYS: Record<string, string> = {
  civil: 'cost.civil', roofSheet: 'cost.roofSheet', sideWalls: 'cost.sideWalls', entry: 'cost.entry', equipment: 'cost.equipment',
  fencing: 'cost.fencing', waterSupply: 'cost.water', feedStore: 'cost.feedStore', feedFirstBatch: 'cost.feed', chicks: 'cost.chicks',
  vaccines: 'cost.vaccines', insurance: 'cost.insurance', electrical: 'cost.electrical', labourFirstBatch: 'cost.labour',
};

const monthNames = (list: unknown, t: T) => (Array.isArray(list) ? list.map((m) => t(`month.${m}`)).join(', ') : '');
const notSourced = (t: T) => t('farm.notSourced');

export function shortSentence(section: PlanSection, plan: FarmFacts, t: T): string {
  const q = section.quantities;
  switch (section.id) {
    case 'sheds':
      return t(plan.shedCount === 1 ? 'farm.short.shedsOne' : 'farm.short.sheds', { count: formatNumber(plan.shedCount), length: formatNumber(plan.shed.length), width: formatNumber(plan.shed.width), birds: formatNumber(plan.birds) });
    case 'water': {
      const litres = num(q.litresPerDay);
      const hot = num(q.hotLitresPerDay);
      return litres === null || hot === null ? notSourced(t) : t('farm.short.water', { litres: formatNumber(litres), hot: formatNumber(hot) });
    }
    case 'feed': {
      const kg = num(q.kgPerMonth);
      return kg === null ? notSourced(t) : t('farm.short.feed', { kg: formatNumber(kg) });
    }
    case 'chickens': {
      const birds = formatNumber(num(q.birds) ?? plan.birds);
      const pct = num(q.mortalityPct);
      if (pct === null) return t('farm.short.chickensNone', { birds });
      return t(q.mortalityKind === 'laying' ? 'farm.short.chickensLaying' : 'farm.short.chickensBatch', { birds, pct: formatNumber(pct) });
    }
    case 'manure': {
      const kg = num(q.kgPerWeek);
      return kg === null ? t('farm.short.manureNone') : t('farm.short.manure', { kg: formatNumber(kg) });
    }
    case 'climate':
      return Array.isArray(q.hotMonths) && q.hotMonths.length > 0 ? t('farm.short.climate', { months: monthNames(q.hotMonths, t) }) : t('farm.short.climateNone');
    case 'money':
      return plan.monthlyProfitInr < 0
        ? t('farm.short.moneyLoss', { cost: formatINRCompact(plan.projectCostInr), loss: formatINRCompact(-plan.monthlyProfitInr) })
        : t('farm.short.money', { cost: formatINRCompact(plan.projectCostInr), profit: formatINRCompact(plan.monthlyProfitInr) });
  }
}

function drinkerText(d: unknown, t: T): string {
  const v = (d ?? {}) as { kind?: string; count?: unknown; metres?: unknown };
  const count = num(v.count);
  const metres = num(v.metres);
  if (v.kind === 'round-18in' && count !== null) return t('farm.drinker.round', { count: formatNumber(count) });
  if (v.kind === 'nipple' && count !== null) return t('farm.drinker.nipple', { count: formatNumber(count) });
  if (v.kind === 'linear-space' && metres !== null) return t('farm.drinker.linear', { metres: formatNumber(metres) });
  return notSourced(t);
}

function feederText(f: unknown, t: T): string {
  const v = (f ?? {}) as { kind?: string; metres?: unknown };
  const metres = num(v.metres);
  if (v.kind === 'linear-space' && metres !== null) return t('farm.feeder.linear', { metres: formatNumber(metres) });
  if (v.kind === 'cage-trough') return t('farm.feeder.cage');
  return notSourced(t);
}

/** "What you need": label and value, every value from the planner or "Not yet sourced". */
export function sectionRows(section: PlanSection, plan: FarmFacts, t: T): Array<{ label: string; value: string }> {
  const q = section.quantities;
  const amount = (value: unknown, key: string) => {
    const n = num(value);
    return n === null ? notSourced(t) : t(key, { value: formatNumber(n) });
  };
  switch (section.id) {
    case 'sheds':
      return [
        { label: t('start.result.shedCount'), value: formatNumber(plan.shedCount) },
        { label: t('start.result.shedSize'), value: t('start.result.shedSizeValue', { length: formatNumber(plan.shed.length), width: formatNumber(plan.shed.width) }) },
        { label: t('start.result.floorArea'), value: t('start.result.sqm', { value: formatNumber(Math.round(plan.floorAreaSqm)) }) },
      ];
    case 'water':
      return [
        { label: t('farm.need.waterDay'), value: amount(q.litresPerDay, 'farm.need.litres') },
        { label: t('farm.need.waterHot'), value: amount(q.hotLitresPerDay, 'farm.need.litres') },
        { label: t('farm.need.drinkers'), value: drinkerText(q.drinkers, t) },
      ];
    case 'feed':
      return [
        { label: t('farm.need.feedMonth'), value: amount(q.kgPerMonth, 'farm.need.kg') },
        { label: t('farm.need.feeders'), value: feederText(q.feeders, t) },
        { label: t('farm.need.calcium'), value: notSourced(t) },
      ];
    case 'chickens': {
      const pct = num(q.mortalityPct);
      return [
        { label: t('start.result.birdsTotal'), value: formatNumber(num(q.birds) ?? plan.birds) },
        {
          label: t('farm.need.mortality'),
          value: pct === null ? notSourced(t) : t(q.mortalityKind === 'laying' ? 'farm.mortality.laying' : 'farm.mortality.batch', { pct: formatNumber(pct) }),
        },
      ];
    }
    case 'manure':
      return [{ label: t('farm.need.manureWeek'), value: amount(q.kgPerWeek, 'farm.need.kg') }];
    case 'climate':
      return [{ label: t('farm.need.hotMonths'), value: Array.isArray(q.hotMonths) && q.hotMonths.length > 0 ? monthNames(q.hotMonths, t) : t('farm.need.none') }];
    case 'money':
      return [
        { label: t('start.result.projectCost'), value: formatINRCompact(plan.projectCostInr) },
        { label: t('start.result.ownMoney'), value: formatINRCompact(plan.ownMoneyInr) },
        { label: plan.monthlyProfitInr < 0 ? t('start.result.monthlyLoss') : t('start.result.monthlyProfit'), value: formatINRCompact(Math.abs(plan.monthlyProfitInr)) },
      ];
  }
}

/** The cost lines of the given sections, worded with the existing cost labels. */
export function costLines(sections: PlanSection[], t: T, plan: FarmFacts): Array<{ label: string; inr: number }> {
  return sections.flatMap((s) => s.costs.map((line) => ({ label: t(COST_KEYS[line.item] ?? line.item, { chicks: formatNumber(plan.birds) }), inr: line.inr })));
}

/** Sourced tips only: the biosecurity measures, and the orientation advice with its state-average note. */
export function sectionTips(section: PlanSection, t: T): string[] {
  const q = section.quantities;
  if (section.id === 'chickens') return BIOSECURITY_KEYS.map((key) => t(key));
  if (section.id === 'climate') {
    const tips = [q.orientation === 'north-south' ? t('start.result.orientNorthSouth') : t('start.result.orientEastWest')];
    if (q.basis === 'state') tips.push(t('start.result.stateAverage'));
    return tips;
  }
  return [];
}

/** The documents behind a section's figures, from shared/poultry-norms.json. */
export function sectionSources(section: PlanSection, birdType: string): Source[] {
  const ids = new Set<string>();
  const q = section.quantities;
  if (section.id === 'water') {
    if (typeof q.source === 'string') ids.add(q.source);
    const d = CARE.drinkers?.[birdType]?.source;
    if (d) ids.add(d);
  }
  if (section.id === 'feed') {
    const f = CARE.feeders?.[birdType]?.source;
    if (f) ids.add(f);
  }
  if (section.id === 'climate' && typeof q.orientationSource === 'string') ids.add(q.orientationSource);
  if (section.id === 'money' || section.id === 'sheds') ids.add('nabard-unit-cost-2023');
  return [...ids].map((id) => SOURCES[id]).filter((s): s is Source => Boolean(s));
}
