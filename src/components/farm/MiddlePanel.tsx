import { Aperture } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { RayPhotoDialog } from './RayPhotoDialog';
import { SkyBar } from './SkyBar';
import { EnvironmentPicker } from './EnvironmentPicker';
import { ViewGizmo } from './ViewGizmo';
import { PropertiesPanel } from './PropertiesPanel';
import { ModeSwitch, NavigationTools, UndoRedo } from './ViewportTools';
import { ShedTabIcon } from './ShedControls';
import type { ModelPart } from './scene/PartLabels';
import { SceneCanvas } from './scene/SceneCanvas';
import { useSceneController, type QualityMode, type SceneControllerProps } from './scene/useSceneController';

interface MiddlePanelProps extends SceneControllerProps {
  /** Named buttons on the shed that open its main parts, so nobody has to guess where to tap. */
  onOpenPart?: (part: ModelPart) => void;
  openedPart?: ModelPart | null;
}

export function MiddlePanel({ onOpenPart, openedPart = null, ...props }: MiddlePanelProps) {
  const { config, isReady = false, missingItems = [], onConfigChange, preview = false } = props;
  const { t } = useI18n();
  const controller = useSceneController(props);
  const {
    area,
    volume,
    quality,
    qualityMode,
    setQualityMode,
    qualityLabel,
    focusLabel,
    canEdit,
    editing,
    editMode,
    setMode,
    showPartSheet,
    history,
    requestCamera,
    goToView,
    selectPart,
    frameSelection,
    selectedPart,
    setSelectedPart,
    helpOpen,
    setHelpOpen,
    orientation,
    environmentChoice,
    environment,
    chooseEnvironment,
    clock,
    liveView,
    photoOpen,
    setPhotoOpen,
    dragState,
    isMobile,
    softwareWebGL,
    partName,
    statusText,
    frameLabel,
  } = controller;
  const rightGutter = 12;

  return (
    <div className="relative h-full w-full panel-middle" data-panel-bounds>
      {/* The canvas fills the whole area; everything else floats over it. */}
      {/* isolate: the labels drawn into the scene stay under the panels floating over it. */}
      <div className="absolute inset-0 isolate canvas-container">
        {isReady ? (
          <SceneCanvas controller={controller} openedPart={openedPart} onOpenPart={onOpenPart} />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-6 text-center">
            <div className="max-w-md">
              <p className="text-sm font-medium text-foreground">{t('middle.previewHere')}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t('middle.enterDims')}</p>
              {missingItems.length > 0 && (
                <div className="mt-4 rounded-lg border border-border bg-card/60 p-3 text-left">
                  <p className="mb-2 text-xs font-medium text-foreground">{t('middle.requiredBeforeRender')}</p>
                  <ul className="space-y-1">
                    {missingItems.map((item) => (
                      <li key={item} className="text-xs text-muted-foreground">- {item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {isReady && (
        <div className="pointer-events-none absolute inset-0 z-30">
          {/* Header: mode, undo, what is on screen. Blender's viewport header. */}
          <div className="absolute left-3 top-3 flex max-w-[calc(100%-8rem)] flex-wrap items-center gap-2 sm:left-4">
            <div className="glass pointer-events-auto flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl p-1 pr-2.5 shadow-soft">
              {canEdit ? <ModeSwitch editMode={editMode} onChange={setMode} /> : null}
              {canEdit ? (
                <UndoRedo canUndo={history.canUndo} canRedo={history.canRedo} onUndo={history.undo} onRedo={history.redo} />
              ) : null}
              <span className="hidden h-4 w-px bg-border sm:block" aria-hidden />
              <span className="pl-1 font-mono text-sm font-medium tabular-nums" data-testid="model-dimensions">
                {config.length} × {config.width} × {config.ridgeHeight} m
              </span>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {area.toFixed(0)} m² · {volume.toFixed(0)} m³
              </span>
              <label className="hidden items-center gap-1 text-label-12 text-muted-foreground sm:flex">
                <span className="sr-only">{t('middle.quality')}</span>
                <select
                  className="h-6 rounded border border-border bg-card px-1 text-label-12 text-foreground"
                  aria-label={t('middle.quality')}
                  value={qualityMode}
                  onChange={(event) => setQualityMode(event.target.value as QualityMode)}
                >
                  {(['auto', 'high', 'balanced', 'lite'] as const).map((mode) => (
                    <option key={mode} value={mode}>
                      {qualityLabel[mode]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <EnvironmentPicker
              choice={environmentChoice}
              environment={environment}
              clock={clock}
              state={config.state}
              district={config.district}
              onChoiceChange={chooseEnvironment}
            >
              {isMobile ? <SkyBar clock={clock} state={config.state} district={config.district} floating={false} /> : null}
            </EnvironmentPicker>

            {/* While a grip is held the header reads out the change, as Blender does. */}
            {dragState ? (
              <div
                className="pointer-events-none rounded-lg bg-orange-500 px-2.5 py-1.5 font-mono text-xs font-semibold text-white shadow-elevated animate-in fade-in-0 slide-in-from-top-1 duration-150"
                data-testid="drag-readout"
                aria-live="polite"
              >
                {dragState.text}
                <span className="ml-2 font-sans font-normal opacity-80">{t('viewport.dragCancel')}</span>
              </div>
            ) : focusLabel ? (
              <div className="rounded-full glass px-3 py-1.5 animate-in fade-in-0 duration-200">
                <span className="text-xs font-medium text-foreground">{focusLabel}</span>
              </div>
            ) : null}
          </div>

          {/* Top right: navigation gizmo, with the view tools stacked under it. */}
          <div className="absolute top-3 flex flex-col items-center gap-2" style={{ right: rightGutter }}>
            <ViewGizmo channel={orientation} onAxis={(direction) => requestCamera({ kind: 'axis', direction })} />
            <NavigationTools
              onZoom={(direction) => requestCamera({ kind: 'zoom', factor: direction > 0 ? 0.84 : 1.19 })}
              onFrame={() => frameSelection()}
              onReset={() => goToView('auto')}
              onView={goToView}
              hasWalls={config.sideWalls !== 'closed-tunnel'}
              hasFans={config.sideWalls === 'closed-tunnel'}
              helpOpen={helpOpen}
              onHelpOpenChange={setHelpOpen}
              frameLabel={frameLabel}
            />
            {/* Ray tracing in shaders is heavy: only where the full-quality view already runs. */}
            {quality === 'high' && !softwareWebGL && !isMobile ? (
              <button
                type="button"
                className="glass pointer-events-auto flex h-9 w-9 items-center justify-center rounded-xl text-foreground shadow-soft transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={t('scene.photo.title')}
                title={t('scene.photo.title')}
                data-testid="open-ray-photo"
                onClick={() => {
                  clock.set({ playing: false });
                  setPhotoOpen(true);
                }}
              >
                <Aperture className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {/* On a phone the part's options sit in a slim sheet under the model, unless the page shows them
              itself; on a larger screen they live in the design sidebar beside it. */}
          {showPartSheet ? (
            <div className="absolute bottom-2 left-2 flex max-h-[46%] min-h-0 flex-col justify-end" style={{ right: 104 }}>
              <PropertiesPanel config={config} selected={selectedPart} onSelect={selectPart} onChange={onConfigChange!} compact open onOpenChange={() => undefined} />
            </div>
          ) : null}

          {/* Status bar: what is selected and what the pointer can do now. */}
          {!showPartSheet ? (
            <div className="absolute bottom-3 left-3 flex w-[calc(100%-8rem)] flex-col items-start gap-2 sm:left-4">
              {!isMobile && !preview ? (
                // In a short window it would cover the shed.
                <div className="[@media(max-height:680px)]:hidden">
                  <SkyBar clock={clock} state={config.state} district={config.district} floating />
                </div>
              ) : null}
              <div className="flex max-w-full items-center gap-2">
              {editing && selectedPart ? (
                <span
                  className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-orange-500 py-1 pl-2 pr-1 text-xs font-medium text-white shadow-elevated animate-in fade-in-0 zoom-in-95 duration-150"
                  data-testid="selection-label"
                >
                  <ShedTabIcon tab={selectedPart} className="h-3.5 w-3.5" />
                  {t('viewport.selected', { part: partName })}
                  <button
                    type="button"
                    className="ml-0.5 rounded-full px-1.5 leading-none hover:bg-white/20"
                    onClick={() => setSelectedPart(null)}
                    aria-label={t('viewport.deselect')}
                  >
                    ×
                  </button>
                </span>
              ) : null}
              {/* On a phone the open part's hint would cover the shed; its controls are right below. */}
              {preview || (isMobile && selectedPart && onOpenPart) ? null : (
                <p className="glass rounded-full px-3 py-1 text-label-12 text-muted-foreground shadow-soft" data-testid="viewport-status">
                  {statusText}
                </p>
              )}
              </div>
            </div>
          ) : null}
        </div>
      )}
      {photoOpen ? <RayPhotoDialog view={liveView} bird={config.birdType} onClose={() => setPhotoOpen(false)} /> : null}
    </div>
  );
}
