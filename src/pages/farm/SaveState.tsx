import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Check, CloudOff, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { closeOpenFarm } from '@/lib/farmSync';
import { cn } from '@/lib/utils';

const ICONS = { saving: Loader2, saved: Check, failed: CloudOff, conflict: AlertTriangle };

/** Whether the farm is in the farmer's account. It saves itself, so there is no button to press. */
export function SaveState() {
  const { t } = useI18n();
  const { status } = useFarm().autosave;
  if (!status) return null;
  const Icon = ICONS[status];
  return (
    <span role="status" data-testid="save-status" className={cn('inline-flex shrink-0 items-center gap-1 text-xs', status === 'failed' || status === 'conflict' ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
      <Icon className={cn('h-3.5 w-3.5', status === 'saving' && 'animate-spin motion-reduce:animate-none')} aria-hidden />
      {/* On a small phone good news is the tick alone; a problem is always in words. */}
      <span className={status === 'saved' || status === 'saving' ? 'sr-only sm:not-sr-only' : undefined}>{t(`save.${status}`)}</span>
    </span>
  );
}

/** The farm was changed on another device: the farmer says which one to go on with, and neither is lost by itself. */
export function SaveConflict() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { autosave } = useFarm();
  if (autosave.status !== 'conflict') return null;
  const openNewest = () => {
    const id = autosave.savedId();
    closeOpenFarm();
    navigate(`/farm/open/${id}`);
  };
  return (
    <div role="alert" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-border bg-warning/15 px-3 py-2 text-copy-14">
      <span>{t('save.conflictHelp')}</span>
      <span className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="min-h-11" onClick={openNewest}>{t('save.openNewest')}</Button>
        <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={autosave.keepMine}>{t('save.keepBoth')}</Button>
      </span>
    </div>
  );
}
