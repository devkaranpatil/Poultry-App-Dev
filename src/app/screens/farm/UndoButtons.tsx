import { Redo2, Undo2 } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { Button } from '../../ui/Button';

/** Takes back the last change, however it was made. Outside the 3D view, so it is there without 3D too. */
export function UndoButtons() {
  const { t } = useI18n();
  const { history, previewing } = useFarm();
  const tool = 'bg-card text-foreground shadow-soft disabled:opacity-100 disabled:[&_svg]:opacity-35';
  return (
    <>
      <Button kind="plain" shape="icon" className={tool} disabled={previewing || !history.canUndo} onClick={() => history.undo()} aria-label={t('viewport.undo')} title={`${t('viewport.undo')} (Ctrl+Z)`} data-testid="viewport-undo">
        <Undo2 aria-hidden />
      </Button>
      <Button kind="plain" shape="icon" className={tool} disabled={previewing || !history.canRedo} onClick={() => history.redo()} aria-label={t('viewport.redo')} title={`${t('viewport.redo')} (Ctrl+Shift+Z)`} data-testid="viewport-redo">
        <Redo2 aria-hidden />
      </Button>
    </>
  );
}
