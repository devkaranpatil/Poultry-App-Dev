import { Link } from 'react-router-dom';
import { useI18n } from '@/context/I18nContext';
import type { FarmFacts } from '@/lib/planConfig';
import { cn } from '@/lib/utils';
import type { SectionId } from '@/types/plan';
import { SECTION_ORDER, headline, sectionTitleKey } from './sectionContent';

/** The farm's sections beside the 3D model: a list on a laptop, a row of chips on a phone. Money opens the Cost tab. */
export function SectionRail({ facts, base, active, layout }: { facts: FarmFacts | null; base: string; active: SectionId; layout: 'list' | 'chips' }) {
  const { t } = useI18n();
  const chips = layout === 'chips';
  return (
    <nav aria-label={t('farm.sectionsNav')} className={cn(chips ? 'flex gap-2 overflow-x-auto p-2' : 'flex flex-col gap-1 p-2')}>
      {SECTION_ORDER.map((id) => {
        const section = facts?.sections.find((s) => s.id === id);
        const to = id === 'money' ? `${base}/money/cost` : `${base}/${id}`;
        const current = id === active;
        return (
          <Link
            key={id}
            to={to}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'rounded-lg border text-left transition-colors',
              chips ? 'inline-flex min-h-11 shrink-0 items-center px-3 text-sm font-semibold' : 'flex min-h-11 flex-col justify-center px-3 py-2',
              current ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:border-primary/40'
            )}
          >
            <span className={chips ? '' : 'text-sm font-semibold'}>{t(sectionTitleKey(id))}</span>
            {!chips && section ? <span className={cn('text-xs', current ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{headline(section, t)}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
