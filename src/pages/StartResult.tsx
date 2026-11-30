import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/system/Display';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { PlanCards } from '@/components/start/result/PlanCards';
import { CompareView, ExamplesView, NoPlanView } from '@/components/start/result/ResultViews';
import { useI18n } from '@/context/I18nContext';
import { loadStartAnswers, saveStartAnswers, toPlanRequest, type StartAnswers } from '@/lib/startAnswers';
import { planFarm } from '@/services/calculation.service';
import type { PlanResponse } from '@/types/plan';

type Status = { kind: 'loading' } | { kind: 'error' } | { kind: 'done'; data: PlanResponse };

/** "Your suggested farm" (spec section 5): the planner's answer to the setup questions. */
export default function StartResult() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<StartAnswers | null>(() => loadStartAnswers());
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const request = useMemo(() => (answers ? toPlanRequest(answers) : null), [answers]);
  const requestKey = request ? JSON.stringify(request) : null;

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    setStatus({ kind: 'loading' });
    planFarm(request, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setStatus({ kind: 'done', data });
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted && error.name !== 'AbortError') setStatus({ kind: 'error' });
      });
    return () => controller.abort();
    // requestKey stands for request: a new object with the same answers must not re-run the planner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, attempt]);

  if (!answers || !request) return <Navigate to="/start" replace />;

  const update = (patch: Partial<StartAnswers>) => {
    const next = { ...answers, ...patch };
    saveStartAnswers(next);
    setAnswers(next);
  };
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
    body = (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        <p className="text-[15px] font-semibold text-destructive">{t('start.result.error')}</p>
        <Button type="button" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
          <RotateCcw />
          {t('start.result.retry')}
        </Button>
      </div>
    );
  } else {
    const data = status.data;
    if (data.kind === 'plan') body = <PlanCards plan={data.plan} goal={data.goal} showGoal={gaveGoal} />;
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
        <Button type="button" variant="outline" size="lg" className="mt-8" onClick={() => navigate('/start')}>
          <ArrowLeft />
          {t('start.result.change')}
        </Button>
      </main>
      <SiteFooter />
    </div>
  );
}
