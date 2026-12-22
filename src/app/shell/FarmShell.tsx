import { Share2 } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { LogoMark } from '@/components/brand/Logo';
import { APP_NAME } from '@/config/app';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import { Button } from '../ui/Button';
import { useNewLook } from '../theme/useNewLook';
import { MainMenu } from './MainMenu';
import { PLACES } from './places';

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
    <span role="status" className={cn('block truncate text-copy-14 leading-tight text-muted-foreground', farm.calculationError && !farm.busy && 'font-semibold text-destructive')}>
      {text}
    </span>
  );
}

/** Around every page of a farm: its name on top, and its places along the bottom of a phone or down the side of a laptop. */
export function FarmShell({ base, home }: { base: string; home: string }) {
  useNewLook();
  const { t } = useI18n();
  const farm = useFarm();
  const { pathname } = useLocation();
  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] bg-background text-copy-17 text-foreground lg:grid-cols-[11.5rem_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)]">
      <header className="on-field flex h-16 items-center gap-3 px-3 sm:px-5 lg:col-span-2">
        <Link to={home} aria-label={t('app.goHome', { app: APP_NAME })} className="inline-flex h-12 w-10 shrink-0 items-center">
          <LogoMark className="h-9 w-9" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight">
            {farm.config.district ? `${farm.config.district}, ${farm.config.state}` : t('app.untitledProject')}
          </p>
          <FiguresStatus />
        </div>
        <Button kind="quiet" shape="icon" className="text-foreground" disabled={!farm.isModelRenderable} onClick={() => void farm.share()} aria-label={t('app.share')}>
          <Share2 aria-hidden />
        </Button>
        <MainMenu />
      </header>

      <main className="relative min-h-0 overflow-y-auto lg:col-start-2">
        <div key={pathname} className="page-in h-full">
          <Outlet />
        </div>
      </main>

      <nav
        aria-label={t('place.nav')}
        className="border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:col-start-1 lg:row-start-2 lg:border-r lg:border-t-0 lg:p-3"
      >
        <ul className="grid grid-cols-5 lg:flex lg:flex-col lg:gap-1">
          {PLACES.map(({ id, path, label, icon: Icon }) => (
            <li key={id} className="min-w-0">
              <NavLink
                to={path ? `${base}/${path}` : base}
                end={!path}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-16 flex-col items-center justify-center gap-0.5 px-0.5 text-center text-label-13 font-semibold leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    'lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:px-3 lg:text-left lg:text-copy-16',
                    isActive ? 'text-primary lg:bg-accent' : 'text-muted-foreground hover:text-foreground'
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cn('flex h-7 w-14 items-center justify-center rounded-full lg:w-auto lg:bg-transparent', isActive && 'bg-accent')}>
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    {t(label)}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
