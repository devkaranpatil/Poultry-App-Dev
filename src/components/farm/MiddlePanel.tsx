import { Aperture } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { optionKey, type FarmConfig, type SetupSectionProgress } from '@/types/farm';
import { useI18n } from '@/context/I18nContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { useEditHistory } from '@/hooks/useEditHistory';
import { hasSoftwareWebGL } from '@/lib/renderCapability';
import { createOrientationChannel } from '@/lib/orientationChannel';
import {
  PART_ORDER,
  cycleOptionPatch,
  handlesForPart,
  partLabelKey,
  type EditablePart,
  type FocusTarget,
  type ResizeKey,
} from '@/lib/sceneEdit';
import { isTypingTarget, resolveViewportKey, type ViewName } from '@/lib/viewportKeys';
import {
  ENVIRONMENT_STORAGE_KEY,
  readEnvironmentChoice,
  resolveEnvironment,
  saveSceneChoice,
  weathersFor,
  type EnvironmentChoice,
} from '@/lib/sceneEnvironment';
import { createDayClock } from '@/lib/dayClock';
import { LiveViewRegistrar, RayPhotoDialog, type LiveView } from './RayPhotoDialog';
import { SkyBar } from './SkyBar';
import { EnvironmentPicker } from './EnvironmentPicker';
import {
  formatModalLabel,
  modalAxes,
  modalClick,
  modalKey,
  modalLabel,
  modalPatch,
  modalPointer,
  startModal,
  type ModalKind,
  type ModalState,
  type ScreenPoint,
} from '@/lib/modalTransform';
import type { CameraPreset, CameraRequest } from './CameraController';
import type { DragState } from './scene/EditHandles';
import { ViewGizmo } from './ViewGizmo';
import { PropertiesPanel } from './PropertiesPanel';
import { ModeSwitch, NavigationTools, UndoRedo } from './ViewportTools';
import { ShedTabIcon } from './ShedControls';
import { FrameRateCap, ModalProjectorRegistrar, SnapshotRegistrar, type ModalProjector } from './scene/canvasHelpers';
import { LoadingFallback, Scene, type BuildStage, type RenderQuality } from './scene/ShedScene';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';

interface MiddlePanelProps {
  config: FarmConfig;
  isReady?: boolean;
  missingItems?: string[];
  sectionProgress?: SetupSectionProgress;
  /** When given, the model can be edited in place: select a part, drag its grips, choose its options. */
  onConfigChange?: (patch: Partial<FarmConfig>) => void;
  /**
   * The selected part, when the page shares it with a sidebar (picking a part opens its tab there,
   * and a tab selects its part here). Without these the view keeps its own selection.
   */
  selectedPart?: EditablePart | null;
  onSelectedPartChange?: (part: EditablePart | null) => void;
  /** A camera view a farm section asks for (spec 4.2); applied whenever it changes. */
  view?: ViewName;
  /**
   * On a phone, the picked part's options in a slim sheet over the model. A page that shows the part's controls
   * itself (the Farm tab's section panel) turns it off, so each control exists once.
   */
  partSheet?: boolean;
}

type QualityMode = 'auto' | RenderQuality;

/** Lowest to highest: Auto moves along this as the frame rate changes. */
const QUALITY_LADDER: RenderQuality[] = ['lite', 'balanced', 'high'];

// Development only: `?perf` on any farm page shows r3f-perf's frame time, draw calls and GPU memory over the model.
// The import sits behind import.meta.env.DEV, so production builds leave it out.
const DevPerf = import.meta.env.DEV ? lazy(async () => ({ default: (await import('r3f-perf')).Perf })) : () => null;
const showPerf = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('perf');


const VIEW_PRESET: Record<ViewName, CameraPreset> = {
  auto: 'auto',
  front: 'front',
  back: 'back',
  side: 'side',
  'other-side': 'other-side',
  top: 'top',
  inside: 'inside',
  'focus-entry': 'focus-entry',
  'focus-walls': 'focus-walls',
  'focus-feeding': 'focus-feeding',
  'focus-fans': 'focus-fans',
};

const FOCUS_OF: Partial<Record<CameraPreset, FocusTarget>> = {
  'focus-entry': 'entry',
  'focus-walls': 'walls',
  'focus-feeding': 'feeding',
  'focus-fans': 'fans',
};

type CameraRequestInput = CameraRequest extends infer R ? (R extends CameraRequest ? Omit<R, 'id'> : never) : never;

export function MiddlePanel({
  config,
  isReady = false,
  missingItems = [],
  sectionProgress,
  onConfigChange,
  selectedPart: controlledPart,
  onSelectedPartChange,
  view,
  partSheet = true,
}: MiddlePanelProps) {
  const { t } = useI18n();
  const isMobile = useIsMobile();
  const reducedMotion = usePrefersReducedMotion();
  const [buildStage, setBuildStage] = useState<BuildStage>(1);
  const [cameraRequest, setCameraRequest] = useState<CameraRequest | null>(null);
  const [lastView, setLastView] = useState<ViewName>('auto');
  const requestId = useRef(0);
  const [focusHighlight, setFocusHighlight] = useState<FocusTarget | null>(null);
  const [editMode, setEditMode] = useState(true);
  const [ownPart, setOwnPart] = useState<EditablePart | null>(null);
  // The landscape follows the location unless the grower picks one.
  const [environmentChoice, setEnvironmentChoice] = useState<EnvironmentChoice>(readEnvironmentChoice);
  const environment = resolveEnvironment(environmentChoice, config.state, config.district);
  const chooseEnvironment = useCallback((choice: EnvironmentChoice) => {
    setEnvironmentChoice(choice);
    saveSceneChoice(ENVIRONMENT_STORAGE_KEY, choice, 'auto');
  }, []);
  // The hour and the weather live outside React, so playing the day through does not re-render the page. Fog or snow
  // the new place does not get is dropped when the location changes.
  const [clock] = useState(() => createDayClock());
  const liveView = useRef<LiveView | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  useEffect(() => {
    const { veil } = clock.get();
    if (veil !== 'none' && !weathersFor(config.state, config.district).includes(veil)) clock.set({ veil: 'none' });
  }, [clock, config.state, config.district]);
  const selectedPart = controlledPart !== undefined ? controlledPart : ownPart;
  const setSelectedPart = onSelectedPartChange ?? setOwnPart;
  const [hoveredPart, setHoveredPart] = useState<EditablePart | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const orientation = useMemo(() => createOrientationChannel(), []);
  const [qualityMode, setQualityMode] = useState<QualityMode>(() => {
    if (typeof window === 'undefined') return 'auto';
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem('farm.qualityMode');
    } catch {
      // Storage blocked: use the automatic choice.
    }
    return stored === 'high' || stored === 'balanced' || stored === 'lite' || stored === 'auto' ? stored : 'auto';
  });
  const area = config.length * config.width;
  const volume = area * ((config.eavesHeight + config.ridgeHeight) / 2);
  const softwareWebGL = hasSoftwareWebGL();
  const autoQuality: RenderQuality = (() => {
    if (typeof window === 'undefined') return 'balanced';
    const nav = window.navigator as Navigator & { deviceMemory?: number };
    const cores = nav.hardwareConcurrency ?? 8;
    const memory = nav.deviceMemory ?? 8;
    const lowEndDevice = cores <= 4 || memory <= 4;
    if (softwareWebGL || area > 700 || (lowEndDevice && area > 300)) return 'lite';
    if (area > 320 || lowEndDevice) return 'balanced';
    return 'high';
  })();
  // Item 21 of docs/next-steps.md: on Auto, the guess above is only the start. drei's PerformanceMonitor lowers the
  // quality a step when the frame rate falls and raises it again (never above the guess) when it recovers; after
  // three swings it settles on Lite.
  const [autoDrop, setAutoDrop] = useState(0);
  const autoStart = QUALITY_LADDER.indexOf(autoQuality);
  const measuredQuality = QUALITY_LADDER[Math.max(0, autoStart - autoDrop)];
  const quality: RenderQuality = qualityMode === 'auto' ? measuredQuality : qualityMode;
  const qualityLabel: Record<QualityMode, string> = {
    auto: t('middle.qualityAuto'),
    high: t('middle.qualityHigh'),
    balanced: t('middle.qualityBalanced'),
    lite: t('middle.qualityLite'),
  };
  const maxDpr = quality === 'high' ? 1.35 : quality === 'balanced' ? 1.15 : 1.0;
  const resolvedDpr = typeof window === 'undefined' ? maxDpr : Math.min(maxDpr, window.devicePixelRatio || maxDpr);
  // Software WebGL shades every pixel on the CPU: on Auto, a quarter of the pixels keeps the page responsive.
  // A quality the user picked is respected.
  const dprRange: [number, number] = softwareWebGL && qualityMode === 'auto' ? [0.5, 0.5] : [1, resolvedDpr];
  const hasSize =
    sectionProgress?.size ??
    (config.length > 0 && config.width > 0 && config.eavesHeight > 0 && config.ridgeHeight > config.eavesHeight);
  const hasShed = sectionProgress?.shed ?? true;
  // The location only matters for the money steps, so it never holds back the model: the birds show as soon as
  // they are chosen.
  const hasBirds = sectionProgress?.birds ?? true;
  const targetBuildStage: BuildStage = !hasSize ? 1 : !hasShed ? 3 : !hasBirds ? 5 : 6;
  const focusLabel = focusHighlight ? t(`middle.focus.${focusHighlight}`) : null;

  const canEdit = isReady && Boolean(onConfigChange);
  const editing = canEdit && editMode && buildStage >= 2;
  const showPartSheet = editing && isMobile && partSheet;
  const history = useEditHistory(config, onConfigChange, isReady);

  const requestCamera = useCallback((input: CameraRequestInput) => {
    requestId.current += 1;
    setCameraRequest({ ...input, id: requestId.current } as CameraRequest);
  }, []);

  const goToView = useCallback(
    (view: ViewName) => {
      const preset = VIEW_PRESET[view];
      setLastView(view);
      requestCamera({ kind: 'preset', preset });
      setFocusHighlight(FOCUS_OF[preset] ?? null);
    },
    [requestCamera]
  );

  // A farm section points the camera at its part of the model: once per change, so the farmer can still look around.
  useEffect(() => {
    if (view) goToView(view);
  }, [view, goToView]);

  const selectPart = useCallback(
    (part: EditablePart | null) => {
      setSelectedPart(part);
      // A phone has no room to hunt for grips: a part with grips is framed so they are all on screen.
      if (part && isMobile && handlesForPart(part).length > 0) requestCamera({ kind: 'frame', part });
    },
    [isMobile, requestCamera, setSelectedPart]
  );

  const frameSelection = useCallback(
    (part: EditablePart | null = selectedPart) => requestCamera({ kind: 'frame', part }),
    [requestCamera, selectedPart]
  );

  const setMode = useCallback((edit: boolean) => {
    setEditMode(edit);
    if (!edit) {
      setSelectedPart(null);
      setHoveredPart(null);
    }
  }, [setSelectedPart]);

  useEffect(() => {
    if (!focusHighlight) return;
    const timer = setTimeout(() => setFocusHighlight(null), 1800);
    return () => clearTimeout(timer);
  }, [focusHighlight]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem('farm.qualityMode', qualityMode);
    } catch {
      // The choice then lasts for this visit only.
    }
  }, [qualityMode]);

  useEffect(() => {
    if (!isReady) {
      setBuildStage(1);
      return;
    }
    if (buildStage === targetBuildStage) return;
    const timer = setTimeout(() => {
      setBuildStage((prev) => {
        if (prev < targetBuildStage) return (prev + 1) as BuildStage;
        if (prev > targetBuildStage) return (prev - 1) as BuildStage;
        return prev;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [isReady, buildStage, targetBuildStage]);

  // Whatever the keyboard handler needs, current on every press without re-binding the listener.
  const keyState = useRef({ config, selectedPart, editing, helpOpen, history, onConfigChange });
  keyState.current = { config, selectedPart, editing, helpOpen, history, onConfigChange };

  // Blender-style G (grab) and S (scale): the pointer or typed numbers change the selected part's
  // sizes live; a click or Enter keeps them, Esc or a right click puts them back. One undo step.
  const projectorRef = useRef<ModalProjector | null>(null);
  const modalRef = useRef<ModalState | null>(null);
  const pointerRef = useRef<ScreenPoint>({ x: 0, y: 0 });
  const tRef = useRef(t);
  tRef.current = t;

  const updateModal = useCallback((next: ModalState) => {
    const { config: current, onConfigChange: apply, history: edits } = keyState.current;
    const patch = modalPatch(next);
    const diff = Object.fromEntries(
      (Object.keys(patch) as Array<keyof typeof patch>).filter((key) => patch[key] !== current[key]).map((key) => [key, patch[key]])
    );
    if (apply && Object.keys(diff).length > 0) apply(diff);
    if (next.status === 'active') {
      modalRef.current = next;
      setDragState({ key: 'length', text: formatModalLabel(modalLabel(next), (key) => tRef.current(key)) });
      return;
    }
    modalRef.current = null;
    setDragState(null);
    edits.endGroup();
  }, []);

  const beginModal = useCallback(
    (kind: ModalKind) => {
      const { config: current, selectedPart: part, history: edits } = keyState.current;
      const projector = projectorRef.current;
      if (!projector) return false;
      const state = startModal(kind, part, current, pointerRef.current, projector.centre(current.eavesHeight), projector.metresPerPixel());
      if (!state) return false;
      edits.beginGroup();
      updateModal(state);
      return true;
    },
    [updateModal]
  );

  // The pointer drives an active transform; a click ends it without reaching the scene or the orbit.
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
      if (modalRef.current) updateModal(modalPointer(modalRef.current, pointerRef.current));
    };
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    let swallowClick = false;
    const onDown = (event: PointerEvent) => {
      if (!modalRef.current) return;
      swallow(event);
      swallowClick = true;
      updateModal(modalClick(modalRef.current, event.button));
    };
    const onAfter = (event: Event) => {
      if (swallowClick) swallow(event);
      if (event.type === 'click' || event.type === 'contextmenu') swallowClick = false;
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerdown', onDown, true);
    for (const type of ['pointerup', 'click', 'contextmenu']) window.addEventListener(type, onAfter, true);
    return () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerdown', onDown, true);
      for (const type of ['pointerup', 'click', 'contextmenu']) window.removeEventListener(type, onAfter, true);
    };
  }, [updateModal]);

  // Leaving edit mode or changing the selection cancels a transform in progress.
  useEffect(() => {
    if (modalRef.current) updateModal(modalKey(modalRef.current, 'Escape'));
  }, [editing, selectedPart, updateModal]);

  useEffect(() => {
    if (!isReady) return undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTypingTarget(event.target)) return;
      const state = keyState.current;
      const modal = modalRef.current;
      if (modal) {
        // While a transform runs, every key is its own (digits would otherwise switch views).
        event.preventDefault();
        updateModal(modalKey(modal, event.key));
        return;
      }
      const canTransform = state.editing && Boolean(state.onConfigChange) && modalAxes(state.selectedPart).length > 0;
      const action = resolveViewportKey(event, { canTransform });
      if (!action) return;
      // A menu, dialog or popover with focus keeps its own keys.
      const inOverlay = event.target instanceof Element && event.target.closest('[role="dialog"],[role="menu"],[role="listbox"]');
      if (inOverlay && action.type !== 'undo' && action.type !== 'redo') return;

      switch (action.type) {
        case 'view': {
          if (action.view === 'focus-walls' && state.config.sideWalls === 'closed-tunnel') return;
          if (action.view === 'focus-fans' && state.config.sideWalls !== 'closed-tunnel') return;
          event.preventDefault();
          goToView(action.view);
          return;
        }
        case 'orbit':
          event.preventDefault();
          requestCamera({ kind: 'orbit', azimuth: action.azimuth, polar: action.polar });
          return;
        case 'opposite':
          event.preventDefault();
          requestCamera({ kind: 'opposite' });
          return;
        case 'zoom':
          event.preventDefault();
          requestCamera({ kind: 'zoom', factor: action.direction > 0 ? 0.84 : 1.19 });
          return;
        case 'reset':
          event.preventDefault();
          goToView('auto');
          return;
        case 'frame':
          event.preventDefault();
          requestCamera({ kind: 'frame', part: state.selectedPart });
          return;
        case 'undo':
          if (state.history.undo()) event.preventDefault();
          return;
        case 'redo':
          if (state.history.redo()) event.preventDefault();
          return;
        case 'toggle-mode': {
          // Only when nothing has focus, so Tab still moves between controls.
          const active = document.activeElement;
          if (active && active !== document.body) return;
          if (!state.onConfigChange) return;
          event.preventDefault();
          setMode(!state.editing);
          return;
        }
        case 'help':
          event.preventDefault();
          setHelpOpen((open) => !open);
          return;
        case 'escape':
          if (state.helpOpen) {
            setHelpOpen(false);
            return;
          }
          if (state.selectedPart) {
            event.preventDefault();
            setSelectedPart(null);
          }
          return;
        case 'modal':
          if (beginModal(action.kind)) event.preventDefault();
          return;
        case 'cycle': {
          const part = state.selectedPart;
          if (!state.editing || !part || part === 'size' || !state.onConfigChange) return;
          const patch = cycleOptionPatch(part, state.config, action.direction);
          if (Object.keys(patch).length === 0) return;
          event.preventDefault();
          state.onConfigChange(patch);
          return;
        }
        default:
          return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isReady, goToView, requestCamera, setMode, updateModal, beginModal, setSelectedPart]);

  // Test hook: select parts without WebGL picking, read the selection, undo. Not in production builds.
  useEffect(() => {
    if (import.meta.env.PROD) return undefined;
    const target = window as unknown as { __farmEditor?: Record<string, unknown> };
    target.__farmEditor = {
      select: (part: EditablePart | null) => {
        if (part !== null && !PART_ORDER.includes(part)) throw new Error(`Unknown part ${part}`);
        selectPart(part);
      },
      getSelected: () => keyState.current.selectedPart,
      getHandles: () => handlesForPart(keyState.current.editing ? keyState.current.selectedPart : null),
      isEditing: () => keyState.current.editing,
      undo: () => keyState.current.history.undo(),
      redo: () => keyState.current.history.redo(),
      frame: () => requestCamera({ kind: 'frame', part: keyState.current.selectedPart }),
    };
    return () => {
      delete target.__farmEditor;
    };
  }, [selectPart, requestCamera]);

  // Leaving edit mode or the model going away clears the selection and any hover.
  useEffect(() => {
    if (!editing) {
      setHoveredPart(null);
      setDragState(null);
    }
  }, [editing]);

  const handleLabels: Record<ResizeKey, string> = {
    length: t('left.length'),
    width: t('left.width'),
    eavesHeight: t('left.eaves'),
    ridgeHeight: t('left.ridge'),
  };
  const partName = selectedPart ? t(partLabelKey(selectedPart)) : '';
  const hasGrips = handlesForPart(selectedPart).length > 0;
  const statusText = !canEdit
    ? t('middle.dragHint')
    : !editMode
      ? t('viewport.status.view')
      : !selectedPart
        ? isMobile
          ? t('viewport.status.idleTouch')
          : t('viewport.status.idle')
        : selectedPart === 'roof' || selectedPart === 'roofSheet'
          ? t('viewport.status.roof')
          : hasGrips
            ? t('viewport.status.grips')
            : t('viewport.status.options');
  const frameLabel = selectedPart ? t('viewport.frameSelected') : t('viewport.frameAll');
  const guides = useMemo<ResizeKey[]>(
    () => (editing ? handlesForPart(selectedPart).filter((key): key is ResizeKey => key !== 'corner') : []),
    [editing, selectedPart]
  );
  const rightGutter = 12;

  return (
    <div className="relative h-full w-full panel-middle" data-panel-bounds>
      {/* The canvas fills the whole area; everything else floats over it. */}
      {/* isolate: the labels drawn into the scene stay under the panels floating over it. */}
      <div className="absolute inset-0 isolate canvas-container">
        {isReady ? (
          <div
            className="h-full w-full"
            role="img"
            aria-label={t('middle.sceneDescription', {
              length: config.length,
              width: config.width,
              housing: t(optionKey('housing', config.housingSystem)),
              roof: t(optionKey('roof', config.roofType)),
              sheet: t(optionKey('roofSheet', config.roofSheet)),
              walls: t(optionKey('sideWalls', config.sideWalls)),
              bird: t(optionKey('bird', config.birdType)),
              feeding: t(optionKey('feeding', config.feedingSystem)),
            })}
            data-testid="scene-canvas"
            data-view={lastView}
            data-build-stage={buildStage}
            data-quality={quality}
            data-bird={config.birdType}
            data-feeding={config.feedingSystem}
            data-selected={selectedPart ?? ''}
            data-mode={editMode ? 'edit' : 'view'}
          >
            <Canvas
              // The live view rests while a photo is drawn, so the graphics chip works on one picture at a time.
              frameloop={photoOpen ? 'never' : softwareWebGL ? 'demand' : 'always'}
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
                  orientation={orientation}
                  guides={guides}
                  environment={environment}
                  clock={clock}
                />
              </Suspense>
            </Canvas>
          </div>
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
              {!isMobile ? <SkyBar clock={clock} state={config.state} district={config.district} floating /> : null}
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
              <p className="glass rounded-full px-3 py-1 text-label-12 text-muted-foreground shadow-soft" data-testid="viewport-status">
                {statusText}
              </p>
              </div>
            </div>
          ) : null}
        </div>
      )}
      {photoOpen ? <RayPhotoDialog view={liveView} bird={config.birdType} onClose={() => setPhotoOpen(false)} /> : null}
    </div>
  );
}
