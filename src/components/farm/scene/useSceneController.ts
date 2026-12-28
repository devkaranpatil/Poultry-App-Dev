// What a 3D farm view needs besides its buttons: the camera requests, the selection, the edits and their undo, the
// keyboard, the landscape and the quality level. The screen around the canvas draws its own controls from this.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FarmConfig, SetupSectionProgress } from '@/types/farm';
import { useI18n } from '@/context/I18nContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { NO_UNDO, type FarmUndo } from '@/hooks/useFarmHistory';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { hasSoftwareWebGL } from '@/lib/renderCapability';
import { PART_ORDER, cycleOptionPatch, handlesForPart, partLabelKey, type EditablePart, type FocusTarget, type ResizeKey } from '@/lib/sceneEdit';
import { isTypingTarget, resolveViewportKey, type ViewName } from '@/lib/viewportKeys';
import { ENVIRONMENT_STORAGE_KEY, readEnvironmentChoice, resolveEnvironment, saveSceneChoice, weathersFor, type EnvironmentChoice } from '@/lib/sceneEnvironment';
import { DEFAULT_HOUR, createDayClock } from '@/lib/dayClock';
import { formatModalLabel, modalAxes, modalClick, modalKey, modalLabel, modalPatch, modalPointer, startModal, type ModalKind, type ModalState, type ScreenPoint } from '@/lib/modalTransform';
import type { CameraPreset, CameraRequest } from '../CameraController';
import type { DragState } from './EditHandles';
import type { ModalProjector } from './canvasHelpers';
import type { LiveView } from './LiveViewRegistrar';
import type { BuildStage, RenderQuality } from './ShedScene';
import { useLandViews, type LookRequest, type ViewScope } from './useLandViews';

export interface SceneControllerProps {
  config: FarmConfig;
  isReady?: boolean;
  missingItems?: string[];
  sectionProgress?: SetupSectionProgress;
  /** When given, the model can be edited in place: select a part, drag its grips, choose its options. */
  onConfigChange?: (patch: Partial<FarmConfig>) => void;
  /** The farm's undo, shared with the rest of the page. Without it the view offers none. */
  history?: FarmUndo;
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
  /** `config` is a farm being offered: it is only looked at. */
  preview?: boolean;
  /**
   * To look at and tap only (the home page): no keyboard shortcuts, no zoom that would trap the page's scroll. Always a clear
   * green morning, seen from the entry corner, whatever landscape and hour the visitor last picked on their own farm.
   */
  showcase?: boolean;
}

export type QualityMode = 'auto' | RenderQuality;

/** Lowest to highest: Auto moves along this as the frame rate changes. */
const QUALITY_LADDER: RenderQuality[] = ['lite', 'balanced', 'high'];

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

export function useSceneController({
  config,
  isReady = false,
  sectionProgress,
  onConfigChange,
  history = NO_UNDO,
  selectedPart: controlledPart,
  onSelectedPartChange,
  view,
  partSheet = true,
  preview = false,
  showcase = false,
}: Omit<SceneControllerProps, 'missingItems'>) {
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
  const [environmentChoice, setEnvironmentChoice] = useState<EnvironmentChoice>(() => (showcase ? 'plains' : readEnvironmentChoice()));
  const environment = resolveEnvironment(environmentChoice, config.state, config.district);
  const chooseEnvironment = useCallback((choice: EnvironmentChoice) => {
    setEnvironmentChoice(choice);
    saveSceneChoice(ENVIRONMENT_STORAGE_KEY, choice, 'auto');
  }, []);
  // The hour and the weather live outside React, so playing the day through does not re-render the page. Fog or snow
  // the new place does not get is dropped when the location changes.
  const [clock] = useState(() => createDayClock(showcase ? { hour: DEFAULT_HOUR, storm: 0, veil: 'none', playing: false } : undefined));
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

  const requestCamera = useCallback((input: CameraRequestInput) => {
    requestId.current += 1;
    setCameraRequest({ ...input, id: requestId.current } as CameraRequest);
  }, []);

  const look = useCallback((request: LookRequest) => requestCamera({ kind: 'look', ...request }), [requestCamera]);
  const land = useLandViews(config, look, quality, isMobile);
  const { scope, setScope } = land;
  const canEdit = isReady && !preview && (Boolean(onConfigChange) || showcase);
  // Looking at all the land or at the floor changes nothing: grips and picking are for the shed view.
  const editing = canEdit && editMode && buildStage >= 2 && scope === 'shed';
  const showPartSheet = editing && isMobile && partSheet;

  const goToView = useCallback(
    (view: ViewName) => {
      setScope('shed');
      const preset = VIEW_PRESET[view];
      setLastView(view);
      requestCamera({ kind: 'preset', preset });
      setFocusHighlight(FOCUS_OF[preset] ?? null);
    },
    [requestCamera, setScope]
  );

  // The land was removed while all of it was on screen: the view closes as its own button closes it, so the camera comes
  // back to the shed and an undo does not jump into the land again.
  useEffect(() => {
    if (land.landGone) goToView('auto');
  }, [land.landGone, goToView]);

  /** To all the land or the floor; the shed view is the usual overview. */
  const lookAt = useCallback(
    (next: ViewScope) => {
      if (next === 'shed') {
        goToView('auto');
        return;
      }
      // The open part stays open: its panel may be what asked for this view. Nothing can be picked in it (see `editing`).
      setFocusHighlight(null);
      setScope(next);
    },
    [goToView, setScope]
  );

  // A farm section points the camera at its part of the model: once per change, so the farmer can still look around.
  // A farm on offer is seen whole, and the view goes back with the farmer's own.
  const offered = preview ? config : null;
  useEffect(() => {
    if (offered) goToView('auto');
    else if (view) goToView(view);
  }, [view, goToView, offered]);
  useEffect(() => {
    if (showcase) requestCamera({ kind: 'preset', preset: 'welcome' });
  }, [showcase, requestCamera]);

  const selectPart = useCallback(
    (part: EditablePart | null) => {
      setSelectedPart(part);
      // A phone has no room to hunt for grips: a part with grips is framed so they are all on screen.
      if (part && isMobile && !showcase && handlesForPart(part).length > 0) requestCamera({ kind: 'frame', part });
    },
    [isMobile, showcase, requestCamera, setSelectedPart]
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
    // Cancelling is not another change: the history puts back exactly the farm from before.
    const putBack = next.status === 'cancelled' && edits.cancelGroup();
    if (!putBack && apply && Object.keys(diff).length > 0) apply(diff);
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

  // Leaving the page in the middle keeps the size shown, and closes its step so that later changes are steps of their own.
  useEffect(
    () => () => {
      if (modalRef.current) keyState.current.history.endGroup();
    },
    []
  );

  // Leaving edit mode or changing the selection cancels a transform in progress.
  useEffect(() => {
    if (modalRef.current) updateModal(modalKey(modalRef.current, 'Escape'));
  }, [editing, selectedPart, updateModal]);

  useEffect(() => {
    if (!isReady || showcase) return undefined;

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
  }, [isReady, showcase, goToView, requestCamera, setMode, updateModal, beginModal, setSelectedPart]);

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

  return {
    config,
    onConfigChange,
    showcase,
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
    buildStage,
    lastView,
    dprRange,
    autoStart,
    setAutoDrop,
    projectorRef,
    cameraRequest,
    focusHighlight,
    hoveredPart,
    setHoveredPart,
    setDragState,
    handleLabels,
    reducedMotion,
    guides,
    partName,
    statusText,
    frameLabel,
    land,
    lookAt,
  };
}

export type SceneController = ReturnType<typeof useSceneController>;
