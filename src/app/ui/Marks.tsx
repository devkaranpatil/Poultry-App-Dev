import { TriangleAlert } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import type { FigureSource } from '@/lib/poultrySources';

/** "Verify": no official source confirms this figure. A word and an icon, never colour alone. */
export function VerifyMark() {
  const { t } = useI18n();
  return (
    <span title={t('mark.verifyHint')} className="inline-flex items-center gap-1 rounded-md bg-warning/10 px-1.5 text-copy-14 font-semibold text-warning">
      <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
      {t('mark.verify')}
    </span>
  );
}

/** Where a figure comes from, under the figure or its table. */
export function SourceNote({ what, source }: { what?: string; source: FigureSource }) {
  const { t } = useI18n();
  return (
    <p className="text-copy-14 leading-relaxed text-muted-foreground">
      <span className="font-semibold">{what ?? t('mark.source')}:</span>{' '}
      {source.url?.startsWith('http') ? (
        <a href={source.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
          {source.document}
        </a>
      ) : (
        source.document
      )}{' '}
      {source.verified ? null : <VerifyMark />}
    </p>
  );
}
