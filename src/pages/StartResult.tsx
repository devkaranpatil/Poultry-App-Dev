import { useState, type ReactNode } from 'react';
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
import { SiteFooter, SiteHeader } from '@/app/shell/SiteShell';
import { useNewLook } from '@/app/theme/useNewLook';
import { FarmOptions, type ChangedFarm } from '@/components/start/result/FarmOptions';
import { CompareView, ExamplesView, NoPlanView } from '@/components/start/result/ResultViews';
import { useI18n } from '@/context/I18nContext';
import { guestFarmFromPlan, loadGuestFarm, numbersOnly, saveGuestFarm, type GuestFarm } from '@/lib/guestFarm';
import { singlePlanOf } from '@/lib/planConfig';
import { useStartPlan } from '@/lib/useStartPlan';
import type { PlanOption } from '@/types/plan';

/** The planner's answer to the setup questions: farms to choose from, each with its compromise, and the assistant to bargain with. */
export default function StartResult() {
  useNewLook();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { answers, request, status, retry, update } = useStartPlan();
  const [pending, setPending] = useState<GuestFarm | null>(null);
  const single = status.kind === 'done' ? singlePlanOf(status.data) : null;
  const gaveGoal = Boolean(request && answers && ((request.birds && !answers.birdsFromExample) || request.budgetInr || request.incomeMonthlyInr));
  const openFarm = () => navigate('/start/farm');

  /** The chosen farm becomes the guest farm; one the farmer has already worked on is only replaced if they say so. */
  const choose = (option: PlanOption, changed?: ChangedFarm) => {
    if (!single || !request) return;
    const asked = option.kind === 'asked';
    const planned = guestFarmFromPlan({
      plan: option.plan,
      goal: asked ? single.goal : { reached: true, limits: [] },
      // Only the farm the answers led to was measured against the goal.
      showGoal: asked && gaveGoal && !changed,
      request,
      loan: answers?.loan ?? null,
    });
    const next: GuestFarm = changed
      ? {
          ...planned,
          config: changed.config,
          assumptions: numbersOnly(changed.assumptions),
          edited: true,
          welcome: planned.welcome && { ...planned.welcome, birds: changed.figures.birds, shedCount: changed.config.shedCount, limits: [], land: null, showGoal: false },
        }
      : planned;
    if (loadGuestFarm()?.edited) {
      setPending(next);
      return;
    }
    saveGuestFarm(next);
    openFarm();
  };

  if (!answers || !request) return <Navigate to="/start" replace />;

  let body: ReactNode = null;
  if (status.kind === 'loading') {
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
  } else if (single) {
    body = <FarmOptions options={single.options} land={request.land} onOpen={choose} />;
  } else {
    const data = status.data;
    if (data.kind === 'examples') body = <ExamplesView examples={data.examples} onPick={(birds) => update({ birds: String(birds), birdsFromExample: true })} />;
    else if (data.kind === 'compare') body = <CompareView withLoan={data.withLoan} withoutLoan={data.withoutLoan} onUse={(loan) => update({ loan })} />;
    else if (data.kind === 'none') body = <NoPlanView limits={data.limits} onSmallest={(birds) => update({ birds: String(birds), budget: '', loan: null, birdsFromExample: true })} />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-8 lg:pt-14">
        <h1 className="display-text font-display text-heading-45 font-extrabold leading-tight sm:text-heading-52">{t(single ? 'choose.title' : 'start.result.title')}</h1>
        {single ? <p className="mt-3 max-w-2xl text-copy-18 text-muted-foreground">{t('choose.hint')}</p> : null}
        <div className="mt-8 lg:mt-12">{body}</div>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button type="button" variant="outline" size="lg" onClick={() => navigate('/start')}>
            <ArrowLeft />
            {t('start.result.change')}
          </Button>
          {single && loadGuestFarm() ? (
            <Button type="button" variant="ghost" size="lg" onClick={openFarm}>
              {t('choose.keepOld')}
            </Button>
          ) : null}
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
