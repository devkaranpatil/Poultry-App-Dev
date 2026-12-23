import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Art } from '@/app/art/Art';
import { SECTION_ART } from '@/app/art/pictures';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact } from '@/lib/format';
import type { FarmFacts } from '@/lib/planConfig';
import type { SectionId } from '@/types/plan';
import { costLines, headline, sectionRows, sectionSources, sectionTips, sectionTitleKey, shortSentence } from './sectionContent';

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

/**
 * One section of the farm (spec section 6): in short, what you need, cost, how to do it, sources.
 * In the panel, `plan` is null until the figures are ready: the title, `lead` (in place of In short) and `controls`
 * keep their places and `fallback` stands in for the rest, so the controls are not remounted when the figures arrive.
 */
export function SectionPage({ plan, sectionId, basePath, extra, variant = 'page', controls, lead, fallback }: { plan: FarmFacts | null; sectionId: SectionId; basePath: string; extra?: ReactNode; variant?: 'page' | 'panel'; controls?: ReactNode; lead?: ReactNode; fallback?: ReactNode }) {
  const { t } = useI18n();
  const panel = variant === 'panel';
  const section = plan?.sections.find((s) => s.id === sectionId);

  return (
    <article className="space-y-5">
      {!panel && (
        <Link to={basePath} className="inline-flex min-h-11 items-center gap-1.5 text-copy-15 font-semibold text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('farm.back')}
        </Link>
      )}
      {/* The picture tells the seven parts apart. */}
      <header className="on-field flex min-h-32 items-center justify-between gap-3 overflow-hidden rounded-card py-3 pl-5 pr-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-extrabold leading-tight">{t(sectionTitleKey(sectionId))}</h1>
          {section ? <p className="mt-1 text-copy-16 font-semibold text-muted-foreground">{headline(section, t)}</p> : null}
        </div>
        <Art name={SECTION_ART[sectionId]} eager sizes="112px" className="w-28 shrink-0" />
      </header>

      {plan && section ? (
        <Part id="part-short" title={t('farm.part.short')}>
          <p>{shortSentence(section, plan, t)}</p>
        </Part>
      ) : (
        lead
      )}

      {controls}

      {plan && section ? <SectionFigures plan={plan} section={section} sectionId={sectionId} extra={extra} /> : fallback}
    </article>
  );
}

/** Everything below the controls once the figures are ready: what you need, cost, how to do it, sources. */
export function SectionFigures({ plan, section, sectionId, extra, unfolded = false }: { plan: FarmFacts; section: FarmFacts['sections'][number]; sectionId: SectionId; extra?: ReactNode; unfolded?: boolean }) {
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
        // Already inside opened details, the sources need no second tap.
        <details className="surface p-5" open={unfolded || undefined}>
          <summary className={unfolded ? 'hidden' : 'min-h-11 cursor-pointer font-semibold'}>{t('farm.part.details')}</summary>
          <h2 className="mt-3 text-label-13 font-semibold uppercase tracking-wide text-muted-foreground">{t('farm.part.sources')}</h2>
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
        </details>
      )}

    </>
  );
}
