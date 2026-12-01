import { Link, Outlet, useLocation } from 'react-router-dom';
import { FolderOpen, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/brand/Logo';
import { TopRightMenu } from '@/components/TopRightMenu';
import { SavedSetupsDialog } from '@/components/farm/SavedSetupsDialog';
import { FarmWorkspaceProvider, useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';

/** Every farm page (/farm, or /demo for the sample farm): one farm, a header with its name, status, share and saved setups. */
export default function FarmLayout({ demo = false }: { demo?: boolean }) {
  return (
    <FarmWorkspaceProvider demo={demo}>
      <FarmChrome demo={demo} />
    </FarmWorkspaceProvider>
  );
}

function FarmChrome({ demo }: { demo: boolean }) {
  const { t } = useI18n();
  const { token } = useAuth();
  const farm = useFarm();
  const base = useFarmBase();
  const { pathname } = useLocation();
  // The designer and the step screens fill the screen at every width; the sections read as a page.
  const fullScreen = pathname === `${base}/design` || pathname === `${base}/sheds/site` || pathname.startsWith(`${base}/money/`);
  return (
    <div className={cn('bg-background text-foreground', fullScreen ? 'flex h-dvh flex-col' : 'min-h-screen')}>
      <header className={cn('z-30 border-b border-border bg-card', fullScreen ? 'shrink-0' : 'sticky top-0')}>
        <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" className="inline-flex min-h-11 shrink-0 items-center" aria-label={t('app.goHome')}>
              <Logo compact />
            </Link>
            <Link to={base} className="inline-flex min-h-11 min-w-0 items-center truncate text-sm font-semibold hover:underline">
              {farm.config.district ? `${farm.config.district}, ${farm.config.state}` : t('app.untitledProject')}
            </Link>
            {farm.isVisualizerReady ? (
              <span role="status" data-testid="calc-status" className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground min-[400px]:inline-flex">
                <span className={cn('h-2 w-2 rounded-full', farm.busy ? 'bg-warning' : 'bg-success')} aria-hidden="true" />
                {farm.busy ? t('app.statusUpdating') : t('right.statusUpToDate')}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" className="h-11 w-11" onClick={() => void farm.share()} disabled={!farm.isModelRenderable} aria-label={t('app.share')}>
              <Share2 className="h-4 w-4" />
            </Button>
            {token ? (
              <Button variant="ghost" size="sm" className="h-11 w-11" onClick={() => farm.setSavedOpen(true)} aria-label={t('app.savedButton')}>
                <FolderOpen className="h-4 w-4" />
              </Button>
            ) : null}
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
      <main className={fullScreen ? 'min-h-0 flex-1' : 'mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:pt-10'}>
        <Outlet />
      </main>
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
}
