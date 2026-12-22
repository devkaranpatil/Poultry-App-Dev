import { lazy, Suspense, useCallback, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DesignSidebar, type DesignTab } from '@/components/farm/DesignSidebar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { HeatStressCard, SitingChecklist } from '@/components/farm/ReferenceCards';
import { AskAiSection } from '@/components/farm/sections/AskAiSection';
import { SectionPage } from '@/components/farm/sections/SectionPage';
import { SectionRail } from '@/components/farm/sections/SectionRail';
import { isSectionId } from '@/components/farm/sections/sectionContent';
import { isStepId } from '@/components/workspace/steps';
import { Button } from '@/components/ui/button';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { SECTION_TABS, SECTION_VIEW, sectionOfPart, sectionOfTab } from '@/lib/farmSections';
import { pathForStep } from '@/lib/farmPaths';
import { calcToFacts } from '@/lib/planConfig';
import type { ModelPart } from '@/components/farm/scene/PartLabels';
import type { EditablePart } from '@/lib/sceneEdit';
import type { SectionId } from '@/types/plan';
import { FarmStatus } from './FarmStatus';
import { QuickSteps } from './QuickSteps';
import { WelcomeNote } from './WelcomeNote';

const MiddlePanel = lazy(async () => {
  const module = await import('@/components/farm/MiddlePanel');
  return { default: module.MiddlePanel };
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Old designer and site addresses (`design`, `sheds/site`): Sheds & land on the Farm tab, keeping a share link's setup. */
export function ShedsRedirect() {
  const base = useFarmBase();
  const { search } = useLocation();
  return <Navigate to={{ pathname: `${base}/sheds`, search }} replace />;
}

/** The Farm tab (spec 4.2): the sections on the left, the 3D model in the middle, the open section's controls and details on the right. */
export default function FarmWorkspace() {
  const { param } = useParams();
  const [search] = useSearchParams();
  const base = useFarmBase();
  const step = search.get('step');
  if (!param && isStepId(step)) return <Navigate to={pathForStep(step, base)} replace />;
  if (param && UUID.test(param)) return <Navigate to={base === '/farm' ? `/farm/open/${param}` : base} replace />;
  if (param === 'money') return <Navigate to={`${base}/money/cost`} replace />;
  if (param && !isSectionId(param)) return <Navigate to={base} replace />;
  return <FarmTab sectionId={(param as SectionId | undefined) ?? 'sheds'} />;
}

function FarmTab({ sectionId }: { sectionId: SectionId }) {
  const { t } = useI18n();
  const farm = useFarm();
  const base = useFarmBase();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const tabs = SECTION_TABS[sectionId];
  const [designTab, setDesignTab] = useState<DesignTab>(tabs[0] ?? 'size');
  const [selectedPart, setSelectedPart] = useState<EditablePart | null>(null);
  const activeTab: DesignTab | undefined = tabs.includes(designTab) ? designTab : tabs[0];

  const openSection = useCallback((id: SectionId) => navigate(`${base}/${id}`), [base, navigate]);
  const changeTab = useCallback(
    (tab: DesignTab) => {
      setDesignTab(tab);
      setSelectedPart(tab === 'location' ? null : tab);
      const owner = sectionOfTab(tab);
      if (owner !== sectionId) openSection(owner);
    },
    [openSection, sectionId]
  );
  const selectOnModel = useCallback(
    (part: EditablePart | null) => {
      setSelectedPart(part);
      if (!part) return;
      setDesignTab(part);
      const owner = sectionOfPart(part);
      if (owner !== sectionId) openSection(owner);
    },
    [openSection, sectionId]
  );

  const openPart = useCallback(
    (part: ModelPart) => {
      if (part === 'water') {
        setSelectedPart(null);
        openSection('water');
      } else selectOnModel(part === 'feed' ? 'feeding' : part);
    },
    [openSection, selectOnModel]
  );
  const openedPart: ModelPart | null =
    sectionId === 'water' ? 'water' : sectionId === 'chickens' ? 'birds' : sectionId === 'feed' ? 'feed' : selectedPart === 'roof' || selectedPart === 'size' ? selectedPart : null;

  const facts = farm.isVisualizerReady && farm.displayedResult ? calcToFacts(farm.config, farm.displayedResult) : null;

  const controls = activeTab ? (
    <DesignSidebar
      config={farm.config}
      onConfigChange={farm.patchConfig}
      onValidationChange={farm.setIsConfigValid}
      restoredConfigVersion={farm.restoredConfigVersion}
      touched={farm.setupTouched}
      onTouchedChange={farm.setSetupTouched}
      tab={activeTab}
      onTabChange={changeTab}
      tabs={tabs}
      embedded
      showSetupTools={sectionId === 'sheds'}
    />
  ) : null;

  const result = farm.displayedResult;
  const extra =
    sectionId === 'sheds' && result ? (
      <SitingChecklist rules={result.siting} ticked={farm.sitingTicks} onTickedChange={farm.setSitingTicks} />
    ) : sectionId === 'climate' && result?.climate.heatStress ? (
      <HeatStressCard heatStress={result.climate.heatStress} />
    ) : null;

  // One tree in every state (unfinished, loading, failed, ready), so the controls keep a number being typed when the figures arrive.
  const panel = (
    <FarmStatus>
      {(f, fallback) => (
        <SectionPage
          plan={f}
          sectionId={sectionId}
          basePath={base}
          variant="panel"
          lead={
            !farm.isVisualizerReady ? (
              <p role="status" className="surface p-4">
                {/* A brand-new shed is an invitation to start, not a list of faults (audit F13). */}
                {farm.isBlankSetup
                  ? t('farm.startPrompt', { recommended: t('setup.recommended') })
                  : t('farm.finishFirst', { items: farm.missingItems.join(', ') })}
              </p>
            ) : farm.calculationError ? (
              // A failed calculation is said at the top, where "In short" would be, not below the controls where
              // nobody scrolls to it (audit F08).
              fallback
            ) : null
          }
          controls={controls}
          fallback={farm.calculationError ? null : fallback}
          extra={extra}
          askSlot={f ? <AskAiSection plan={f} sectionId={sectionId} assumptions={farm.assumptions} /> : null}
        />
      )}
    </FarmStatus>
  );

  const model = (
    <ErrorBoundary
      fallback={(reset) => (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
          <p>{t('app.viewerError')}</p>
          <Button size="sm" variant="outline" onClick={reset}>
            {t('common.retry')}
          </Button>
        </div>
      )}
    >
      <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">{t('app.viewerLoading')}</div>}>
        <MiddlePanel
          config={farm.modelConfig}
          isReady={farm.isModelRenderable}
          missingItems={farm.modelMissingItems}
          onConfigChange={farm.patchConfig}
          selectedPart={selectedPart}
          onSelectedPartChange={selectOnModel}
          view={SECTION_VIEW[sectionId]}
          // The section panel is the only editor: a part tapped on the model opens its section there.
          partSheet={false}
          openedPart={openedPart}
          // The names stand around the outside of the shed; from inside it they would hang in the air.
          onOpenPart={SECTION_VIEW[sectionId] === 'auto' ? openPart : undefined}
        />
      </Suspense>
    </ErrorBoundary>
  );

  if (isMobile) {
    return (
      <div className="flex h-full flex-col">
        <section className="relative h-[40dvh] shrink-0" aria-label={t('app.tab3d')}>
          {model}
          <WelcomeNote />
        </section>
        <div className="shrink-0 border-b border-border bg-card">
          <QuickSteps />
          <SectionRail facts={facts} base={base} active={sectionId} layout="chips" />
        </div>
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4 pb-20">{panel}</div>
      </div>
    );
  }
  return (
    <div className="grid h-full grid-cols-[220px_minmax(0,1fr)_400px]">
      <div className="custom-scrollbar min-h-0 overflow-y-auto border-r border-border bg-card">
        <SectionRail facts={facts} base={base} active={sectionId} layout="list" />
      </div>
      <div className="flex min-h-0 min-w-0 flex-col">
        <section className="relative min-h-0 flex-1" aria-label={t('app.tab3d')}>
          {model}
          <WelcomeNote />
        </section>
        <div className="shrink-0 border-t border-border bg-card">
          <QuickSteps />
        </div>
      </div>
      <div className="custom-scrollbar min-h-0 overflow-y-auto border-l border-border p-4 pb-20">{panel}</div>
    </div>
  );
}
