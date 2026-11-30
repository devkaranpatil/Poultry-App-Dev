import { formatINRCompact, formatNumber } from '@/lib/format';
import type { PlanSection, SectionId } from '@/types/plan';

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
      return count !== null && area !== null ? t('farm.headline.sheds', { count: formatNumber(count), area: formatNumber(Math.round(area)) }) : t('farm.notSourced');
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
      return months.length > 0 ? t('farm.headline.climate', { count: months.length }) : t('farm.headline.climateNone');
    }
    case 'money': {
      const profit = num(q.monthlyProfitInr) ?? 0;
      return t(profit < 0 ? 'farm.headline.loss' : 'farm.headline.profit', { amount: formatINRCompact(Math.abs(profit)) });
    }
  }
}
