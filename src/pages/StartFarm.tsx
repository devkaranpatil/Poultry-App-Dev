import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ChevronRight, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/system/Display';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { AskAiSection } from '@/components/farm/sections/AskAiSection';
import { SectionPage } from '@/components/farm/sections/SectionPage';
import { SECTION_ORDER, headline, isSectionId, sectionTitleKey } from '@/components/farm/sections/sectionContent';
import { AuthModal } from '@/components/auth/AuthModal';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { handOffToWorkspace, planToFarmConfig, singlePlanOf } from '@/lib/planConfig';
import { useStartPlan } from '@/lib/useStartPlan';
import type { PlanSummary, SectionId } from '@/types/plan';

/** The farm home (spec section 6): one card per section with its headline figure. Unsaved: built from the answers. */
export default function StartFarm() {
  const { t } = useI18n();
  const { section } = useParams();
  const { answers, request, status, retry } = useStartPlan();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');

  if (!answers || !request) return <Navigate to="/start" replace />;
  const single = status.kind === 'done' ? singlePlanOf(status.data) : null;
  if (status.kind === 'done' && !single) return <Navigate to="/start/result" replace />;
  // Refused answers: the result page says so ("Some of your answers need checking") and offers to change them.
  if (status.kind === 'error' && status.invalid) return <Navigate to="/start/result" replace />;
  if (section !== undefined && !isSectionId(section)) return <Navigate to="/start/farm" replace />;

  let body: ReactNode = null;
  if (status.kind === 'loading') {
    body = (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        {SECTION_ORDER.map((id) => (
          <Skeleton key={id} className="h-28 rounded-card" />
        ))}
      </div>
    );
  } else if (status.kind === 'error') {
    body = (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        <p className="text-[15px] font-semibold text-destructive">{t('start.result.error')}</p>
        <Button type="button" className="mt-3" onClick={retry}>
          <RotateCcw />
          {t('start.result.retry')}
        </Button>
      </div>
    );
  } else if (single) {
    const current = single.plan;
    const customise = () => {
      handOffToWorkspace(planToFarmConfig(current.config));
      if (isAuthenticated) navigate('/visualizer');
      else setAuthOpen(true);
    };
    body = section === undefined ? <FarmHome plan={current} /> : <SectionPage plan={current} sectionId={section as SectionId} onCustomise={customise} askSlot={<AskAiSection plan={current} sectionId={section as SectionId} />} />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 lg:pt-14">
        {section === undefined && <PageHeader title={t('farm.title')} description={t('farm.subtitle')} />}
        <div className="mt-8">{body}</div>
        <AuthModal open={authOpen} mode={authMode} onOpenChange={setAuthOpen} onModeChange={setAuthMode} redirectTo="/visualizer" />
      </main>
      <SiteFooter />
    </div>
  );
}

function FarmHome({ plan }: { plan: PlanSummary }) {
  const { t } = useI18n();
  const byId = new Map(plan.sections.map((s) => [s.id, s]));
  return (
    <nav aria-label={t('farm.title')} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {SECTION_ORDER.map((id) => {
        const section = byId.get(id);
        if (!section) return null;
        return (
          <Link
            key={id}
            to={`/start/farm/${id}`}
            className="surface flex min-h-28 items-center justify-between gap-3 p-5 transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>
              <span className="block font-display text-lg font-extrabold">{t(sectionTitleKey(id))}</span>
              <span className="mt-1 block text-[15px] text-muted-foreground">{headline(section, t)}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          </Link>
        );
      })}
    </nav>
  );
}
