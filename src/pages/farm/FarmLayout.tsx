import { Link, Outlet } from 'react-router-dom';
import { FolderOpen, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/brand/Logo';
import { TopRightMenu } from '@/components/TopRightMenu';
import { SavedSetupsDialog } from '@/components/farm/SavedSetupsDialog';
import { FarmWorkspaceProvider, useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';

/** Every /farm page: one farm (the provider), a header with the farm's name, share and saved setups. */
export default function FarmLayout({ demo = false }: { demo?: boolean }) {
  return (
    <FarmWorkspaceProvider demo={demo}>
      <FarmChrome />
    </FarmWorkspaceProvider>
  );
}

function FarmChrome() {
  const { t } = useI18n();
  const { token } = useAuth();
  const farm = useFarm();
  const base = useFarmBase();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" className="shrink-0" aria-label={t('app.goHome')}>
              <Logo compact />
            </Link>
            <Link to={base} className="min-w-0 truncate text-sm font-semibold hover:underline">
              {farm.config.district ? `${farm.config.district}, ${farm.config.state}` : t('app.untitledProject')}
            </Link>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" className="h-10" onClick={() => void farm.share()} disabled={!farm.isModelRenderable} aria-label={t('app.share')}>
              <Share2 className="h-4 w-4" />
            </Button>
            {token ? (
              <Button variant="ghost" size="sm" className="h-10" onClick={() => farm.setSavedOpen(true)} aria-label={t('app.savedButton')}>
                <FolderOpen className="h-4 w-4" />
              </Button>
            ) : null}
            <TopRightMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:pt-10">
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
