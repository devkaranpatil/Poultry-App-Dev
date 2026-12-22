import { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { homeSceneCapable } from '@/lib/homeScene';
import { ShedScene } from '../../art/ShedScene';
import { introPlanned, markPageComplete } from '../../intro/intro';
import { SiteFooter, SiteHeader, StartButton } from '../../shell/SiteShell';
import { useNewLook } from '../../theme/useNewLook';
import { Button } from '../../ui/Button';
import { HomeSections } from './HomeSections';

const HomeFarm3D = lazy(() => import('./HomeFarm3D'));

/** True once the page has settled, on a device that can run the 3D farm. Until then, and elsewhere, the drawing stands in. */
function useLiveFarm(): boolean {
  const [live, setLive] = useState(false);
  useEffect(() => {
    const start = () => {
      const capable = homeSceneCapable();
      setLive(capable);
      // With only the drawing to show, the page is complete already.
      if (!capable) markPageComplete();
    };
    // Behind the loading screen there is nothing to hold up, so the farm is built at once.
    if (introPlanned()) {
      start();
      return undefined;
    }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(start, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(start, 800);
    return () => window.clearTimeout(timer);
  }, []);
  return live;
}

/** "Delete my account" ends here: ended on /account, its sign-in guard would send the person to /login first. */
function useAccountDeleted() {
  const { t } = useI18n();
  const { logout } = useAuth();
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const deleted = Boolean((state as { accountDeleted?: boolean } | null)?.accountDeleted);
  useEffect(() => {
    if (!deleted) return;
    logout();
    toast.success(t('account.deletedDone'));
    navigate(pathname, { replace: true, state: null });
  }, [deleted, logout, navigate, pathname, t]);
}

/** The home page. First the farm itself, what Kukkut tells you, and one button to begin; the rest follows below. */
export default function HomeScreen({ startPath, farmPath }: { startPath: string; farmPath: string }) {
  useNewLook();
  const { t } = useI18n();
  useAccountDeleted();
  const live = useLiveFarm();
  const links = [
    { href: '#how-it-works', label: t('home.howItWorks') },
    { href: '#bank', label: t('home.navBank') },
    { href: '#faq', label: t('landing.faq') },
  ];
  const still = <ShedScene label={t('home3.drawing')} className="absolute inset-0 h-full w-full" />;
  return (
    <div className="bg-background text-copy-17 text-foreground">
      <SiteHeader links={links} />
      <main>
        <div className="flex flex-col lg:grid lg:min-h-[min(calc(100dvh-4rem),56rem)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="relative h-[46dvh] min-h-64 shrink-0 overflow-hidden bg-daylight lg:order-2 lg:h-auto lg:rounded-l-3xl">
            {live ? (
              <ErrorBoundary fallback={() => still}>
                <Suspense fallback={still}>
                  <HomeFarm3D onBuilt={markPageComplete} />
                </Suspense>
              </ErrorBoundary>
            ) : (
              still
            )}
          </div>
          <div className="flex flex-col justify-center px-4 pb-8 pt-6 sm:px-8 lg:order-1 lg:py-12 lg:pr-12 xl:pl-16">
            <h1 className="max-w-[18ch] font-display text-heading-32 font-bold leading-[1.15] sm:text-heading-45 xl:text-heading-49">{t('landing.heroTitle')}</h1>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row lg:mt-8">
              <StartButton to={startPath} label={t('home3.start')} />
              <Button asChild kind="plain" className="min-h-14">
                <Link to={farmPath}>{t('landing.tryDemo')}</Link>
              </Button>
            </div>
            <p className="mt-4 text-muted-foreground">{t('home3.free')}</p>
          </div>
        </div>
        <HomeSections startPath={startPath} />
      </main>
      <SiteFooter />
    </div>
  );
}
