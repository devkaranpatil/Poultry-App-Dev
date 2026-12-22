import { APP_NAME } from '@/config/app';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { FolderOpen, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo, LogoMark } from '@/components/brand/Logo';
import { FarmAssistantDock } from '@/components/assistant/FarmAssistantDock';
import { TopRightMenu } from '@/components/TopRightMenu';
import { SaveConflict, SaveState } from '@/pages/farm/SaveState';
import { SaveToAccount } from '@/pages/farm/SaveToAccount';
import { FarmTabBar } from '@/pages/farm/FarmTabBar';
import { SavedSetupsDialog } from '@/components/farm/SavedSetupsDialog';
import { FarmWorkspaceProvider, useFarm, type FarmBase } from '@/context/FarmWorkspaceContext';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { loadGuestFarm } from '@/lib/guestFarm';
import { loadStartAnswers, toPlanRequest } from '@/lib/startAnswers';
import { cn } from '@/lib/utils';

/** Every farm page (/farm, /demo for the sample farm, or /start/farm for the guest farm): one farm, a header with its name, status, share and saved setups. */
export default function FarmLayout({ base = '/farm' }: { base?: FarmBase }) {
  // No guest farm (or one that cannot be read): the visitor answers the questions first, or sees the result of the
  // answers they already gave (an old /start/farm link), which builds the farm again.
  if (base === '/start/farm' && !loadGuestFarm()) {
    const answers = loadStartAnswers();
    return <Navigate to={answers && toPlanRequest(answers) ? '/start/result' : '/start'} replace />;
  }
  return (
    <FarmWorkspaceProvider base={base}>
      <FarmChrome base={base} />
    </FarmWorkspaceProvider>
  );
}

function FarmChrome({ base }: { base: FarmBase }) {
  const demo = base === '/demo';
  const { t, language } = useI18n();
  const { token } = useAuth();
  const farm = useFarm();
  const { pathname } = useLocation();
  // Every farm page fills the screen at every width, except Ask AI, which reads as a page.
  const fullScreen = pathname !== `${base}/ask`;
  return (
    <div className={cn('bg-background text-foreground', fullScreen ? 'flex h-dvh flex-col' : 'min-h-screen')}>
      <header className={cn('z-30', fullScreen ? 'shrink-0' : 'sticky top-0')}>
        <div className="on-field">
        <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" className="inline-flex min-h-11 shrink-0 items-center" aria-label={t('app.goHome', { app: APP_NAME })}>
              <LogoMark className="h-9 w-9 sm:hidden" />
            <span className="hidden sm:inline-flex"><Logo compact /></span>
            </Link>
            <Link to={base} className="inline-flex min-h-11 min-w-0 items-center truncate text-sm font-semibold hover:underline">
              {farm.config.district ? `${farm.config.district}, ${farm.config.state}` : t('app.untitledProject')}
            </Link>
            {farm.isVisualizerReady ? (
              <span role="status" data-testid="calc-status" className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground min-[400px]:inline-flex">
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    farm.busy || farm.offlineFiguresFrom !== null ? 'bg-warning' : farm.calculationError ? 'bg-destructive' : 'bg-success'
                  )}
                  aria-hidden="true"
                />
                {farm.busy
                  ? t('app.statusUpdating')
                  : farm.calculationError
                    ? t('app.statusFailed') // never "Up to date" over figures that did not arrive (audit F08)
                    : farm.offlineFiguresFrom !== null
                    ? t('app.statusOffline', {
                        time: new Date(farm.offlineFiguresFrom).toLocaleString(`${language}-IN`, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
                      })
                    : t('right.statusUpToDate')}
              </span>
            ) : null}
            <SaveState />
          </div>
          <div className="flex items-center gap-1">
            {base === '/start/farm' ? <SaveToAccount /> : null}
            <Button variant="ghost" size="sm" className="h-11 w-11" onClick={() => void farm.share()} disabled={!farm.isModelRenderable} aria-label={t('app.share')}>
              <Share2 className="h-4 w-4" />
            </Button>
            {token && base !== '/start/farm' ? (
              <Button variant="ghost" size="sm" className="h-11 w-11" onClick={() => farm.setSavedOpen(true)} aria-label={t('app.savedButton')}>
                <FolderOpen className="h-4 w-4" />
              </Button>
            ) : null}
            <TopRightMenu />
          </div>
        </div>
        <FarmTabBar />
        </div>
        <SaveConflict />
        {demo ? (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-border bg-accent px-3 py-2 text-center text-label-13 text-accent-foreground">
            <span>{t('demo.banner')}</span>
            <Link to="/signup" className="font-semibold text-primary underline-offset-2 hover:underline coarse:inline-flex coarse:min-h-11 coarse:items-center">
              {t('demo.signup')}
            </Link>
          </div>
        ) : null}
      </header>
      <main className={fullScreen ? 'min-h-0 flex-1' : 'mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:pt-10'}>
        <Outlet />
      </main>
      <FarmAssistantDock />
      <SavedSetupsDialog
        open={farm.savedOpen}
        onOpenChange={farm.setSavedOpen}
        token={token}
        currentConfig={farm.config}
        currentLoan={farm.loanTerms}
        financeAssumptions={farm.assumptions}
      />
    </div>
  );
}
