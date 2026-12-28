import { FolderOpen, Share2 } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { FarmVoice } from '@/components/assistant/FarmVoice';
import { LogoMark } from '@/components/brand/Logo';
import { SavedSetupsDialog } from '@/components/farm/SavedSetupsDialog';
import { APP_NAME } from '@/config/app';
import { useAuth } from '@/context/AuthContext';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { useFarmManager, useHousesInWork } from '@/hooks/useWork';
import { cn } from '@/lib/utils';
import { SaveConflict, SaveState } from '@/pages/farm/SaveState';
import { SaveToAccount } from '@/pages/farm/SaveToAccount';
import { useNewLook } from '../theme/useNewLook';
import { Button } from '../ui/Button';
import { MainMenu } from './MainMenu';
import { PLACES, placeAt } from './places';

/** What the figures on screen are: being worked out, failed, saved earlier, or current. Said in words. */
function FiguresStatus() {
  const { t, language } = useI18n();
  const farm = useFarm();
  if (!farm.isVisualizerReady) return null;
  const text = farm.busy
    ? t('app.statusUpdating')
    : farm.calculationError
      ? t('app.statusFailed')
      : farm.offlineFiguresFrom !== null
        ? t('app.statusOffline', {
            time: new Date(farm.offlineFiguresFrom).toLocaleString(`${language}-IN`, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
          })
        : t('right.statusUpToDate');
  return (
    <span role="status" data-testid="calc-status" className={cn('truncate text-copy-14 leading-tight text-muted-foreground', farm.calculationError && !farm.busy && 'font-semibold text-destructive')}>
      {text}
    </span>
  );
}

/** The places of a farm: along the bottom of a phone, in the header of a laptop. */
function Places({ where }: { where: 'header' | 'bottom' }) {
  const { t } = useI18n();
  const base = useFarmBase();
  const { pathname } = useLocation();
  const here = placeAt(pathname, base);
  const waiting = useFarmManager().data?.alerts ?? [];
  useHousesInWork();
  const bottom = where === 'bottom';
  return (
    <nav aria-label={t('place.nav')} className={bottom ? 'border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden' : 'hidden shrink-0 lg:block'}>
      <ul className={bottom ? 'grid grid-cols-5' : 'flex gap-1'}>
        {PLACES.map((place) => {
          const { id, path, label, icon: Icon } = place;
          const current = place === here;
          return (
            <li key={id} className="min-w-0">
              <Link
                to={path ? `${base}/${path}` : base}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex items-center justify-center font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  bottom ? 'min-h-16 h-full flex-col gap-0.5 px-0.5 text-center text-label-13 leading-tight' : 'min-h-12 gap-2 rounded-xl px-3 text-copy-16 xl:px-4',
                  current ? (bottom ? 'text-primary' : 'bg-primary text-primary-foreground') : bottom ? 'text-muted-foreground hover:text-foreground' : 'text-foreground hover:bg-accent'
                )}
              >
                <span className={cn(bottom && 'flex h-7 w-14 items-center justify-center rounded-full', bottom && current && 'bg-accent')}>
                  <span className="relative">
                    <Icon className="h-5 w-5" aria-hidden />
                    {id === 'today' && waiting.length > 0 ? (
                      <span data-testid={`waiting-${where}`} className={cn('absolute -right-2.5 -top-2 flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1 text-label-11 font-bold leading-none', waiting.some((alert) => alert.level === 'now') ? 'bg-destructive text-destructive-foreground' : 'bg-warning text-background')}>
                        {waiting.length}
                        <span className="sr-only"> {t('work.attention')}</span>
                      </span>
                    ) : null}
                  </span>
                </span>
                {t(label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Around every page of a farm: its name, whether it is saved, its places, and the guide. */
export function FarmShell() {
  useNewLook();
  const { t } = useI18n();
  const { token } = useAuth();
  const farm = useFarm();
  const base = useFarmBase();
  const { pathname } = useLocation();
  const guest = base === '/start/farm';
  const place = placeAt(pathname, base);
  // While a part is open on a phone, the shed needs the room of the banner.
  const partOpen = place.id === 'farm' && pathname.replace(/\/$/, '') !== base;
  return (
    <div className="grid h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] bg-background text-copy-17 text-foreground">
      <div>
        <header className="on-field flex h-16 items-center gap-2 px-3 sm:gap-3 sm:px-5">
          <Link to="/" aria-label={t('app.goHome', { app: APP_NAME })} className="inline-flex h-12 w-10 shrink-0 items-center">
            <LogoMark className="h-9 w-9" />
          </Link>
          <div className="min-w-0 flex-1">
            <Link to={base} className="block truncate font-semibold leading-tight hover:underline">
              {farm.config.district ? `${farm.config.district}, ${farm.config.state}` : t('app.untitledProject')}
            </Link>
            <span className="flex min-w-0 items-center gap-2">
              <FiguresStatus />
              <SaveState />
            </span>
          </div>
          <Places where="header" />
          <div className="flex shrink-0 items-center lg:flex-1 lg:justify-end">
            {guest ? <SaveToAccount /> : null}
            <Button kind="quiet" shape="icon" className="text-foreground" disabled={!farm.isModelRenderable} onClick={() => void farm.share()} aria-label={t('app.share')}>
              <Share2 aria-hidden />
            </Button>
            {token && !guest ? (
              <Button kind="quiet" shape="icon" className="text-foreground" onClick={() => farm.setSavedOpen(true)} aria-label={t('app.savedButton')}>
                <FolderOpen aria-hidden />
              </Button>
            ) : null}
            <MainMenu />
          </div>
        </header>
        <SaveConflict />
        {base === '/demo' ? (
          <p className={cn('flex flex-wrap items-center justify-center gap-x-3 border-b border-border bg-accent px-3 py-1 text-center text-copy-14 text-accent-foreground', partOpen && 'max-lg:hidden')}>
            <span>{t('demo.banner')}</span>
            <Link to="/signup" className="font-semibold text-primary underline-offset-2 hover:underline coarse:inline-flex coarse:min-h-11 coarse:items-center">
              {t('demo.signup')}
            </Link>
          </p>
        ) : null}
      </div>

      <main className="relative min-h-0 overflow-y-auto">
        {/* A new place comes in; opening a part of the farm does not draw the shed again. */}
        <div key={place.id} className="page-in h-full">
          <Outlet />
        </div>
      </main>

      <Places where="bottom" />
      <FarmVoice />
      <SavedSetupsDialog open={farm.savedOpen} onOpenChange={farm.setSavedOpen} token={token} currentConfig={farm.config} currentLoan={farm.loanTerms} financeAssumptions={farm.assumptions} />
    </div>
  );
}
