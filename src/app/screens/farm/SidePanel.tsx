import type { KeyboardEvent, ReactNode } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { Button } from '../../ui/Button';

/** Beside the shed on a laptop and under it on a phone, never over it, so every change can be seen. */
export function SidePanel({ title, part, onClose, children }: { title?: string; part?: string; onClose?: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !onClose || event.defaultPrevented) return;
    event.preventDefault();
    onClose();
  };
  return (
    <section
      aria-label={title}
      data-testid={part ? 'part-editor' : 'side-panel'}
      data-part={part}
      onKeyDown={onKeyDown}
      className="panel-in flex max-h-[42dvh] min-h-0 shrink-0 flex-col border-t border-border bg-card lg:max-h-none lg:w-[23rem] lg:border-l lg:border-t-0"
    >
      {title && onClose ? (
        <header className="flex items-center gap-3 px-4 pb-1 pt-3 sm:px-5">
          <h2 className="min-w-0 flex-1 font-display text-2xl font-bold">{title}</h2>
          <Button kind="quiet" shape="icon" className="-mr-2 text-foreground" onClick={onClose} aria-label={t('farm3d.close')}>
            <X aria-hidden />
          </Button>
        </header>
      ) : null}
      <div className="min-h-0 space-y-4 overflow-y-auto px-4 py-3 pb-5 sm:px-5">{children}</div>
    </section>
  );
}
