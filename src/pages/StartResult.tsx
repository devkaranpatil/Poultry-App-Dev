import type { ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SiteFooter, SiteHeader } from '@/app/shell/SiteShell';
import { useNewLook } from '@/app/theme/useNewLook';
import { FarmOptions, type ChangedFarm } from '@/components/start/result/FarmOptions';
import { CompareView, ExamplesView, NoPlanView } from '@/components/start/result/ResultViews';
import { useI18n } from '@/context/I18nContext';
import { toast } from '@/components/ui/sonner';
import { useAuth } from '@/context/AuthContext';
import { pushLeftover } from '@/lib/farmSync';
import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { guestFarmFromPlan, loadGuestFarm, numbersOnly } from '@/lib/guestFarm';
import { singlePlanOf } from '@/lib/planConfig';
import { useStartPlan } from '@/lib/useStartPlan';
import type { PlanOption } from '@/types/plan';

/** The planner's answer to the setup questions: farms to choose from, each with its compromise, and the assistant to bargain with. */
export default function StartResult() {
  useNewLook();
  const { t } = useI18n();
  const navigate = useNavigate();
  const { token, user } = useAuth();
  const { answers, request, status, retry, update } = useStartPlan();
  const single = status.kind === 'done' ? singlePlanOf(status.data) : null;
  const gaveGoal = Boolean(request && answers && ((request.birds && !answers.birdsFromExample) || request.budgetInr || request.incomeMonthlyInr));

  /** The chosen farm opens as a new farm in the account; it saves itself, and no other farm is replaced. */
  const choose = async (option: PlanOption, changed?: ChangedFarm) => {
    if (!single || !request) return;
    // Changes to the farm open before this one that are only on this device would be lost with it.
    if (!(await pushLeftover(token, user?.id ?? null))) {
      toast.error(t('save.unsentFirst'));
      return;
    }
    const asked = option.kind === 'asked';
    const planned = guestFarmFromPlan({
      plan: option.plan,
      goal: asked ? single.goal : { reached: true, limits: [] },
      // Only the farm the answers led to was measured against the goal.
      showGoal: asked && gaveGoal && !changed,
      request,
      loan: answers?.loan ?? null,
    });
    const welcome = changed && planned.welcome
      ? { ...planned.welcome, birds: changed.figures.birds, shedCount: changed.config.shedCount, limits: [], land: null, showGoal: false }
      : planned.welcome;
    saveEstimateHandoff(
      // A farm changed on the result screen starts from the planner's answer, which does not hold the farmer's land.
      changed ? { ...changed.config, ...(planned.config.land ? { land: planned.config.land } : {}) } : planned.config,
      changed ? numbersOnly(changed.assumptions) : planned.assumptions,
      Date.now(),
      planned.loanSharePct,
      undefined,
      undefined,
      welcome ?? undefined
    );
    navigate('/farm');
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
  } else if (status.kind === 'done' && !single) {
    const data = status.data;
    if (data.kind === 'examples') body = <ExamplesView examples={data.examples} onPick={(birds) => update({ birds: String(birds), birdsFromExample: true })} />;
    else if (data.kind === 'compare') body = <CompareView withLoan={data.withLoan} withoutLoan={data.withoutLoan} onUse={(loan) => update({ loan })} />;
    else if (data.kind === 'none') body = <NoPlanView limits={data.limits} onSmallest={(birds) => update({ birds: String(birds), budget: '', loan: null, birdsFromExample: true })} />;
  }

  const change = (
    <Button type="button" variant="outline" size="lg" onClick={() => navigate('/start')}>
      <ArrowLeft />
      {t('start.result.change')}
    </Button>
  );

  // The farms take the whole screen: a stage, not a page to scroll.
  if (single)
    return (
      <div className="flex h-dvh flex-col bg-background text-foreground">
        <SiteHeader />
        <FarmOptions
          options={single.options}
          land={request.land}
          onOpen={choose}
          links={
            <>
              {change}
              {loadGuestFarm() ? (
                <Button type="button" variant="ghost" size="lg" onClick={() => navigate('/start/farm')}>
                  {t('choose.keepOld')}
                </Button>
              ) : null}
            </>
          }
        />
      </div>
    );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-8 lg:pt-14">
        <h1 className="display-text font-display text-heading-45 font-extrabold leading-tight sm:text-heading-52">{t('start.result.title')}</h1>
        <div className="mt-8 lg:mt-12">{body}</div>
        <div className="mt-8 flex flex-wrap gap-3">
          {change}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
