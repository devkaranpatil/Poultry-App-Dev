import { Suspense, lazy, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Logo } from '@/components/brand/Logo';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useI18n } from '@/context/I18nContext';
import { homeSceneCapable } from '@/lib/homeScene';
import { ShedScene } from '../../art/ShedScene';
import { MainMenu } from '../../shell/MainMenu';
import { useNewLook } from '../../theme/useNewLook';
import { Button } from '../../ui/Button';

const HomeFarm3D = lazy(() => import('./HomeFarm3D'));

/** True once the page has settled, on a device that can run the 3D farm. Until then, and elsewhere, the drawing stands in. */
function useLiveFarm(): boolean {
  const [live, setLive] = useState(false);
  useEffect(() => {
    const start = () => setLive(homeSceneCapable());
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(start, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(start, 800);
    return () => window.clearTimeout(timer);
  }, []);
  return live;
}

/** The home page's first screen: the farm itself, what Kukkut tells you, and one button to begin. */
export default function HomeScreen({ startPath, farmPath }: { startPath: string; farmPath: string }) {
  useNewLook();
  const { t } = useI18n();
  const live = useLiveFarm();
  const still = <ShedScene label={t('home3.drawing')} className="absolute inset-0 h-full w-full" />;
  return (
    <div className="flex min-h-dvh flex-col bg-background text-copy-17 text-foreground">
      <header className="flex h-16 shrink-0 items-center justify-between px-4 sm:px-8">
        <Logo />
        <MainMenu />
      </header>
      <main className="flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="relative h-[46dvh] min-h-64 shrink-0 overflow-hidden bg-daylight lg:order-2 lg:h-auto lg:rounded-l-3xl">
          {live ? (
            <ErrorBoundary fallback={() => still}>
              <Suspense fallback={still}>
                <HomeFarm3D />
              </Suspense>
            </ErrorBoundary>
          ) : (
            still
          )}
        </div>
        <div className="flex flex-col justify-center px-4 pb-8 pt-6 sm:px-8 lg:order-1 lg:py-12 lg:pr-12 xl:pl-16">
          <h1 className="max-w-[18ch] font-display text-heading-32 font-bold leading-[1.15] sm:text-heading-45 xl:text-heading-49">{t('landing.heroTitle')}</h1>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row lg:mt-8">
            <Button asChild className="min-h-14 text-lg">
              <Link to={startPath}>
                {t('home3.start')}
                <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild kind="plain" className="min-h-14">
              <Link to={farmPath}>{t('landing.tryDemo')}</Link>
            </Button>
          </div>
          <p className="mt-4 text-muted-foreground">{t('home3.free')}</p>
        </div>
      </main>
    </div>
  );
}
