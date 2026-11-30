import { useState, useCallback, useEffect, useRef, lazy, Suspense } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Box, CheckCircle2, FolderOpen, Share2, SlidersHorizontal } from 'lucide-react';
import { DesignSidebar, type DesignTab } from '@/components/farm/DesignSidebar';
import type { EditablePart } from '@/lib/sceneEdit';
import { SavedSetupsDialog } from '@/components/farm/SavedSetupsDialog';
import { JourneyRail, JourneySwitcher } from '@/components/workspace/JourneyNav';
import { WorkspaceMenu } from '@/components/workspace/WorkspaceMenu';
import { MoneyAskBox } from '@/components/workspace/MoneyAskBox';
import { StepViews } from '@/components/workspace/StepViews';
import { WelcomeGuide } from '@/components/workspace/WelcomeGuide';
import { AdvisorPanel } from '@/components/advisor/AdvisorPanel';
import { hasSeenGuide } from '@/lib/guideStorage';
import { MONEY_STEPS, isStepId, phaseOf, stepIndex, type StepId } from '@/components/workspace/steps';
import { ProjectFigures } from '@/components/workspace/ProjectFigures';
import { DEFAULT_CONFIG, SetupSectionProgress } from '@/types/farm';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useFarmWorkspace } from '@/hooks/useFarmWorkspace';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { TopRightMenu } from '@/components/TopRightMenu';
import { Logo } from '@/components/brand/Logo';
import { useIsMobile } from '@/hooks/use-mobile';
import { WIDE_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

const MiddlePanel = lazy(async () => {
  const module = await import('@/components/farm/MiddlePanel');
  return { default: module.MiddlePanel };
});

/** The step lives in the address (?step=cost), so the phone's back button and a refresh keep the user where they were. */
const STEP_PARAM = 'step';
const RAIL_COLLAPSED_KEY = 'farm.railCollapsed';

function readRailCollapsed() {
  try {
    const stored = window.localStorage.getItem(RAIL_COLLAPSED_KEY);
    if (stored !== null) return stored === '1';
  } catch {
    // Storage can be unavailable (private mode); fall back to the width.
  }
  // Below 1280 px the 3D model and the tables need the width more than the step names do.
  return window.innerWidth < 1280;
}
type MobileDesignView = 'setup' | 'model';

/**
 * The workspace. With `demo`, it opens the sample farm without sign-in ("Try demo"): changes work but are not kept,
 * and the visitor's own saved draft is left alone.
 */
const Index = ({ demo = false }: { demo?: boolean }) => {
  const { t } = useI18n();
  const isMobile = useIsMobile();
  const isWide = useMediaQuery(WIDE_QUERY);
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { token } = useAuth();
  const farm = useFarmWorkspace({ demo });
  const { replaceConfig } = farm;

  const stepParam = searchParams.get(STEP_PARAM);
  const step: StepId = isStepId(stepParam) ? stepParam : 'design';
  const [visited, setVisited] = useState<ReadonlySet<StepId>>(() => new Set<StepId>(['design', step]));
  const [railCollapsed, setRailCollapsed] = useState(readRailCollapsed);
  // The 3D model needs the width: on Design the rail starts folded to its numbers, whatever the saved choice.
  const [railOpenOnDesign, setRailOpenOnDesign] = useState(false);
  const changeRailCollapsed = useCallback((next: boolean) => {
    if (step === 'design') {
      setRailOpenOnDesign(!next);
      return;
    }
    setRailCollapsed(next);
    try {
      window.localStorage.setItem(RAIL_COLLAPSED_KEY, next ? '1' : '0');
    } catch {
      // Not remembered; the choice still holds for this visit.
    }
  }, [step]);
  // Which way the step page slides in, and whether to move focus to it (only after the user changed step).
  const stepDirection = useRef<'forward' | 'back'>('forward');
  const focusStepOnChange = useRef(false);
  const mainRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  // The part selected on the model and the sidebar tab follow each other, as in Blender.
  const [selectedPart, setSelectedPart] = useState<EditablePart | null>(null);
  const [designTab, setDesignTab] = useState<DesignTab>('size');
  const selectOnModel = useCallback((part: EditablePart | null) => {
    setSelectedPart(part);
    if (part) setDesignTab(part);
  }, []);
  const openDesignTab = useCallback((tab: DesignTab) => {
    setDesignTab(tab);
    setSelectedPart(tab === 'location' ? null : tab);
  }, []);
  const [mobileDesignView, setMobileDesignView] = useState<MobileDesignView>('setup');
  const [guideOpen, setGuideOpen] = useState(() => farm.initialSource === 'empty' && !hasSeenGuide());
  const [, setSectionProgress] = useState<SetupSectionProgress>({ size: false, shed: false, birds: false, location: false });
  const middlePanel = (
    <ErrorBoundary
      fallback={(reset) => (
        <div className="panel-middle flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
          <p>{t('app.viewerError')}</p>
          <Button size="sm" variant="outline" onClick={reset}>
            {t('common.retry')}
          </Button>
        </div>
      )}
    >
      <Suspense
        fallback={
          <div className="panel-middle flex h-full w-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <div className="pulse-dot" />
              <div className="pulse-dot" style={{ animationDelay: '0.15s' }} />
              <div className="pulse-dot" style={{ animationDelay: '0.3s' }} />
            </div>
            <div>{t('app.viewerLoading')}</div>
          </div>
        }
      >
        <MiddlePanel
          config={farm.modelConfig}
          isReady={farm.isModelRenderable}
          missingItems={farm.modelMissingItems}
          onConfigChange={farm.patchConfig}
          selectedPart={selectedPart}
          onSelectedPartChange={selectOnModel}
        />
      </Suspense>
    </ErrorBoundary>
  );

  const goToStep = useCallback(
    (next: StepId) => {
      if (next === step) return;
      stepDirection.current = stepIndex(next) < stepIndex(step) ? 'back' : 'forward';
      focusStepOnChange.current = true;
      setSearchParams(
        (params) => {
          const nextParams = new URLSearchParams(params);
          if (next === 'design') nextParams.delete(STEP_PARAM);
          else nextParams.set(STEP_PARAM, next);
          return nextParams;
        },
        { preventScrollReset: true }
      );
    },
    [step, setSearchParams]
  );

  // Ticked in the journey once opened, whichever way the user arrived (a step, Back/Next, the phone's back button).
  useEffect(() => {
    setVisited((previous) => (previous.has(step) ? previous : new Set([...previous, step])));
    if (!focusStepOnChange.current) return;
    focusStepOnChange.current = false;
    // The button that was pressed is gone with the old step: put focus on the new step's heading.
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById('step-heading') ?? mainRef.current;
      target?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [step]);

  // The advisor: docked beside the step on a laptop, a sheet on a tablet, a page of its own on a phone. On a phone
  // it is an entry in the history, so the back button closes it and returns to the step.
  const [advisorOpenWide, setAdvisorOpenWide] = useState(false);
  const advisorInHistory = Boolean((location.state as { advisor?: boolean } | null)?.advisor);
  const advisorOpen = step !== 'design' && (isMobile ? advisorInHistory : advisorOpenWide);
  const setAdvisorOpen = useCallback(
    (next: boolean) => {
      if (!isMobile) {
        setAdvisorOpenWide(next);
        return;
      }
      if (next && !advisorInHistory) navigate({ pathname: location.pathname, search: location.search }, { state: { advisor: true } });
      else if (!next && advisorInHistory) navigate(-1);
    },
    [isMobile, advisorInHistory, navigate, location.pathname, location.search]
  );
  // Designing the shed needs no advisor: it closes on the way back to Design.
  useEffect(() => {
    if (step === 'design') setAdvisorOpenWide(false);
  }, [step]);
  // A reply that finishes while the advisor is closed is marked on the menu that opens it.
  const [advisorUnread, setAdvisorUnread] = useState(false);
  const wasStreaming = useRef(false);
  useEffect(() => {
    const streaming = Boolean(farm.ai.chatStreaming);
    if (wasStreaming.current && !streaming && !advisorOpen) setAdvisorUnread(true);
    wasStreaming.current = streaming;
  }, [farm.ai.chatStreaming, advisorOpen]);
  useEffect(() => {
    if (advisorOpen) setAdvisorUnread(false);
  }, [advisorOpen]);

  const startRecommended = useCallback(() => {
    replaceConfig({ ...DEFAULT_CONFIG, state: '', district: '' });
    goToStep('design');
    setMobileDesignView('setup');
    // Everything but the location is set, so that is what is left to do.
    setDesignTab('location');
  }, [replaceConfig, goToStep]);

  const designCompleteCard = farm.isVisualizerReady ? (
    <div className="rounded-card border border-primary/25 bg-accent/70 p-4" data-testid="design-complete">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <CheckCircle2 className="h-4 w-4 text-primary" />
        {t('ws.designDone')}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{t('ws.designDoneDesc')}</p>
      <Button size="sm" className="mt-2 w-full" onClick={() => goToStep('site')}>
        {t('ws.next', { step: t('ws.steps.site') })}
        <ArrowRight className="ml-1.5 h-4 w-4" />
      </Button>
    </div>
  ) : null;

  const designSidebar = (
    <DesignSidebar
      config={farm.config}
      onConfigChange={farm.patchConfig}
      onValidationChange={farm.setIsConfigValid}
      onProgressChange={setSectionProgress}
      restoredConfigVersion={farm.restoredConfigVersion}
      footer={designCompleteCard}
      touched={farm.setupTouched}
      onTouchedChange={farm.setSetupTouched}
      tab={designTab}
      onTabChange={openDesignTab}
    />
  );

  const designStep = isMobile ? (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b border-border bg-card p-2">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label={t('ws.steps.design')}>
          {(['setup', 'model'] as const).map((view) => (
            <button
              key={view}
              type="button"
              role="radio"
              aria-checked={mobileDesignView === view}
              onClick={() => setMobileDesignView(view)}
              className={cn(
                'inline-flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors',
                mobileDesignView === view ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
              )}
            >
              {view === 'setup' ? <SlidersHorizontal className="h-4 w-4" /> : <Box className="h-4 w-4" />}
              {view === 'setup' ? t('ws.setupView') : t('ws.modelView')}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1">{mobileDesignView === 'setup' ? designSidebar : middlePanel}</div>
    </div>
  ) : (
    <div className="flex h-full overflow-hidden">
      <section className="relative min-w-0 flex-1" aria-label={t('app.tab3d')}>
        {middlePanel}
      </section>
      {/* Docked like Blender's properties editor: always there, never floating over the model. */}
      <div className="w-[320px] shrink-0 border-l border-border xl:w-[340px]">{designSidebar}</div>
    </div>
  );

  const busy = farm.isVisualizerReady ? farm.busy : null;
  const journey = { current: step, onSelect: goToStep, designComplete: farm.isVisualizerReady, visited, busy };
  const advisorReady = Boolean(farm.activeResult && farm.isVisualizerReady);
  const displayedResult = farm.displayedResult;
  const showFigures = MONEY_STEPS.has(step) && displayedResult && farm.isVisualizerReady;
  // The ask box on the money steps: a typed or suggested question opens the advisor and is asked at once.
  const askAdvisor = (question?: string) => {
    if (question && advisorReady && farm.ai.status?.enabled !== false && !farm.ai.chatStreaming) void farm.ai.sendChat(question);
    setAdvisorOpen(true);
  };
  const advisorProps = {
    open: advisorOpen,
    onOpenChange: setAdvisorOpen,
    ai: token ? farm.ai : undefined,
    ready: advisorReady,
    step,
    onOpenSummary: () => goToStep('summary'),
    returnFocusTo: menuRef,
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <a
        href="#workspace-main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        {t('ws.skipToStep')}
      </a>
      <header className="z-30 shrink-0 border-b border-border bg-card">
        <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" className="shrink-0" aria-label={t('app.goHome')}>
              <Logo compact />
            </Link>
            <span className="hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {farm.config.district ? `${farm.config.district}, ${farm.config.state}` : t('app.untitledProject')}
              </p>
              <p className="hidden text-[12px] text-muted-foreground sm:block">
                {t('app.setup')} {farm.setupProgress}% · {farm.isVisualizerReady ? t('app.complete') : t('app.inProgress')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {!isMobile ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-10"
                  onClick={() => void farm.share()}
                  disabled={!farm.isModelRenderable}
                  title={t('app.shareHint')}
                  aria-label={t('app.share')}
                >
                  <Share2 className="h-4 w-4 lg:mr-1.5" />
                  <span className="hidden lg:inline">{t('app.share')}</span>
                </Button>
                {token ? (
                  <Button variant="ghost" size="sm" className="h-10" onClick={() => farm.setSavedOpen(true)} aria-label={t('app.savedButton')}>
                    <FolderOpen className="h-4 w-4 lg:mr-1.5" />
                    <span className="hidden lg:inline">{t('app.savedButton')}</span>
                  </Button>
                ) : null}
              </>
            ) : null}
            <WorkspaceMenu
              ref={menuRef}
              onAskAdvisor={step === 'design' ? undefined : () => setAdvisorOpen(true)}
              advisorUnread={advisorUnread}
              onShare={isMobile ? () => void farm.share() : undefined}
              shareDisabled={!farm.isModelRenderable}
              onOpenSaved={isMobile && token ? () => farm.setSavedOpen(true) : undefined}
              onOpenGuide={() => setGuideOpen(true)}
            />
            <TopRightMenu />
          </div>
        </div>
        {demo ? (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-border bg-accent/60 px-3 py-2 text-center text-[13px] text-accent-foreground">
            <span>{t('demo.banner')}</span>
            <Link to="/signup" className="font-semibold text-primary underline-offset-2 hover:underline">
              {t('demo.signup')}
            </Link>
          </div>
        ) : null}
      </header>

      {isWide ? null : <JourneySwitcher {...journey} />}

      <div className="flex min-h-0 flex-1">
        {isWide ? <JourneyRail {...journey} collapsed={step === 'design' ? !railOpenOnDesign : railCollapsed} onCollapsedChange={changeRailCollapsed} /> : null}

        <div className="relative flex min-w-0 flex-1 flex-col">
          {showFigures ? <ProjectFigures result={displayedResult} refreshing={farm.busy} /> : null}
          <main
            ref={mainRef}
            id="workspace-main"
            tabIndex={-1}
            aria-label={t(`ws.steps.${step}`)}
            className="min-h-0 flex-1 overflow-hidden bg-background outline-none"
          >
            <div key={step} className="t-step-enter h-full" data-dir={stepDirection.current}>
              {step === 'design' ? (
                designStep
              ) : (
                <StepViews
                  step={step}
                  onNavigate={goToStep}
                  config={farm.config}
                  result={displayedResult}
                  isLoading={farm.busy}
                  calculationError={farm.calculationError}
                  onRetry={farm.retry}
                  ready={farm.isVisualizerReady}
                  missingItems={farm.missingItems}
                  assumptions={farm.assumptions}
                  onAssumptionsChange={farm.setAssumptions}
                  financials={farm.financials}
                  sitingTicks={farm.sitingTicks}
                  onSitingTicksChange={farm.setSitingTicks}
                  loanTerms={farm.loanTerms}
                  onLoanTermsChange={farm.setLoanTerms}
                  ai={token ? farm.ai : undefined}
                  includeAiSummary={farm.includeAiSummary}
                  onIncludeAiSummaryChange={farm.setIncludeAiSummary}
                  onShare={() => void farm.share()}
                  onOpenSaved={token ? () => farm.setSavedOpen(true) : undefined}
                />
              )}
            </div>
          </main>
          {token && phaseOf(step) === 'money' && !advisorOpen ? (
            <MoneyAskBox key={step} step={step} onAsk={askAdvisor} unread={advisorUnread} compact={isMobile} />
          ) : null}
        </div>

        {isWide ? <AdvisorPanel layout="dock" {...advisorProps} /> : null}
      </div>

      {isWide ? null : <AdvisorPanel layout={isMobile ? 'page' : 'sheet'} {...advisorProps} />}
      <WelcomeGuide open={guideOpen} onOpenChange={setGuideOpen} onStartRecommended={startRecommended} />

      <SavedSetupsDialog
        open={farm.savedOpen}
        onOpenChange={farm.setSavedOpen}
        token={token}
        currentConfig={farm.config}
        onLoad={(loaded) => farm.replaceConfig(loaded)}
        financeAssumptions={farm.assumptions}
      />
    </div>
  );
};

export default Index;
