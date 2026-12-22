import { APP_NAME } from '@/config/app';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Bird, Box, Copy, FolderOpen, MapPin, Pencil, Ruler, Shovel, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FarmDetailsDialog } from '@/components/farm/FarmDetailsDialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/components/ui/sonner';
import { Logo } from '@/components/brand/Logo';
import { TopRightMenu } from '@/components/TopRightMenu';
import { Photo } from '@/components/media/Photo';
import { BIRD_PHOTO } from '@/components/media/sectionPhotos';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { calculateFarm } from '@/services/calculation.service';
import {
  addFarm,
  deleteConfiguration,
  type SavedConfiguration,
} from '@/services/configuration.service';
import { loadDraft } from '@/lib/configPersistence';
import { closeOpenFarm, pushLeftover } from '@/lib/farmSync';
import { loadGuestFarm } from '@/lib/guestFarm';
import { loadOpenFarm, newId } from '@/lib/openFarm';
import { SAVED_FARMS_KEY, useSavedFarms } from '@/hooks/useMyFarms';
import { isBlankConfig } from '@/hooks/useFarmWorkspace';
import { formatINRCompact, formatNumber } from '@/lib/format';
import { flockSize } from '@/lib/flock';
import { cn } from '@/lib/utils';
import { normalizeFarmConfig, optionKey, type FarmConfig } from '@/types/farm';

const SAVED_QUERY_KEY = SAVED_FARMS_KEY;

/** A saved setup only has a price once it names a place, because climate is part of the estimate. */
const hasLocation = (config: FarmConfig) => config.state.trim() !== '' && config.district.trim() !== '';

function SetupCost({ config, assumptions }: { config: FarmConfig; assumptions?: Record<string, number> }) {
  const { t } = useI18n();
  const located = hasLocation(config);
  const cost = useQuery({
    queryKey: ['setup-cost', JSON.stringify([config, assumptions])],
    queryFn: () => calculateFarm(config, assumptions ?? {}),
    enabled: located,
    staleTime: 5 * 60_000,
    retry: false,
  });

  if (!located) return <p className="text-xs text-muted-foreground">{t('dashboard.costNeedsLocation')}</p>;
  if (cost.isPending) return <Skeleton className="h-6 w-24" />;
  if (cost.isError || !cost.data) return <p className="text-xs text-muted-foreground">{t('dashboard.costFailed')}</p>;
  return (
    <p className="font-display text-lg font-extrabold text-foreground" data-testid="setup-cost">
      {formatINRCompact(cost.data.cost.capitalCost)}
    </p>
  );
}

function SetupCard({
  item,
  onOpen,
  onDuplicate,
  onEdit,
  onDelete,
  busy,
  featured = false,
}: {
  item: SavedConfiguration;
  onOpen: () => void;
  onDuplicate: () => void;
  onEdit: () => void;
  onDelete: () => void;
  busy: boolean;
  /** The farm worked on last: across the whole row, with a large photo. */
  featured?: boolean;
}) {
  const { t, language } = useI18n();
  const config = normalizeFarmConfig(item.config as Partial<FarmConfig>);
  const place = hasLocation(config) ? `${config.district}, ${config.state}` : t('dashboard.draftNoPlace');
  const updated = new Date(item.updatedAt).toLocaleDateString(language, { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <Card className={cn('flex flex-col overflow-hidden rounded-card p-0 transition-shadow hover:shadow-elevated', featured && 'md:col-span-2 lg:col-span-3 lg:grid lg:grid-cols-[1.25fr_1fr]')} data-testid="setup-card">
      <Photo
        name={BIRD_PHOTO[config.birdType] ?? 'broilers-close'}
        alt=""
        sizes={featured ? '(min-width: 1024px) 640px, 100vw' : '(min-width: 768px) 380px, 100vw'}
        className={featured ? 'h-48 w-full lg:h-full lg:min-h-72' : 'h-32 w-full'}
      />
      <div className={cn('flex flex-1 flex-col gap-4 p-5', featured && 'lg:gap-6 lg:p-8')}>
      {featured ? <p className="text-label-13 font-semibold text-primary">{t('dashboard.latest')}</p> : null}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={cn('truncate font-display font-extrabold text-foreground', featured ? 'text-2xl' : 'text-lg')}>{item.name}</h3>
          <p className="mt-0.5 flex items-center gap-1 text-label-13 text-muted-foreground">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{place}</span>
          </p>
          {item.description ? <p className="mt-2 line-clamp-3 whitespace-pre-line text-copy-14 leading-relaxed text-foreground">{item.description}</p> : null}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-label-12 text-muted-foreground">{t('dashboard.cost')}</p>
          <SetupCost config={config} assumptions={item.assumptions} />
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-label-13">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Ruler className="h-3.5 w-3.5" />
          <dd className="text-foreground">
            {config.length} × {config.width} m · {Math.round(config.length * config.width)} m²
          </dd>
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Bird className="h-3.5 w-3.5" />
          <dd className="text-foreground">
            {t(optionKey('bird', config.birdType))} · {formatNumber(flockSize({ ...config, housing: config.housingSystem }) ?? 0)}
          </dd>
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Box className="h-3.5 w-3.5" />
          <dd className="text-foreground">{t(optionKey('housing', config.housingSystem))}</dd>
        </div>
        <div className="text-muted-foreground">{t('dashboard.updated', { date: updated })}</div>
      </dl>

      <div className="mt-auto flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onOpen} disabled={busy} className="gap-1.5">
          <FolderOpen className="h-4 w-4" />
          {t('dashboard.open')}
        </Button>
        <Button size="sm" variant="secondary" onClick={onDuplicate} disabled={busy} className="gap-1.5">
          <Copy className="h-4 w-4" />
          {t('dashboard.duplicate')}
        </Button>
        <Button size="sm" variant="secondary" onClick={onEdit} disabled={busy} className="gap-1.5" aria-label={`${t('farms.edit')} ${item.name}`}>
          <Pencil className="h-4 w-4" />
          {t('farms.edit')}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="ml-auto h-8 w-8 text-destructive hover:text-destructive"
          onClick={onDelete}
          disabled={busy}
          aria-label={`${t('dashboard.delete')} ${item.name}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      </div>
    </Card>
  );
}

export default function Dashboard() {
  const { t, language } = useI18n();
  const { token, user } = useAuth();
  const [editing, setEditing] = useState<SavedConfiguration | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pendingDelete, setPendingDelete] = useState<SavedConfiguration | null>(null);

  const saved = useSavedFarms();

  const draft = useMemo(() => loadDraft(), []);
  // Once the account has it, a farm is in the list below and is no draft.
  const inAccount = useMemo(() => loadOpenFarm()?.onServer === true, []);
  const guestFarm = useMemo(() => loadGuestFarm(), []);
  // An untouched new shed is not a draft (audit F13): it was saved as one before, so ignore it if it is still there.
  const draftWorthResuming = draft !== null && !inAccount && !isBlankConfig(draft) && draft.length > 0 && draft.width > 0;

  const duplicate = useMutation({
    mutationFn: (item: SavedConfiguration) =>
      addFarm(token!, {
        id: newId(),
        name: `${item.name} ${t('dashboard.copySuffix')}`,
        config: item.config,
        assumptions: item.assumptions,
        loanTerms: item.loanTerms,
        description: item.description,
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: SAVED_QUERY_KEY });
      toast.success(t('dashboard.duplicated', { name: created.name }));
    },
    onError: () => toast.error(t('dashboard.actionFailed')),
  });

  const remove = useMutation({
    mutationFn: (item: SavedConfiguration) => deleteConfiguration(token!, item.id),
    onSuccess: (_result, item) => {
      if (loadOpenFarm()?.id === item.id) closeOpenFarm();
      void queryClient.invalidateQueries({ queryKey: SAVED_QUERY_KEY });
      toast.success(t('dashboard.deleted', { name: item.name }));
    },
    onError: () => toast.error(t('dashboard.actionFailed')),
  });

  // Memoised so the empty list while loading is the same array each render (the stats below depend on it).
  const items = useMemo(() => saved.data ?? [], [saved.data]);
  const stats = useMemo(() => {
    const area = items.reduce((sum, item) => {
      const config = normalizeFarmConfig(item.config as Partial<FarmConfig>);
      return sum + config.length * config.width;
    }, 0);
    const latest = items.reduce<string | null>((best, item) => (!best || item.updatedAt > best ? item.updatedAt : best), null);
    return { area, latest };
  }, [items]);
  // The farm worked on last comes first.
  const ordered = useMemo(() => [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [items]);
  // A stat while loading is "…"; if loading failed it is unknown ("—"), never a made-up 0 (audit F09).
  const figure = (value: () => string) => (saved.isPending ? '…' : saved.isError ? '—' : value());

  const openSetup = (item: SavedConfiguration) => {
    navigate(`/farm/open/${item.id}`);
  };

  const startNew = async () => {
    // Changes an earlier visit could not save would be lost with the farm they belong to.
    if (!(await pushLeftover(token, user?.id ?? null))) {
      toast.error(t('save.unsentFirst'));
      return;
    }
    closeOpenFarm();
    navigate('/farm/sheds');
  };
  const newFarm = (
    <div className="flex flex-wrap gap-2">
      <Button size="lg" variant="outline" className="gap-2" onClick={() => void startNew()}>
        <Shovel className="h-5 w-5" aria-hidden />
        {t('dashboard.newDesign')}
      </Button>
      <Button asChild size="lg" className="gap-2">
        <Link to="/start">
          <Sparkles className="h-5 w-5" aria-hidden />
          {t('dashboard.planWithMe')}
        </Link>
      </Button>
    </div>
  );

  const firstName = (user?.name || '').split(' ')[0] || user?.email || '';
  const busy = duplicate.isPending || remove.isPending;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card px-3 shadow-soft sm:px-6">
        <div className="flex items-center gap-3">
          <Link to="/" aria-label={t('app.goHome', { app: APP_NAME })}>
            <Logo compact />
          </Link>
          <nav className="flex items-center gap-1" aria-label={t('app.primaryNav')}>
            <span
              aria-current="page"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent px-3.5 text-sm font-semibold text-accent-foreground"
            >
              <BarChart3 className="h-4 w-4" />
              {t('nav.dashboard')}
            </span>
            <Link
              to="/farm/sheds"
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <Box className="h-4 w-4" />
              {t('nav.design')}
            </Link>
          </nav>
        </div>
        <TopRightMenu />
      </header>

      <main className="mx-auto w-full max-w-6xl space-y-10 px-4 py-10 sm:px-6 lg:py-14">
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-heading-35 font-extrabold leading-tight sm:text-heading-45">{t('dashboard.welcome', { name: firstName })}</h1>
            <p className="mt-2 text-copy-16 text-muted-foreground">{t('dashboard.subtitle')}</p>
          </div>
          {/* An empty dashboard has the same two buttons in its one card. */}
          {saved.isSuccess && items.length === 0 ? null : newFarm}
        </section>

        {draftWorthResuming ? (
          <Card className="flex flex-col gap-3 rounded-card border-primary/30 bg-primary/5 p-5 sm:flex-row sm:items-center sm:justify-between" data-testid="draft-card">
            <div>
              <h2 className="font-display text-lg font-extrabold">{t('dashboard.continue')}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {t('dashboard.draftMeta', {
                  place: hasLocation(draft) ? `${draft.district}, ${draft.state}` : t('dashboard.draftNoPlace'),
                  length: draft.length,
                  width: draft.width,
                })}
              </p>
            </div>
            <Button asChild variant="default">
              <Link to="/farm/sheds">{t('dashboard.openDesigner')}</Link>
            </Button>
          </Card>
        ) : null}
        {guestFarm ? (
          <Card className="flex flex-col gap-3 rounded-card p-5 sm:flex-row sm:items-center sm:justify-between" data-testid="device-farm">
            <div>
              <h2 className="font-display text-lg font-extrabold">{t('dashboard.deviceFarm')}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{t('dashboard.deviceFarmDesc')}</p>
            </div>
            <Button asChild variant="secondary">
              <Link to="/start/farm">{t('dashboard.open')}</Link>
            </Button>
          </Card>
        ) : null}

        <section className="flex flex-wrap gap-x-8 gap-y-2" aria-label={t('dashboard.title')}>
          {[
            { label: t('dashboard.statSetups'), value: figure(() => String(items.length)) },
            { label: t('dashboard.statArea'), value: figure(() => `${Math.round(stats.area).toLocaleString(language)} m²`) },
            {
              label: t('dashboard.statLatest'),
              value: figure(() =>
                stats.latest
                  ? new Date(stats.latest).toLocaleDateString(language, { day: 'numeric', month: 'short' })
                  : t('dashboard.statNone')
              ),
            },
          ].map((stat) => (
            <p key={stat.label} className="flex items-baseline gap-2 text-copy-14">
              <span className="text-muted-foreground">{stat.label}</span>
              <span className="font-display text-lg font-extrabold">{stat.value}</span>
            </p>
          ))}
        </section>

        <section aria-labelledby="saved-heading" className="space-y-4">
          <h2 id="saved-heading" className="font-display text-2xl font-extrabold">
            {t('dashboard.sectionTitle')}
          </h2>

          {saved.isPending ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((key) => (
                <Skeleton key={key} className="h-48 rounded-card" />
              ))}
            </div>
          ) : saved.isError ? (
            <Card className="flex flex-col items-start gap-3 rounded-card p-6">
              <p role="alert" className="text-sm text-destructive">
                {t('dashboard.loadError')}
              </p>
              <Button variant="secondary" size="sm" onClick={() => void saved.refetch()}>
                {t('dashboard.retry')}
              </Button>
            </Card>
          ) : items.length === 0 ? (
            <Card className="overflow-hidden rounded-card p-0 md:grid md:grid-cols-2" data-testid="dashboard-empty">
              <Photo name="land-above" alt="" sizes="(min-width: 768px) 560px, 100vw" className="h-48 w-full md:h-full md:min-h-80" />
              <div className="flex flex-col items-start justify-center gap-4 p-6 md:p-10">
              <h3 className="font-display text-2xl font-extrabold leading-tight">{t('dashboard.emptyTitle')}</h3>
              <p className="max-w-md text-copy-15 text-muted-foreground">{t('dashboard.emptyDesc')}</p>
              {newFarm}
              </div>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {ordered.map((item, index) => (
                <SetupCard
                  key={item.id}
                  item={item}
                  busy={busy}
                  featured={index === 0}
                  onOpen={() => openSetup(item)}
                  onDuplicate={() => duplicate.mutate(item)}
                  onEdit={() => setEditing(item)}
                  onDelete={() => setPendingDelete(item)}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {editing ? <FarmDetailsDialog farm={editing} onClose={() => setEditing(null)} /> : null}

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('dashboard.deleteTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('dashboard.deleteDesc', { name: pendingDelete?.name ?? '' })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dashboard.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) remove.mutate(pendingDelete);
                setPendingDelete(null);
              }}
            >
              {t('dashboard.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
