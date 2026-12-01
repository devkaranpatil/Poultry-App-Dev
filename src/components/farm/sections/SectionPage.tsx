import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Box } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact } from '@/lib/format';
import type { FarmFacts } from '@/lib/planConfig';
import type { SectionId } from '@/types/plan';
import { costLines, sectionRows, sectionSources, sectionTips, sectionTitleKey, shortSentence } from './sectionContent';

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="surface p-5">
      <h2 id={id} className="font-display text-lg font-extrabold">
        {title}
      </h2>
      <div className="mt-3 space-y-2 text-[15px]">{children}</div>
    </section>
  );
}

/**
 * One section of the farm (spec section 6): in short, what you need, cost, how to do it, sources, ask AI.
 * In the panel, `plan` is null until the figures are ready: the title, `lead` (in place of In short) and `controls`
 * keep their places and `fallback` stands in for the rest, so the controls are not remounted when the figures arrive.
 */
export function SectionPage({ plan, sectionId, basePath, askSlot, onCustomise, extra, variant = 'page', controls, lead, fallback }: { plan: FarmFacts | null; sectionId: SectionId; basePath: string; askSlot?: ReactNode; onCustomise?: () => void; extra?: ReactNode; variant?: 'page' | 'panel'; controls?: ReactNode; lead?: ReactNode; fallback?: ReactNode }) {
  const { t } = useI18n();
  const panel = variant === 'panel';
  const section = plan?.sections.find((s) => s.id === sectionId);

  return (
    <article className="space-y-5">
      {!panel && (
        <Link to={basePath} className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-primary hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('farm.back')}
        </Link>
      )}
      <h1 className="font-display text-2xl font-extrabold sm:text-3xl">{t(sectionTitleKey(sectionId))}</h1>

      {plan && section ? (
        <Part id="part-short" title={t('farm.part.short')}>
          <p>{shortSentence(section, plan, t)}</p>
        </Part>
      ) : (
        lead
      )}

      {controls}

      {plan && section ? <SectionFigures plan={plan} section={section} sectionId={sectionId} onCustomise={panel ? undefined : onCustomise} extra={extra} askSlot={askSlot} /> : fallback}
    </article>
  );
}

/** Everything below the controls once the figures are ready: what you need, cost, how to do it, sources, ask AI. */
function SectionFigures({ plan, section, sectionId, onCustomise, extra, askSlot }: { plan: FarmFacts; section: FarmFacts['sections'][number]; sectionId: SectionId; onCustomise?: () => void; extra?: ReactNode; askSlot?: ReactNode }) {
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
        {sectionId === 'sheds' && onCustomise && (
          <Button type="button" variant="outline" className="mt-2" onClick={onCustomise}>
            <Box />
            {t('farm.customise')}
          </Button>
        )}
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
            {!isMoney && <p className="text-[13px] text-muted-foreground">{t('farm.costShare', { amount: formatINRCompact(section.totalInr), total: formatINRCompact(total) })}</p>}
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
        <details className="surface p-5">
          <summary className="min-h-11 cursor-pointer font-semibold">{t('farm.part.details')}</summary>
          <h2 className="mt-3 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">{t('farm.part.sources')}</h2>
          <ul className="mt-2 space-y-1.5 text-[14px]">
            {sources.map((s) => (
              <li key={s.document}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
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

      {askSlot}
    </>
  );
}
