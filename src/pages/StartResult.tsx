import { useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, FolderOpen, RotateCcw, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/system/Display';
import { AuthModal } from '@/components/auth/AuthModal';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { PlanCards } from '@/components/start/result/PlanCards';
import { CompareView, ExamplesView, NoPlanView } from '@/components/start/result/ResultViews';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { handOffToWorkspace, planToFarmConfig } from '@/lib/planConfig';
import { useStartPlan } from '@/lib/useStartPlan';

/** "Your suggested farm" (spec section 5): the planner's answer to the setup questions. */
export default function StartResult() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { answers, request, status, retry, update } = useStartPlan();
  const { isAuthenticated } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const singlePlan = status.kind === 'done' && status.data.kind === 'plan' ? status.data.plan : null;

  const saveToAccount = () => {
    if (!singlePlan) return;
    handOffToWorkspace(planToFarmConfig(singlePlan.config));
    if (isAuthenticated) navigate('/visualizer');
    else setAuthOpen(true);
  };

  if (!answers || !request) return <Navigate to="/start" replace />;

  const gaveGoal = Boolean((request.birds && !answers.birdsFromExample) || request.budgetInr || request.incomeMonthlyInr);

  let body: ReactNode;
  if (status.kind === 'loading') {
    body = (
      <div className="grid gap-5 md:grid-cols-2" aria-busy="true" aria-label={t('start.result.loading')}>
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
      </div>
    );
  } else if (status.kind === 'error') {
    body = status.invalid ? (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        <p className="text-[15px] font-semibold text-destructive">{t('start.result.invalid')}</p>
      </div>
    ) : (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        <p className="text-[15px] font-semibold text-destructive">{t('start.result.error')}</p>
        <Button type="button" className="mt-3" onClick={retry}>
          <RotateCcw />
          {t('start.result.retry')}
        </Button>
      </div>
    );
  } else {
    const data = status.data;
    if (data.kind === 'compare' && data.withLoan.kind === 'plan' && data.withLoan.plan.housingSystem === 'backyard') {
      body = <PlanCards plan={data.withLoan.plan} goal={data.withLoan.goal} showGoal={gaveGoal} />;
    } else if (data.kind === 'plan') body = <PlanCards plan={data.plan} goal={data.goal} showGoal={gaveGoal} />;
    else if (data.kind === 'examples') body = <ExamplesView examples={data.examples} onPick={(birds) => update({ birds: String(birds), birdsFromExample: true })} />;
    else if (data.kind === 'compare') body = <CompareView withLoan={data.withLoan} withoutLoan={data.withoutLoan} onUse={(loan) => update({ loan })} />;
    else body = <NoPlanView limits={data.limits} onSmallest={(birds) => update({ birds: String(birds), budget: '', loan: null, birdsFromExample: true })} />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 lg:pt-14">
        <PageHeader title={t('start.result.title')} />
        <div className="mt-8">{body}</div>
        <div className="mt-8 flex flex-wrap gap-3">
          {singlePlan && (
            <>
              <Button asChild size="lg">
                <Link to="/start/farm">
                  <FolderOpen />
                  {t('start.result.openFarm')}
                </Link>
              </Button>
              <Button type="button" variant="outline" size="lg" onClick={saveToAccount}>
                <Save />
                {t('start.result.save')}
              </Button>
            </>
          )}
          <Button type="button" variant="outline" size="lg" onClick={() => navigate('/start')}>
            <ArrowLeft />
            {t('start.result.change')}
          </Button>
        </div>
        <AuthModal open={authOpen} mode={authMode} onOpenChange={setAuthOpen} onModeChange={setAuthMode} redirectTo="/visualizer" />
      </main>
      <SiteFooter />
    </div>
  );
}
