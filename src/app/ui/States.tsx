import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { Button } from './Button';

/** Something is on its way: grey shapes the size of what will come, and the word for a screen reader. */
export function Loading({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 rounded-xl bg-muted motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

/** It did not work: what happened and the way on. */
export function Failed({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert" className="rounded-2xl border border-destructive/40 bg-destructive/[0.06] p-5">
      <p className="text-copy-17 font-semibold text-destructive">{message}</p>
      {onRetry ? (
        <Button kind="plain" className="mt-4" onClick={onRetry}>
          <RotateCcw aria-hidden />
          {t('common.retry')}
        </Button>
      ) : null}
    </div>
  );
}

/** A plain message with, if there is one, the next thing to do. */
export function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className="rounded-2xl bg-secondary p-5 text-copy-17">
      {children}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
