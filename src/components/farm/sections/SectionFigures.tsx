import type { ReactNode } from 'react';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact } from '@/lib/format';
import type { FarmFacts } from '@/lib/planConfig';
import type { SectionId } from '@/types/plan';
import { costLines, sectionRows, sectionSources, sectionTips } from './sectionContent';

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="surface p-5">
      <h2 id={id} className="font-display text-lg font-extrabold">
        {title}
      </h2>
      <div className="mt-3 space-y-2 text-copy-15">{children}</div>
    </section>
  );
}

/** One section of the farm: what you need, cost, how to do it, sources. */
export function SectionFigures({ plan, section, sectionId, extra }: { plan: FarmFacts; section: FarmFacts['sections'][number]; sectionId: SectionId; extra?: ReactNode }) {
  const { t } = useI18n();
  const total = plan.sections.reduce((sum, s) => sum + s.totalInr, 0);
  const isMoney = sectionId === 'money';
  const lines = costLines(isMoney ? plan.sections : [section], t, plan);
  const tips = sectionTips(section, t);
  const sources = sectionSources(section, String(plan.config.birdType ?? ''));

  return (
    <>
      <Part id="part-need" title={t('farm.part.need')}>
        <dl className="space-y-2">
          {sectionRows(section, plan, t).map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="text-right font-semibold">{row.value}</dd>
            </div>
          ))}
        </dl>
      </Part>

      <Part id="part-cost" title={isMoney ? t('farm.money.allCosts') : t('farm.part.cost')}>
        {lines.length === 0 ? (
          <p className="text-muted-foreground">{t('farm.costNone')}</p>
        ) : (
          <>
            <dl className="space-y-2">
              {lines.map((line) => (
                <div key={line.label} className="flex items-baseline justify-between gap-4">
                  <dt className="text-muted-foreground">{line.label}</dt>
                  <dd className="text-right font-semibold">{formatINRCompact(line.inr)}</dd>
                </div>
              ))}
            </dl>
            {!isMoney && <p className="text-label-13 text-muted-foreground">{t('farm.costShare', { amount: formatINRCompact(section.totalInr), total: formatINRCompact(total) })}</p>}
          </>
        )}
      </Part>

      {tips.length > 0 && (
        <Part id="part-how" title={t('farm.part.how')}>
          <ul className="list-disc space-y-1.5 pl-5">
            {tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </Part>
      )}

      {extra}

      {sources.length > 0 && (
        <section className="surface p-5">
          <h2 className="text-label-13 font-semibold uppercase tracking-wide text-muted-foreground">{t('farm.part.sources')}</h2>
          <ul className="mt-2 space-y-1.5 text-copy-14">
            {sources.map((s) => (
              <li key={s.document}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-primary hover:underline coarse:inline-flex coarse:min-h-11 coarse:items-center">
                    {s.document}
                  </a>
                ) : (
                  s.document
                )}
                {!s.verified && <span className="text-muted-foreground"> ({t('farm.unverified')})</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

    </>
  );
}
