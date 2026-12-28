import { X } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { houseLabel } from '@/lib/farmLand';
import { cn } from '@/lib/utils';
import type { FarmConfig } from '@/types/farm';
import { Button } from '../../ui/Button';

/** One line saying which houses now have other shed numbers, until it is closed or the farm changes again. */
export function RenumberNote({ ids, from, onClose, className }: { ids: string[]; from: FarmConfig | null; onClose: () => void; className?: string }) {
  const { t } = useI18n();
  const { config } = useFarm();
  // A house whose number moved up is also called as it was: "House 1" alone would read as the one taken away.
  const called = (id: string) => {
    const now = houseLabel(config, id, t);
    const was = from ? houseLabel(from, id, t) : now;
    return was === now ? now : t('land.screen.wasHouse', { now, was });
  };
  return (
    <div aria-live="polite" className={cn(ids.length && className)}>
      {ids.length ? (
        <div data-testid="renumbered" className="flex items-start gap-1 border border-warning/50 bg-warning/10 pl-3">
          <p className="min-w-0 flex-1 break-words py-1.5 text-copy-14 leading-snug">{t('land.screen.renumbered', { houses: ids.map(called).join(', ') })}</p>
          <Button kind="quiet" shape="icon" className="min-h-11 shrink-0 text-foreground" onClick={onClose} aria-label={t('farm3d.close')}>
            <X aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
