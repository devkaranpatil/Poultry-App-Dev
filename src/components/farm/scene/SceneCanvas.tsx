// The canvas of a 3D farm view, driven by useSceneController. It draws no controls of its own.
import { Suspense, lazy } from 'react';
import { Canvas } from '@react-three/fiber';
import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { useI18n } from '@/context/I18nContext';
import { optionKey } from '@/types/farm';
import { formatNumber } from '@/lib/format';
import { FrameRateCap, ModalProjectorRegistrar, SnapshotRegistrar } from './canvasHelpers';
import { LiveViewRegistrar } from './LiveViewRegistrar';
import { PartLabels, type ModelPart } from './PartLabels';
import type { SceneAlerts } from './ShedAlertMarks';
import { LoadingFallback, Scene } from './ShedScene';
import type { SceneController } from './useSceneController';

// Development only: `?perf` on any farm page shows r3f-perf's frame time, draw calls and GPU memory over the model.
// The import sits behind import.meta.env.DEV, so production builds leave it out.
const DevPerf = import.meta.env.DEV ? lazy(async () => ({ default: (await import('r3f-perf')).Perf })) : () => null;
const showPerf = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('perf');

interface SceneCanvasProps {
  controller: SceneController;
  /** Out of sight: nothing is drawn. */
  resting?: boolean;
  onOpenPart?: (part: ModelPart) => void;
  openedPart?: ModelPart | null;
  onOpenHouse?: (id: string) => void;
  alerts?: SceneAlerts;
}

export function SceneCanvas({ controller, resting = false, onOpenPart, openedPart = null, onOpenHouse, alerts }: SceneCanvasProps) {
  const { t } = useI18n();
  const {
    buildStage,
    lastView,
    quality,
    qualityMode,
    dprRange,
    autoStart,
    setAutoDrop,
    projectorRef,
    cameraRequest,
    focusHighlight,
    hoveredPart,
    setHoveredPart,
    dragState,
    setDragState,
    handleLabels,
    reducedMotion,
    guides,
    selectedPart,
    setSelectedPart,
    editMode,
    editing,
    photoOpen,
    softwareWebGL,
    liveView,
    isMobile,
    selectPart,
    frameSelection,
    history,
    environment,
    clock,
    config,
    onConfigChange,
    showcase,
    land,
  } = controller;
  const { fit, pieces, scope, houses, space, insets, clear, keyOpen } = land;
  // The names and the badges are there to tap, so not while a part is dragged or a photo drawn.
  const tapping = editMode && !dragState && !photoOpen;
  // One house without land keeps its own part names; several, or land, place them with all the others (SceneNames).
  const parts = onOpenPart && tapping && scope === 'shed' ? onOpenPart : undefined;
  const alone = !fit && houses.length === 1;
  return (
    <div
      className="h-full w-full"
      role="img"
      aria-label={[t('middle.sceneDescription', {
        length: config.length,
        width: config.width,
        housing: t(optionKey('housing', config.housingSystem)),
        roof: t(optionKey('roof', config.roofType)),
        sheet: t(optionKey('roofSheet', config.roofSheet)),
        walls: t(optionKey('sideWalls', config.sideWalls)),
        bird: t(optionKey('bird', config.birdType)),
        feeding: t(optionKey('feeding', config.feedingSystem)),
      }),
      ...(fit
        ? [
            t('land.view.planName', {
              length: formatNumber(Math.max(fit.plot.lengthM, fit.plot.widthM)),
              width: formatNumber(Math.min(fit.plot.lengthM, fit.plot.widthM)),
              sheds: fit.placed.length === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: formatNumber(fit.placed.length) }),
            }),
          ]
        : []),
      ].join(' ')}
      data-testid="scene-canvas"
      data-view={lastView}
      data-build-stage={buildStage}
      data-quality={quality}
      data-bird={config.birdType}
      data-feeding={config.feedingSystem}
      data-selected={selectedPart ?? ''}
      data-mode={editMode ? 'edit' : 'view'}
      data-scope={scope}
    >
      <Canvas
        // The live view rests while a photo is drawn, so the graphics chip works on one picture at a time.
        frameloop={photoOpen || resting ? 'never' : softwareWebGL ? 'demand' : 'always'}
        shadows={quality !== 'lite'}
        dpr={dprRange}
        performance={{ min: 0.55 }}
        // Antialiasing wherever the GPU can afford it: without it thin frame members break into dotted lines.
        gl={{ antialias: !softwareWebGL || quality !== 'lite', powerPreference: 'high-performance' }}
        onCreated={({ gl, scene }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = quality === 'lite' ? 1 : 1.05;
          // Lets automated tests inspect what was actually built. Not exposed in production builds.
          if (!import.meta.env.PROD) (window as unknown as { __farmScene?: THREE.Scene }).__farmScene = scene;
        }}
        onPointerMissed={(event) => {
          // A click on empty ground or sky deselects, as in Blender.
          if (event.type === 'click' && editing) setSelectedPart(null);
        }}
      >
        <AdaptiveDpr pixelated />
        {qualityMode === 'auto' && !softwareWebGL ? (
          <PerformanceMonitor
            flipflops={3}
            onDecline={() => setAutoDrop((drop) => Math.min(autoStart, drop + 1))}
            onIncline={() => setAutoDrop((drop) => Math.max(0, drop - 1))}
            onFallback={() => setAutoDrop(autoStart)}
          />
        ) : null}
        {import.meta.env.DEV && showPerf ? (
          <Suspense fallback={null}>
            <DevPerf position="bottom-right" minimal />
          </Suspense>
        ) : null}
        {softwareWebGL && <FrameRateCap fps={6} />}
        <SnapshotRegistrar />
        <LiveViewRegistrar view={liveView} />
        <ModalProjectorRegistrar projector={projectorRef} />
        <Suspense fallback={<LoadingFallback label={t('middle.loadingModel')} />}>
          <Scene
            config={config}
            buildStage={buildStage}
            quality={quality}
            cameraRequest={cameraRequest}
            focusHighlight={focusHighlight}
            editing={editing}
            selected={editing ? selectedPart : null}
            hovered={hoveredPart}
            hoverEnabled={editing && !softwareWebGL && !isMobile && !dragState}
            onSelect={selectPart}
            onHover={setHoveredPart}
            onFrame={(part) => frameSelection(part)}
            onConfigChange={onConfigChange}
            handleLabels={handleLabels}
            touch={isMobile}
            reducedMotion={reducedMotion}
            onDragChange={setDragState}
            onDragStart={history.beginGroup}
            onDragEnd={history.endGroup}
            onDragCancel={history.cancelGroup}
            guides={guides}
            environment={environment}
            clock={clock}
            movable={!showcase}
            onOpenHouse={tapping ? onOpenHouse : undefined}
            alerts={tapping ? alerts : undefined}
            scope={scope}
            houses={houses}
            fit={fit}
            space={space}
            pieces={pieces}
            insets={scope === 'land' ? clear : insets}
            keyOpen={keyOpen}
            onOpenPart={parts}
            openedPart={openedPart}
          />
          {parts && alone ? <PartLabels config={config} opened={openedPart} onOpen={parts} /> : null}
        </Suspense>
      </Canvas>
    </div>
  );
}
