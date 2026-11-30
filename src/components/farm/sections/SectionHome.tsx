import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import type { FarmFacts } from '@/lib/planConfig';
import { SECTION_ORDER, headline, sectionTitleKey } from './sectionContent';

/** One card per section with its headline figure, each linking under `basePath`. */
export function SectionHome({ facts, basePath }: { facts: FarmFacts; basePath: string }) {
  const { t } = useI18n();
  const byId = new Map(facts.sections.map((s) => [s.id, s]));
  return (
    <nav aria-label={t('farm.title')} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {SECTION_ORDER.map((id) => {
        const section = byId.get(id);
        if (!section) return null;
        return (
          <Link
            key={id}
            to={`${basePath}/${id}`}
            className="surface flex min-h-28 items-center justify-between gap-3 p-5 transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>
              <span className="block font-display text-lg font-extrabold">{t(sectionTitleKey(id))}</span>
              <span className="mt-1 block text-[15px] text-muted-foreground">{headline(section, t)}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          </Link>
        );
      })}
    </nav>
  );
}
