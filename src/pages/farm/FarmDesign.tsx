import { lazy, Suspense, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Box, SlidersHorizontal } from 'lucide-react';
import { DesignSidebar, type DesignTab } from '@/components/farm/DesignSidebar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Button, buttonVariants } from '@/components/ui/button';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { useIsMobile } from '@/hooks/use-mobile';
import type { EditablePart } from '@/lib/sceneEdit';
import { cn } from '@/lib/utils';

const MiddlePanel = lazy(async () => {
  const module = await import('@/components/farm/MiddlePanel');
  return { default: module.MiddlePanel };
});

/** The shed designer inside the farm: /farm/design. The model and the sidebar, with a way back to the sections. */
export default function FarmDesign() {
  const { t } = useI18n();
  const farm = useFarm();
  const base = useFarmBase();
  const isMobile = useIsMobile();
  // The part selected on the model and the sidebar tab follow each other, as in Blender.
  const [selectedPart, setSelectedPart] = useState<EditablePart | null>(null);
  const [designTab, setDesignTab] = useState<DesignTab>('size');
  const [mobileView, setMobileView] = useState<'setup' | 'model'>('setup');
  const selectOnModel = useCallback((part: EditablePart | null) => {
    setSelectedPart(part);
    if (part) setDesignTab(part);
  }, []);
  const openDesignTab = useCallback((tab: DesignTab) => {
    setDesignTab(tab);
    setSelectedPart(tab === 'location' ? null : tab);
  }, []);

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

  const doneLink = farm.isVisualizerReady ? (
    <div className="p-3">
      <Link to={base} className={cn(buttonVariants({ size: 'lg' }), 'w-full')}>
        {t('farm.designDone')}
      </Link>
    </div>
  ) : null;

  const sidebar = (
    <DesignSidebar
      config={farm.config}
      onConfigChange={farm.patchConfig}
      onValidationChange={farm.setIsConfigValid}
      restoredConfigVersion={farm.restoredConfigVersion}
      footer={doneLink}
      touched={farm.setupTouched}
      onTouchedChange={farm.setSetupTouched}
      tab={designTab}
      onTabChange={openDesignTab}
    />
  );

  return (
    <div className="-mx-4 -mb-24 -mt-6 h-[calc(100dvh-3.5rem)] sm:-mx-6 lg:-mt-10">
      {isMobile ? (
        <div className="flex h-full flex-col">
          <div className="shrink-0 border-b border-border bg-card p-2">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label={t('ws.steps.design')}>
              {(['setup', 'model'] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  role="radio"
                  aria-checked={mobileView === view}
                  onClick={() => setMobileView(view)}
                  className={cn(
                    'inline-flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors',
                    mobileView === view ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
                  )}
                >
                  {view === 'setup' ? <SlidersHorizontal className="h-4 w-4" /> : <Box className="h-4 w-4" />}
                  {view === 'setup' ? t('ws.setupView') : t('ws.modelView')}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1">{mobileView === 'setup' ? sidebar : middlePanel}</div>
        </div>
      ) : (
        <div className="flex h-full overflow-hidden">
          <section className="relative min-w-0 flex-1" aria-label={t('app.tab3d')}>
            {middlePanel}
          </section>
          <div className="w-[320px] shrink-0 border-l border-border xl:w-[340px]">{sidebar}</div>
        </div>
      )}
    </div>
  );
}
