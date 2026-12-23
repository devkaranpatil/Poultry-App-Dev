import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo, LogoMark } from '@/components/brand/Logo';
import { TopRightMenu } from '@/components/TopRightMenu';
import { APP_NAME } from '@/config/app';
import { useI18n } from '@/context/I18nContext';

/** The head of the signed-in pages that are not inside a farm: the same green band as the home page. */
export function AppHeader({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <header className="on-field sticky top-0 z-40">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-3 sm:gap-6">
          <Link to="/" aria-label={t('app.goHome', { app: APP_NAME })} className="inline-flex min-h-12 shrink-0 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <LogoMark className="h-9 w-9 sm:hidden" />
            <span className="hidden sm:inline-flex"><Logo compact /></span>
          </Link>
          {children}
        </div>
        <TopRightMenu />
      </div>
    </header>
  );
}
