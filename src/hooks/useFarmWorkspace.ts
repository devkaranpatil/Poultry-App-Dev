import { useState, useCallback, useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DEFAULT_CONFIG, FarmConfig, CalculationResult, normalizeFarmConfig, clampDimension, optionKey } from '@/types/farm';
import { CALC_ERROR, calculationKey, isCalculationErrorKey, useFarmCalculations } from '@/hooks/useFarmCalculations';
import { toast } from '@/components/ui/sonner';
import type { FarmBase } from '@/context/FarmWorkspaceContext';
import { useFarmHistory, type FarmUndo } from '@/hooks/useFarmHistory';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { newChat, useAiAssistant, type AiAssistant } from '@/hooks/useAiAssistant';
import { useIsMobile } from '@/hooks/use-mobile';
import { useFarmAutosave, type FarmAutosave } from '@/hooks/useFarmAutosave';
import { closeOpenFarm, sendLeftover } from '@/lib/farmSync';
import { loadOpenFarm, ownLoan, ownPrices, type OpenFarm } from '@/lib/openFarm';
import { clearGuestFarm, loadGuestFarm, numbersOnly, saveGuestFarm, type GuestWelcome } from '@/lib/guestFarm';
import { SHARE_PARAM, buildShareUrl, clearDraft, decodeShareParam, loadDraft, saveDraft } from '@/lib/configPersistence';
import { DEMO_FARM } from '@/lib/demoFarm';
import { buildShareMessage, whatsappUrl } from '@/lib/shareText';
import { clearEstimateHandoff, peekEstimateHandoff } from '@/lib/estimateHandoff';
import { defaultPoultryAssumptions, type PoultryAssumptions, type PoultryReturns } from '@/lib/poultryFinance';
import { houses, isMixed } from '@/lib/shedGroups';
import { farmFinancials, farmTotals } from '@/lib/farmTotals';
import { poultryLoanTerms, type LoanTerms } from '@/lib/loan';
import { clampAssumptions } from '@/lib/inputLimits';
import { applyActions, patchActions, type ActionResult, type FarmAction } from '@/lib/farmActions';
import { withConfig, type FarmState } from '@/lib/farmState';

export const EMPTY_CONFIG: FarmConfig = normalizeFarmConfig({
  ...DEFAULT_CONFIG,
  length: 0,
  width: 0,
  eavesHeight: 0,
  ridgeHeight: 0,
  state: '',
  district: '',
});

/** No size chosen yet: a blank farm stands at the smallest sizes allowed, which are nobody's shed. */
const isUnsizedConfig = (config: FarmConfig) =>
  (['length', 'width', 'eavesHeight', 'ridgeHeight'] as const).every((size) => config[size] === EMPTY_CONFIG[size]);

/** A new shed nobody has touched yet: it is not a draft worth keeping or offering back (audit F13). */
export const isBlankConfig = (config: FarmConfig) => JSON.stringify(config) === JSON.stringify(EMPTY_CONFIG);

/** After the connection returns: how long after a try that failed the next one is made. There are no more after these. */
const RETRY_AFTER_MS = [3000, 10_000];

/** Debounce before results refresh automatically after an edit. */
const AUTO_CALCULATE_DELAY_MS = 600;

export type InitialSource = 'shared' | 'estimate' | 'draft' | 'empty' | 'demo' | 'guest' | 'plan';

interface InitialConfig { config: FarmConfig; source: InitialSource; overrides?: Record<string, number>; loanSharePct?: number; loanTerms?: LoanTerms; welcome?: GuestWelcome; record?: OpenFarm }

function readInitialConfig(base: FarmBase, owner: string | null): InitialConfig {
  if (base === '/demo') return { config: DEMO_FARM, source: 'demo' };
  if (base === '/start/farm') {
    // The visitor's own farm from the setup questions; share links, hand-offs and the signed-in draft are not theirs.
    const g = loadGuestFarm();
    return g
      ? { config: g.config, source: 'guest', overrides: g.assumptions, loanSharePct: g.loanSharePct, loanTerms: g.loanTerms ?? undefined }
      : { config: EMPTY_CONFIG, source: 'empty' };
  }
  const shared = decodeShareParam(new URLSearchParams(window.location.search).get(SHARE_PARAM));
  if (shared) return { config: shared, source: 'shared' };
  // "Save and refine" on the estimate: the same farm, with the prices the user set there.
  const handoff = peekEstimateHandoff();
  // A farm just chosen from the setup questions. A guest farm still on the device is another farm: it stays there.
  if (handoff?.welcome) return { config: handoff.config, source: 'plan', overrides: handoff.overrides, loanSharePct: handoff.loanSharePct, loanTerms: handoff.loanTerms, welcome: handoff.welcome };
  // A hand-off is stale when the farmer kept editing the guest farm after tapping Save: leave both alone. It names the
  // guest farm's stamp at Save, so any later edit (which always changes the stamp) shows, whatever the clock did;
  // hand-offs written before that field existed fall back to comparing times.
  const guestFarm = loadGuestFarm();
  const guestStamp = guestFarm?.updatedAt;
  const stale = handoff !== null && guestStamp !== undefined
    && (handoff.guestUpdatedAt !== undefined ? guestStamp !== handoff.guestUpdatedAt : guestStamp > handoff.savedAt);
  if (handoff && !stale) {
    return { config: handoff.config, source: 'estimate', overrides: handoff.overrides, loanSharePct: handoff.loanSharePct, loanTerms: handoff.loanTerms };
  }
  const record = loadOpenFarm();
  // Left here by someone else who used this device: not shown, and never saved into this account.
  if (record?.owner && owner && record.owner !== owner) {
    closeOpenFarm();
    return { config: EMPTY_CONFIG, source: 'empty' };
  }
  const draft = loadDraft();
  if (draft && record && !isBlankConfig(record.config)) {
    return { config: record.config, source: 'draft', overrides: record.assumptions, loanTerms: record.loanTerms ?? undefined, record };
  }
  if (draft && JSON.stringify(draft) !== JSON.stringify(EMPTY_CONFIG)) return { config: draft, source: 'draft' };
  return { config: EMPTY_CONFIG, source: 'empty' };
}

/** The farm as it opens: figures carried in from a saved farm or a hand-off are kept within the ranges the screens allow. */
function openingFarm({ config, overrides, loanTerms, loanSharePct }: InitialConfig): FarmState {
  const usual = poultryLoanTerms(config.birdType);
  return {
    config,
    assumptions: clampAssumptions({ ...defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), ...(overrides ?? {}) }),
    // A farmer who chose no loan on the setup questions starts without one (the own money they were shown).
    loanTerms: loanTerms ?? (loanSharePct === undefined ? usual : { ...usual, loanSharePct }),
  };
}

export interface FarmWorkspace {
  initialSource: InitialSource;
  config: FarmConfig;
  /** The old setup form's way in; everything else uses act. */
  patchConfig: (patch: Partial<FarmConfig>) => void;
  /** Replace the whole farm (a loaded or recommended setup) and tell the form to re-read it. */
  replaceConfig: (next: Partial<FarmConfig>) => void;
  /** Take a whole design with its prices; the bird's usual loan terms follow a new bird unless terms are given. */
  takeDesign: (next: { config: FarmConfig; assumptions: PoultryAssumptions; loanTerms?: LoanTerms }) => void;
  /** Changes the farm by the shared list of actions: all of them as one step, or none and the reason. */
  act: (actions: FarmAction[]) => ActionResult;
  /** A change made on the 3D model, through the same list. */
  editModel: (patch: Partial<FarmConfig>) => void;
  /** The one undo: settings, prices and loan terms, however they were changed. */
  history: FarmUndo;
  restoredConfigVersion: number;
  modelConfig: FarmConfig;
  /** The model shows a farm the guide offers, not the farmer's own. */
  previewing: boolean;
  setPreview: (config: FarmConfig | null) => void;
  isModelRenderable: boolean;
  isVisualizerReady: boolean;
  missingItems: string[];
  /** The new shed has not been touched yet (no size, no place): the page invites a start instead of listing faults. */
  isBlankSetup: boolean;
  /** No size chosen yet, though a place or a bird may be. */
  isUnsized: boolean;
  modelMissingItems: string[];
  setupProgress: number;
  setupTouched: Record<string, boolean>;
  /** A state setter: the setup form updates it with a function as well as a value. */
  setSetupTouched: Dispatch<SetStateAction<Record<string, boolean>>>;
  assumptions: PoultryAssumptions;
  setAssumptions: (next: PoultryAssumptions) => void;
  loanTerms: LoanTerms;
  setLoanTerms: (next: LoanTerms) => void;
  sitingTicks: Record<string, boolean>;
  setSitingTicks: (next: Record<string, boolean>) => void;
  includeAiSummary: boolean;
  setIncludeAiSummary: (next: boolean) => void;
  activeResult: CalculationResult | null;
  displayedResult: CalculationResult | null;
  financials: PoultryReturns | null;
  /** The yearly result when this farm was opened, to compare the present one with; null until it is known. */
  openedYear: number | null;
  /** isLoading || isRefreshing */
  busy: boolean;
  calculationError: string | null;
  retry: () => void;
  /** When the figures shown were saved, if they come from this browser because there is no connection; else null. */
  offlineFiguresFrom: number | null;
  /** The last figures worked out for this farm, open house and birds, for a page that keeps them while a change waits for the internet. */
  lastResult: CalculationResult | null;
  /** The last try found no connection, and no figures have been worked out since. */
  waitingForNet: boolean;
  ai: AiAssistant;
  share: () => Promise<void>;
  savedOpen: boolean;
  setSavedOpen: (open: boolean) => void;
  /** The note over the model after the setup questions (guest farm only); null elsewhere or once closed. */
  welcome: GuestWelcome | null;
  dismissWelcome: () => void;
  /** Saving to the account by itself (the signed-in farmer's own farm only). */
  autosave: FarmAutosave;
  /** Write a change still waiting to be saved now (before the hand-off to the account is stamped). */
  flushSave: () => void;
}

/** Whether the link holds, or the farm has, anything of the farmer's own: land, house names, prices or loan terms. */
function holdsOwnFigures({ config, assumptions, loanTerms }: FarmState): boolean {
  const named = [config, ...(config.others ?? [])].some((shed) => Boolean(shed.name));
  const prices = Object.keys(ownPrices(config, assumptions)).length > 0 || (config.others ?? []).some((shed) => Object.keys(shed.prices).length > 0);
  return config.land !== undefined || named || prices || ownLoan(config, loanTerms) !== null;
}

/**
 * The farm being worked on: its setup, prices, loan, the server's calculation for them and the advisor.
 * On the /demo base, it opens the sample farm without sign-in ("Try demo"): changes work but are not kept,
 * and the visitor's own saved draft is left alone. On /start/farm it opens the guest farm kept on the device.
 */
export function useFarmWorkspace({ base = '/farm' }: { base?: FarmBase } = {}): FarmWorkspace {
  const demo = base === '/demo';
  const guest = base === '/start/farm';
  const { t, language } = useI18n();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();
  const { token, user } = useAuth();
  const owner = user?.id ?? null;

  const [initial] = useState(() => readInitialConfig(base, owner));
  // Only once the farm is really open: while the page's other parts load, React may drop this one and start again.
  const settled = useRef(false);
  useEffect(() => {
    if (settled.current || base !== '/farm') return;
    settled.current = true;
    // Another farm is about to take the place of the one left here: what an earlier visit could not save is sent now.
    if (!initial.record) sendLeftover(token, owner);
    if (initial.source !== 'shared') clearEstimateHandoff();
    // The guest farm has just moved into the account.
    if (initial.source === 'estimate') clearGuestFarm();
  }, [base, initial, token, owner]);
  const { farm, current, commit, history } = useFarmHistory(() => openingFarm(initial));
  const { config, assumptions, loanTerms } = farm;
  // Bumped whenever a complete setup arrives from outside the form.
  const [restoredConfigVersion, setRestoredConfigVersion] = useState(initial.source === 'empty' ? 0 : 1);
  // One switch for the AI summary in the report, shown on the summary step and in the export options.
  const [includeAiSummary, setIncludeAiSummary] = useState(true);
  const [welcome, setWelcome] = useState<GuestWelcome | null>(() => (guest ? loadGuestFarm()?.welcome ?? null : initial.welcome ?? null));
  // The setup form's filled-in fields live here so they survive leaving the Design step.
  const [setupTouched, setSetupTouched] = useState<Record<string, boolean>>({});
  const [savedOpen, setSavedOpen] = useState(false);
  // The siting rules the farmer has confirmed on the Site step; the report warns about the rest.
  const [sitingTicks, setSitingTicks] = useState<Record<string, boolean>>({});

  const { calculate, isLoading, result, error: calculationError, lastCalculatedKey, savedAt, lastGood, offline, failures } = useFarmCalculations();
  // A result belongs to a setup and the assumptions it was worked out with: editing a price recalculates too.
  const currentConfigKey = calculationKey(config, assumptions);
  const hasFreshResult = lastCalculatedKey === currentConfigKey;
  const activeResult = hasFreshResult ? result : null;
  const activeCalculationError = hasFreshResult ? calculationError : null;
  // Figures from this browser's store because there was no connection (item 18): when they were saved.
  const offlineFiguresFrom = hasFreshResult ? savedAt : null;

  // Whose figures: the farm (a whole other one taking its place counts), its place, the open house, and every house's birds.
  const figuresOf = JSON.stringify([restoredConfigVersion, config.state, config.district, config.id, houses(config).map(({ id, birdType }) => [id, birdType])]);

  // The page showing now: a child page may move on before the share link is cleared.
  const pathRef = useRef(location.pathname);
  useEffect(() => {
    pathRef.current = location.pathname;
  }, [location.pathname]);

  // Tell the user where the starting setup came from, then drop the share param
  // so a refresh restores their own (possibly edited) draft instead.
  useEffect(() => {
    if (initial.source === 'shared') {
      toast.success(t('app.sharedLoaded'));
      // Clear the share param on the page showing by then (any /farm page), after a child page's own move.
      // The ordering is safe: child effects run before this one, so a child's mount-time navigate is already
      // queued; React commits it before the timer fires, and the pathRef effect copies the new path on that commit.
      const timer = window.setTimeout(() => navigate({ pathname: pathRef.current }, { replace: true }), 0);
      return () => window.clearTimeout(timer);
    } else if (initial.source === 'estimate') {
      toast.success(t('ws.fromEstimate'));
    } else if (initial.source === 'draft' && !(location.state as { opened?: boolean } | null)?.opened) {
      // A farm opened from the dashboard already said so; restoring it needs no second message.
      toast(t('app.draftRestored'));
    }
    // Runs once for the initial load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The farm is written 300 ms after the last change; a change still waiting is written when the farm closes or the
  // page is hidden (a reload does not unmount React). The demo writes nothing.
  const pendingSave = useRef<(() => void) | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const firstSnapshot = useRef<string | null>(null);
  const editedRef = useRef(false);
  useEffect(() => {
    if (demo) return;
    const snapshot = JSON.stringify([config, assumptions, loanTerms]);
    if (firstSnapshot.current === null) firstSnapshot.current = snapshot;
    if (snapshot !== firstSnapshot.current) editedRef.current = true;
    const write = guest
      ? () => {
          const current = loadGuestFarm();
          if (!current) return;
          saveGuestFarm({ ...current, config, assumptions: numbersOnly(assumptions), loanTerms, edited: current.edited || editedRef.current });
        }
      : () => (isBlankConfig(config) ? clearDraft() : saveDraft(config));
    pendingSave.current = write;
    const timer = window.setTimeout(() => {
      write();
      pendingSave.current = null;
    }, 300);
    saveTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [config, assumptions, loanTerms, demo, guest]);
  const flushSave = useCallback(() => {
    // The waiting write happens now, so its timer has nothing left to do.
    window.clearTimeout(saveTimer.current);
    pendingSave.current?.();
    pendingSave.current = null;
  }, []);
  useEffect(() => {
    const flush = flushSave;
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flushSave]);

  const dismissWelcome = useCallback(() => {
    setWelcome(null);
    if (!guest) return;
    const current = loadGuestFarm();
    if (current) saveGuestFarm({ ...current, welcome: null }, { keepStamp: true });
  }, [guest]);

  // The 3D scene's geometry scales with the dimensions, so never hand it values
  // beyond the supported limits even while the user is mid-way through typing.
  // A farm the guide offers stands in for the farmer's own until they answer; nothing else changes meanwhile.
  const [preview, setPreview] = useState<FarmConfig | null>(null);
  const modelConfig = useMemo<FarmConfig>(() => {
    const shown = preview ?? config;
    return {
      ...shown,
      length: clampDimension('length', shown.length),
      width: clampDimension('width', shown.width),
      eavesHeight: clampDimension('eavesHeight', shown.eavesHeight),
      ridgeHeight: clampDimension('ridgeHeight', shown.ridgeHeight),
    };
  }, [config, preview]);
  const hasValidHeightRelation = config.ridgeHeight > config.eavesHeight;
  const isModelRenderable = config.length > 0 && config.width > 0;
  const isUnsized = isUnsizedConfig(config);
  const isVisualizerReady =
    !isUnsized &&
    config.length > 0 &&
    config.width > 0 &&
    config.eavesHeight > 0 &&
    hasValidHeightRelation &&
    config.state.trim() !== '' &&
    config.district.trim() !== '';

  const autosave = useFarmAutosave({
    on: base === '/farm',
    token,
    owner,
    ready: isVisualizerReady,
    name: t('farms.autoName', { bird: t(optionKey('bird', config.birdType)), place: config.district }),
    config,
    assumptions,
    loanTerms,
    record: initial.record ?? null,
    saveNow: initial.source === 'plan' || initial.source === 'estimate',
  });

  const missingItems = [
    !isUnsized && config.length > 0 ? null : t('left.length'),
    !isUnsized && config.width > 0 ? null : t('left.width'),
    !isUnsized && config.eavesHeight > 0 ? null : t('left.eaves'),
    !isUnsized && hasValidHeightRelation ? null : t('left.ridge'),
    config.state.trim() !== '' ? null : t('left.state'),
    config.district.trim() !== '' ? null : t('left.district'),
  ].filter(Boolean) as string[];
  const modelMissingItems = [
    config.length > 0 ? null : t('left.length'),
    config.width > 0 ? null : t('left.width'),
  ].filter(Boolean) as string[];

  const setupProgress = Math.round(((6 - missingItems.length) / 6) * 100);
  // While an automatic refresh is pending, keep showing the previous result
  // (dimmed) instead of flashing empty states on every keystroke.
  const isRefreshing = isVisualizerReady && !hasFreshResult;
  const displayedResult = activeResult ?? (isRefreshing && !calculationError ? result : null);

  const retry = useCallback(() => {
    void calculate(config, assumptions, figuresOf);
  }, [config, assumptions, figuresOf, calculate]);

  // Back online with saved figures on screen, or with a change not yet worked out: work them out again.
  const stale = offlineFiguresFrom !== null || activeCalculationError === CALC_ERROR.offline;
  const triesLeft = useRef<number[]>([]);
  useEffect(() => {
    if (!stale) return;
    const onOnline = () => {
      triesLeft.current = [...RETRY_AFTER_MS];
      retry();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [stale, retry]);
  // The connection is often not quite back when the browser says so: a try that failed is made again, twice at most.
  const failedAgain = !isLoading && (offlineFiguresFrom !== null || (activeCalculationError !== null && isCalculationErrorKey(activeCalculationError)));
  const worked = activeResult !== null && offlineFiguresFrom === null;
  useEffect(() => {
    if (worked) triesLeft.current = [];
    if (!failedAgain || triesLeft.current.length === 0) return;
    const timer = window.setTimeout(() => {
      triesLeft.current.shift();
      retry();
    }, triesLeft.current[0]);
    return () => window.clearTimeout(timer);
  }, [failedAgain, failures, worked, retry]);

  // Keep insights in step with the configuration once it is complete and valid.
  useEffect(() => {
    if (!isVisualizerReady || hasFreshResult) return;
    const timer = window.setTimeout(() => void calculate(config, assumptions, figuresOf), AUTO_CALCULATE_DELAY_MS);
    return () => window.clearTimeout(timer);
    // currentConfigKey captures every change of the setup and the assumptions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentConfigKey, isVisualizerReady, hasFreshResult, calculate]);

  // The figures shown and the farm they are of, read when a link is made: a tap may come after the farm has changed.
  const figures = useRef({ result: activeResult, of: currentConfigKey });
  figures.current = { result: activeResult, of: currentConfigKey };
  const share = useCallback(async () => {
    /** The link and its message, from the farm as it is at this moment. Nothing is awaited here. */
    const made = () => {
      const { config: now, assumptions: prices } = current();
      const url = buildShareUrl(now);
      const result = calculationKey(now, prices) === figures.current.of ? figures.current.result : null;
      // The key figures travel with the link, so the message makes sense in a WhatsApp chat on its own.
      return { url, message: buildShareMessage({ t, config: now, result, url }) };
    };
    const copy = async () => {
      const { url, message } = made();
      const sendOnWhatsApp = { label: t('share.whatsapp'), onClick: () => window.open(whatsappUrl(message), '_blank', 'noopener') };
      try {
        await navigator.clipboard.writeText(url);
        toast.success(t('app.linkCopied'), { description: t('app.shareHint'), action: sendOnWhatsApp });
      } catch {
        toast.error(t('app.linkCopyFailed'), { description: url, action: sendOnWhatsApp });
      }
    };
    // On a phone, hand it to the phone's own share sheet (WhatsApp, SMS, email); elsewhere copy the link.
    if (!isMobile || typeof navigator.share !== 'function') return copy();
    // The browser opens the sheet only from a tap: nothing may be awaited before this call.
    const openSheet = async () => {
      const { url, message } = made();
      try {
        await navigator.share({ title: t('app.shareTitle'), text: message.slice(0, message.lastIndexOf(url)).trim(), url });
      } catch (error) {
        if ((error as Error)?.name !== 'AbortError') await copy();
      }
    };
    // The phone's sheet does not say what the link holds, so a farm with anything of its own is told first.
    if (!holdsOwnFigures(current())) return openSheet();
    toast(t('app.shareHint'), {
      id: 'share-hint',
      duration: 30_000,
      action: { label: t('app.share'), onClick: () => void openSheet() },
      actionButtonStyle: { minHeight: 44, minWidth: 44 },
    });
  }, [t, isMobile, current]);

  const patchConfig = useCallback(
    (patch: Partial<FarmConfig>) => {
      const now = current();
      commit(withConfig(now, normalizeFarmConfig({ ...now.config, ...patch })));
    },
    [current, commit]
  );
  const act = useCallback(
    (actions: FarmAction[]) => {
      const result = applyActions(current(), actions);
      if (result.ok) commit(result.farm);
      return result;
    },
    [current, commit]
  );
  const editModel = useCallback((patch: Partial<FarmConfig>) => void act(patchActions(patch)), [act]);
  const setAssumptions = useCallback((next: PoultryAssumptions) => void commit({ ...current(), assumptions: next }), [current, commit]);
  const setLoanTerms = useCallback((next: LoanTerms) => void commit({ ...current(), loanTerms: next }), [current, commit]);

  const replaceConfig = useCallback(
    (next: Partial<FarmConfig>) => {
      commit(withConfig(current(), normalizeFarmConfig(next)));
      setRestoredConfigVersion((version) => version + 1);
    },
    [current, commit]
  );

  // A whole design from the assistant, with the prices it came with.
  const takeDesign = useCallback(
    (next: { config: FarmConfig; assumptions: PoultryAssumptions; loanTerms?: LoanTerms }) => {
      const now = current();
      const birdChanged = now.config.birdType !== next.config.birdType;
      commit({
        config: normalizeFarmConfig(next.config),
        assumptions: next.assumptions,
        loanTerms: next.loanTerms ?? (birdChanged && !isMixed(next.config) ? poultryLoanTerms(next.config.birdType) : now.loanTerms),
      });
      setRestoredConfigVersion((version) => version + 1);
    },
    [current, commit]
  );

  const [farmKey] = useState(newChat);
  const ai = useAiAssistant({ token, config, assumptions, locale: language, farmKey });

  // Every figure comes from the server's calculation for this setup and these assumptions.
  const financials = displayedResult ? farmFinancials(displayedResult) : null;
  const [openedYear, setOpenedYear] = useState<number | null>(null);
  const freshYear = activeResult ? farmTotals(activeResult).returns.annualProfit : null;
  if (openedYear === null && freshYear !== null) setOpenedYear(freshYear);

  return {
    initialSource: initial.source,
    config,
    patchConfig,
    replaceConfig,
    takeDesign,
    act,
    editModel,
    history,
    restoredConfigVersion,
    modelConfig,
    previewing: preview !== null,
    setPreview,
    isModelRenderable,
    isVisualizerReady,
    missingItems,
    isBlankSetup: isBlankConfig(config),
    isUnsized,
    modelMissingItems,
    setupProgress,
    setupTouched,
    setSetupTouched,
    assumptions,
    setAssumptions,
    loanTerms,
    setLoanTerms,
    sitingTicks,
    setSitingTicks,
    includeAiSummary,
    setIncludeAiSummary,
    activeResult,
    displayedResult,
    financials,
    openedYear,
    busy: isLoading || isRefreshing,
    // What the page showed: only an error that belongs to the current setup.
    calculationError: activeCalculationError,
    offlineFiguresFrom,
    lastResult: lastGood?.of === figuresOf ? lastGood.result : null,
    waitingForNet: offline,
    retry,
    ai,
    share,
    savedOpen,
    setSavedOpen,
    welcome,
    dismissWelcome,
    autosave,
    flushSave,
  };
}
