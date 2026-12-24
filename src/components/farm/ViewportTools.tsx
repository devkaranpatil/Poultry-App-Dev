import { useI18n } from '@/context/I18nContext';
import { SHORTCUTS } from '@/lib/viewportKeys';

/** Every key the 3D view knows. */
export function ShortcutList() {
  const { t } = useI18n();
  return (
    <dl className="grid grid-cols-[auto,1fr] items-baseline gap-x-3 gap-y-1.5 text-label-12">
      {SHORTCUTS.map(({ keys, label }) => (
        <div key={label} className="contents">
          <dt className="flex flex-wrap justify-end gap-1">
            {keys.map((key) => (
              <kbd key={key} className="rounded border border-border bg-muted px-1 py-px font-mono text-label-12 text-foreground">
                {key}
              </kbd>
            ))}
          </dt>
          <dd className="text-muted-foreground">{t(label)}</dd>
        </div>
      ))}
    </dl>
  );
}
