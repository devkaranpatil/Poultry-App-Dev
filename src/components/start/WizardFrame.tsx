import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useI18n } from '@/context/I18nContext';

/** One question per screen: progress, the question as the page heading, the answer, then Back and Next. */
export function WizardFrame({
  index,
  total,
  question,
  children,
  message,
  onBack,
  onNext,
  nextLabel,
  extra,
}: {
  index: number;
  total: number;
  question: string;
  children: ReactNode;
  message?: string | null;
  onBack?: () => void;
  onNext: () => void;
  nextLabel: string;
  extra?: ReactNode;
}) {
  const { t } = useI18n();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    // Not on the first screen: the page has just loaded and the browser's own focus order applies.
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // From the top, where the guide asks the question; on a phone Next is far below it.
    window.scrollTo({ top: 0, behavior: 'instant' });
    headingRef.current?.focus({ preventScroll: true });
  }, [index]);
  const progress = t('start.progress', { n: index + 1, total });
  return (
    <section className={cn('w-full', index > 0 && 'max-w-3xl')} aria-labelledby="start-question">
      <p className="text-label-13 font-semibold text-muted-foreground">{progress}</p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1} aria-label={progress}>
        <span className="block h-full bg-primary transition-[width] duration-300" style={{ width: `${((index + 1) / total) * 100}%` }} />
      </div>
      <h1 id="start-question" ref={headingRef} tabIndex={-1} className="display-text mt-8 font-display text-4xl outline-none sm:text-6xl">
        {question}
      </h1>
      <div className="mt-6">{children}</div>
      {message && (
        <p role="alert" className="mt-4 text-copy-15 font-semibold text-destructive">
          {message}
        </p>
      )}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        {onBack && (
          <Button type="button" variant="outline" size="lg" onClick={onBack}>
            <ArrowLeft />
            {t('start.back')}
          </Button>
        )}
        <Button type="button" size="lg" className="flex-1 sm:flex-none" onClick={onNext}>
          {nextLabel}
          <ArrowRight />
        </Button>
        {extra}
      </div>
    </section>
  );
}
