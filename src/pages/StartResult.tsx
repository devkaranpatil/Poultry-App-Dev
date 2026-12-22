import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCcw } from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/system/Display';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { CompareView, ExamplesView, NoPlanView } from '@/components/start/result/ResultViews';
import { useI18n } from '@/context/I18nContext';
import { guestFarmFromPlan, loadGuestFarm, saveGuestFarm, type GuestFarm } from '@/lib/guestFarm';
import { singlePlanOf } from '@/lib/planConfig';
import { useStartPlan } from '@/lib/useStartPlan';

/** "Your suggested farm" (spec section 5): the planner's answer to the setup questions. A single farm goes on to /start/farm. */
export default function StartResult() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { answers, request, status, retry, update } = useStartPlan();
  const [pending, setPending] = useState<GuestFarm | null>(null);
  const single = status.kind === 'done' ? singlePlanOf(status.data) : null;
  const gaveGoal = Boolean(request && answers && ((request.birds && !answers.birdsFromExample) || request.budgetInr || request.incomeMonthlyInr));
  const openFarm = () => navigate('/start/farm', { replace: true });

  // A single suggested farm goes straight to the farm screen (spec section 3); this page replaces itself, so Back
  // from the farm returns to the questions.
  useEffect(() => {
    if (status.kind !== 'done' || !single || !request) return;
    const next = guestFarmFromPlan({ plan: single.plan, goal: single.goal, showGoal: gaveGoal, request, loan: answers?.loan ?? null });
    const current = loadGuestFarm();
    if (current?.requestKey === next.requestKey) {
      openFarm();
      return;
    }
    if (current?.edited) {
      setPending(next);
      return;
    }
    saveGuestFarm(next);
    openFarm();
    // Runs when the planner's answer arrives; `single` is derived from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  if (!answers || !request) return <Navigate to="/start" replace />;

  let body: ReactNode = null;
  if (status.kind === 'loading' || single) {
    body = (
      <>
      <p aria-hidden="true" className="mb-5 text-copy-17 text-muted-foreground">{t('start.result.loading')}</p>
      <div className="grid gap-5 md:grid-cols-2" aria-busy="true" aria-label={t('start.result.loading')}>
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
      </div>
      </>
    );
  } else if (status.kind === 'error') {
    body = status.invalid ? (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        <p className="text-copy-15 font-semibold text-destructive">{t('start.result.invalid')}</p>
      </div>
    ) : (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        <p className="text-copy-15 font-semibold text-destructive">{t('start.result.error')}</p>
        <Button type="button" className="mt-3" onClick={retry}>
          <RotateCcw />
          {t('start.result.retry')}
        </Button>
      </div>
    );
  } else {
    const data = status.data;
    if (data.kind === 'examples') body = <ExamplesView examples={data.examples} onPick={(birds) => update({ birds: String(birds), birdsFromExample: true })} />;
    else if (data.kind === 'compare') body = <CompareView withLoan={data.withLoan} withoutLoan={data.withoutLoan} onUse={(loan) => update({ loan })} />;
    else if (data.kind === 'none') body = <NoPlanView limits={data.limits} onSmallest={(birds) => update({ birds: String(birds), budget: '', loan: null, birdsFromExample: true })} />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 lg:pt-14">
        <PageHeader title={t('start.result.title')} />
        <div className="mt-8">{body}</div>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button type="button" variant="outline" size="lg" onClick={() => navigate('/start')}>
            <ArrowLeft />
            {t('start.result.change')}
          </Button>
        </div>
        <AlertDialog open={pending !== null}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('start.replace.title')}</AlertDialogTitle>
              <AlertDialogDescription>{t('start.replace.body')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="min-h-11" onClick={openFarm}>
                {t('start.replace.keep')}
              </AlertDialogCancel>
              <AlertDialogAction
                className="min-h-11"
                onClick={() => {
                  if (pending) saveGuestFarm(pending);
                  openFarm();
                }}
              >
                {t('start.replace.replace')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </main>
      <SiteFooter />
    </div>
  );
}
