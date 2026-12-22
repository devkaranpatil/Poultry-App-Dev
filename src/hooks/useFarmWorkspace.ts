import { useState, useCallback, useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DEFAULT_CONFIG, FarmConfig, CalculationResult, normalizeFarmConfig, clampDimension, optionKey } from '@/types/farm';
import { calculationKey, useFarmCalculations } from '@/hooks/useFarmCalculations';
import { toast } from '@/components/ui/sonner';
import type { FarmBase } from '@/context/FarmWorkspaceContext';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { newChat, useAiAssistant, type AiAssistant } from '@/hooks/useAiAssistant';
import { useIsMobile } from '@/hooks/use-mobile';
import { useFarmAutosave, type FarmAutosave } from '@/hooks/useFarmAutosave';
import { closeOpenFarm, sendLeftover } from '@/lib/farmSync';
import { loadOpenFarm, type OpenFarm } from '@/lib/openFarm';
import { clearGuestFarm, loadGuestFarm, numbersOnly, saveGuestFarm, type GuestWelcome } from '@/lib/guestFarm';
import { SHARE_PARAM, buildShareUrl, clearDraft, decodeShareParam, loadDraft, saveDraft } from '@/lib/configPersistence';
import { DEMO_FARM } from '@/lib/demoFarm';
import { buildShareMessage, whatsappUrl } from '@/lib/shareText';
import { clearEstimateHandoff, peekEstimateHandoff } from '@/lib/estimateHandoff';
import { defaultPoultryAssumptions, type PoultryAssumptions, type PoultryReturns } from '@/lib/poultryFinance';
import { poultryLoanTerms, type LoanTerms } from '@/lib/loan';
import { clampAssumptions } from '@/lib/inputLimits';

export const EMPTY_CONFIG: FarmConfig = normalizeFarmConfig({
  ...DEFAULT_CONFIG,
  length: 0,
  width: 0,
  eavesHeight: 0,
  ridgeHeight: 0,
  state: '',
  district: '',
});

/** A new shed nobody has touched yet: it is not a draft worth keeping or offering back (audit F13). */
export const isBlankConfig = (config: FarmConfig) => JSON.stringify(config) === JSON.stringify(EMPTY_CONFIG);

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

export interface FarmWorkspace {
  initialSource: InitialSource;
  config: FarmConfig;
  patchConfig: (patch: Partial<FarmConfig>) => void;
  /** Replace the whole farm (a loaded or recommended setup) and tell the form to re-read it. */
  replaceConfig: (next: Partial<FarmConfig>) => void;
  /** Take a whole design with its prices; the bird's usual loan terms follow a new bird unless terms are given. */
  takeDesign: (next: { config: FarmConfig; assumptions: PoultryAssumptions; loanTerms?: LoanTerms }) => void;
  restoredConfigVersion: number;
  modelConfig: FarmConfig;
  /** The model shows a farm the guide offers, not the farmer's own. */
  previewing: boolean;
  setPreview: (config: FarmConfig | null) => void;
  isModelRenderable: boolean;
  isVisualizerReady: boolean;
  setIsConfigValid: (valid: boolean) => void;
  missingItems: string[];
  /** The new shed has not been touched yet (no size, no place): the page invites a start instead of listing faults. */
  isBlankSetup: boolean;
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
  /** isLoading || isRefreshing */
  busy: boolean;
  calculationError: string | null;
  retry: () => void;
  /** When the figures shown were saved, if they come from this browser because there is no connection; else null. */
  offlineFiguresFrom: number | null;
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
  const [config, setConfig] = useState<FarmConfig>(initial.config);
  // Bumped whenever a complete setup arrives from outside the form.
  const [restoredConfigVersion, setRestoredConfigVersion] = useState(initial.source === 'empty' ? 0 : 1);
  // One switch for the AI summary in the report, shown on the summary step and in the export options.
  const [includeAiSummary, setIncludeAiSummary] = useState(true);
  const [loanTerms, setLoanTerms] = useState<LoanTerms>(() => {
    if (initial.loanTerms) return initial.loanTerms;
    const terms = poultryLoanTerms(initial.config.birdType);
    // A farmer who chose no loan on the setup questions starts without one (the own money they were shown).
    return initial.loanSharePct === undefined ? terms : { ...terms, loanSharePct: initial.loanSharePct };
  });
  const [welcome, setWelcome] = useState<GuestWelcome | null>(() => (guest ? loadGuestFarm()?.welcome ?? null : initial.welcome ?? null));
  // The setup form's filled-in fields live here so they survive leaving the Design step.
  const [setupTouched, setSetupTouched] = useState<Record<string, boolean>>({});
  const [isConfigValid, setIsConfigValid] = useState(true);
  const [savedOpen, setSavedOpen] = useState(false);
  // The siting rules the farmer has confirmed on the Site step; the report warns about the rest.
  const [sitingTicks, setSitingTicks] = useState<Record<string, boolean>>({});
  // Figures carried in from a saved farm or a hand-off are kept within the ranges the screens allow.
  const [assumptions, setAssumptions] = useState<PoultryAssumptions>(() =>
    clampAssumptions({
      ...defaultPoultryAssumptions(initial.config.birdType, initial.config.farmingModel, initial.config.state),
      ...(initial.overrides ?? {}),
    })
  );

  const { calculate, isLoading, result, error: calculationError, lastCalculatedKey, savedAt } = useFarmCalculations();
  // A result belongs to a setup and the assumptions it was worked out with: editing a price recalculates too.
  const currentConfigKey = calculationKey(config, assumptions);
  const hasFreshResult = lastCalculatedKey === currentConfigKey;
  const activeResult = hasFreshResult ? result : null;
  const activeCalculationError = hasFreshResult ? calculationError : null;
  // Figures from this browser's store because there was no connection (item 18): when they were saved.
  const offlineFiguresFrom = hasFreshResult ? savedAt : null;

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

  // Each bird and farming model has its own production figures, prices and loan terms; the counted subsidy carries over.
  const lastFamilyRef = useRef(`${config.birdType}|${config.farmingModel}`);
  useEffect(() => {
    const family = `${config.birdType}|${config.farmingModel}`;
    if (lastFamilyRef.current === family) return;
    const birdChanged = lastFamilyRef.current.split('|')[0] !== config.birdType;
    lastFamilyRef.current = family;
    setAssumptions((prev) => ({ ...defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), subsidyInr: prev.subsidyInr }));
    if (birdChanged) setLoanTerms(poultryLoanTerms(config.birdType));
  }, [config.birdType, config.farmingModel, config.state]);

  // Another state has its own sale and egg price: follow it, unless the user had set their own.
  const lastStateRef = useRef(config.state);
  useEffect(() => {
    if (lastStateRef.current === config.state) return;
    const before = defaultPoultryAssumptions(config.birdType, config.farmingModel, lastStateRef.current) as unknown as Record<string, unknown>;
    const after = defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state) as unknown as Record<string, unknown>;
    lastStateRef.current = config.state;
    setAssumptions((prev) => {
      const next = { ...prev } as unknown as Record<string, unknown>;
      for (const field of ['saleInrPerKg', 'eggInr']) {
        if (typeof before[field] === 'number' && next[field] === before[field]) next[field] = after[field];
      }
      return next as unknown as PoultryAssumptions;
    });
  }, [config.state, config.birdType, config.farmingModel]);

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
  const isVisualizerReady =
    config.length > 0 &&
    config.width > 0 &&
    config.eavesHeight > 0 &&
    hasValidHeightRelation &&
    config.state.trim() !== '' &&
    config.district.trim() !== '' &&
    isConfigValid;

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

  const missingFields = [
    config.length > 0 ? null : t('left.length'),
    config.width > 0 ? null : t('left.width'),
    config.eavesHeight > 0 ? null : t('left.eaves'),
    hasValidHeightRelation ? null : t('left.ridge'),
    config.state.trim() !== '' ? null : t('left.state'),
    config.district.trim() !== '' ? null : t('left.district'),
  ].filter(Boolean) as string[];
  // A size outside its limits also blocks the farm, so say so instead of showing an empty list.
  const missingItems = isConfigValid ? missingFields : [...missingFields, t('farm.sizeOutOfRange')];
  const modelMissingItems = [
    config.length > 0 ? null : t('left.length'),
    config.width > 0 ? null : t('left.width'),
  ].filter(Boolean) as string[];

  const setupProgress = Math.round(((6 - missingFields.length) / 6) * 100);
  // While an automatic refresh is pending, keep showing the previous result
  // (dimmed) instead of flashing empty states on every keystroke.
  const isRefreshing = isVisualizerReady && !hasFreshResult;
  const displayedResult = activeResult ?? (isRefreshing && !calculationError ? result : null);

  const retry = useCallback(() => {
    void calculate(config, assumptions);
  }, [config, assumptions, calculate]);

  // Back online with saved figures on screen: work them out again.
  useEffect(() => {
    if (offlineFiguresFrom === null) return;
    const onOnline = () => retry();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [offlineFiguresFrom, retry]);

  // Keep insights in step with the configuration once it is complete and valid.
  useEffect(() => {
    if (!isVisualizerReady || hasFreshResult) return;
    const timer = window.setTimeout(() => void calculate(config, assumptions), AUTO_CALCULATE_DELAY_MS);
    return () => window.clearTimeout(timer);
    // currentConfigKey captures every change of the setup and the assumptions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentConfigKey, isVisualizerReady, hasFreshResult, calculate]);

  const share = useCallback(async () => {
    const url = buildShareUrl(config);
    // The key figures travel with the link, so the message makes sense in a WhatsApp chat on its own.
    const message = buildShareMessage({ t, config, result: activeResult, url });
    const sendOnWhatsApp = { label: t('share.whatsapp'), onClick: () => window.open(whatsappUrl(message), '_blank', 'noopener') };
    // On a phone, hand it to the phone's own share sheet (WhatsApp, SMS, email); elsewhere copy the link.
    if (isMobile && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: t('app.shareTitle'), text: message.slice(0, message.lastIndexOf(url)).trim(), url });
        return;
      } catch (error) {
        if ((error as Error)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t('app.linkCopied'), { action: sendOnWhatsApp });
    } catch {
      toast.error(t('app.linkCopyFailed'), { description: url, action: sendOnWhatsApp });
    }
  }, [config, t, isMobile, activeResult]);

  const patchConfig = useCallback(
    (patch: Partial<FarmConfig>) => setConfig((prev) => normalizeFarmConfig({ ...prev, ...patch })),
    []
  );

  const replaceConfig = useCallback((next: Partial<FarmConfig>) => {
    setConfig(normalizeFarmConfig(next));
    setRestoredConfigVersion((version) => version + 1);
  }, []);

  // A whole design from the assistant, prices included. Marking its bird, farming model and state as seen keeps the
  // effects above from putting their usual prices over the ones it came with.
  const takeDesign = useCallback(
    (next: { config: FarmConfig; assumptions: PoultryAssumptions; loanTerms?: LoanTerms }) => {
      const birdChanged = lastFamilyRef.current.split('|')[0] !== next.config.birdType;
      lastFamilyRef.current = `${next.config.birdType}|${next.config.farmingModel}`;
      lastStateRef.current = next.config.state;
      replaceConfig(next.config);
      setAssumptions(next.assumptions);
      if (next.loanTerms) setLoanTerms(next.loanTerms);
      else if (birdChanged) setLoanTerms(poultryLoanTerms(next.config.birdType));
    },
    [replaceConfig]
  );

  const [farmKey] = useState(newChat);
  const ai = useAiAssistant({ token, config, assumptions, locale: language, farmKey });

  // Every figure comes from the server's calculation for this setup and these assumptions.
  const financials = displayedResult?.returns ?? null;

  return {
    initialSource: initial.source,
    config,
    patchConfig,
    replaceConfig,
    takeDesign,
    restoredConfigVersion,
    modelConfig,
    previewing: preview !== null,
    setPreview,
    isModelRenderable,
    isVisualizerReady,
    setIsConfigValid,
    missingItems,
    isBlankSetup: isBlankConfig(config),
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
    busy: isLoading || isRefreshing,
    // What the page showed: only an error that belongs to the current setup.
    calculationError: activeCalculationError,
    offlineFiguresFrom,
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
