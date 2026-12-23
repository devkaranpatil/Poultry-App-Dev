import { useEffect, useRef } from 'react';
import { Eye, Redo2, Undo2 } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { SceneCanvas } from '@/components/farm/scene/SceneCanvas';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import type { EditablePart } from '@/lib/sceneEdit';
import type { ViewName } from '@/lib/viewportKeys';
import { Button } from '../../ui/Button';
import { Menu, MenuItem } from '../../ui/Menu';

/** The farm in 3D, with undo and one menu for looking around. Everything else belongs to the part that is open. */
export default function Farm3D({ part, onPartChange }: { part: EditablePart | null; onPartChange: (part: EditablePart | null) => void }) {
  const { t } = useI18n();
  const farm = useFarm();
  const { modelConfig: config } = farm;
  const controller = useSceneController({ config, isReady: farm.isModelRenderable, onConfigChange: farm.patchConfig, history: farm.history, selectedPart: part, onSelectedPartChange: onPartChange });
  const { history, goToView, requestCamera, dragState, isMobile } = controller;

  // On a phone the settings take half the screen, so the view is fitted again to the room it has left.
  const wasOpen = useRef(false);
  const open = part !== null;
  useEffect(() => {
    if (!isMobile || (!open && !wasOpen.current)) return undefined;
    wasOpen.current = open;
    const timer = window.setTimeout(() => (part ? requestCamera({ kind: 'frame', part }) : goToView('auto')), 300);
    return () => window.clearTimeout(timer);
  }, [isMobile, open, part, requestCamera, goToView]);

  const closed = config.sideWalls === 'closed-tunnel';
  const views: Array<[ViewName, string]> = [
    ['auto', 'middle.overview'],
    ['front', 'middle.front'],
    ['side', 'middle.side'],
    ['top', 'middle.top'],
    ['inside', 'middle.inside'],
    ['focus-entry', 'middle.view.entry'],
    closed ? ['focus-fans', 'middle.view.fans'] : ['focus-walls', 'middle.view.walls'],
    ['focus-feeding', 'middle.view.feeding'],
  ];
  const tool = 'bg-card text-foreground shadow-soft';

  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0 isolate">
        <SceneCanvas controller={controller} />
      </div>
      <div className="absolute right-3 top-3 z-10 flex gap-2">
        {history.canUndo || history.canRedo ? (
          <>
            <Button kind="plain" shape="icon" className={tool} disabled={!history.canUndo} onClick={() => history.undo()} aria-label={t('viewport.undo')}>
              <Undo2 aria-hidden />
            </Button>
            <Button kind="plain" shape="icon" className={`${tool} hidden sm:inline-flex`} disabled={!history.canRedo} onClick={() => history.redo()} aria-label={t('viewport.redo')}>
              <Redo2 aria-hidden />
            </Button>
          </>
        ) : null}
        <Menu
          trigger={
            <Button kind="plain" className={tool}>
              <Eye aria-hidden />
              {t('farm3d.view')}
            </Button>
          }
        >
          {views.map(([view, label]) => (
            <MenuItem key={view} onSelect={() => goToView(view)}>
              {t(label)}
            </MenuItem>
          ))}
          <div className="mt-1.5 border-t border-border pt-1.5">
            <MenuItem onSelect={() => requestCamera({ kind: 'zoom', factor: 0.84 })}>{t('viewport.zoomIn')}</MenuItem>
            <MenuItem onSelect={() => requestCamera({ kind: 'zoom', factor: 1.19 })}>{t('viewport.zoomOut')}</MenuItem>
          </div>
        </Menu>
      </div>
      {dragState ? (
        <p aria-live="polite" className="absolute left-1/2 top-20 z-10 -translate-x-1/2 rounded-xl bg-foreground px-4 py-2 text-copy-17 font-semibold tabular-nums text-background">
          {dragState.text}
        </p>
      ) : null}
    </div>
  );
}
