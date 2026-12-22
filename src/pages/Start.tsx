import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { AnswersSoFar } from '@/components/start/AnswersSoFar';
import { WizardFrame } from '@/components/start/WizardFrame';
import { BirdStep, GoalsStep, LandStep, LoanStep, PlaceStep } from '@/components/start/steps';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import { EMPTY_ANSWERS, canLeave, loadStartAnswers, saveStartAnswers, stepsFor, type StartAnswers, type StepId } from '@/lib/startAnswers';

const QUESTION: Record<StepId, string> = {
  bird: 'start.bird.question',
  goals: 'start.goals.question',
  loan: 'start.loan.question',
  place: 'start.place.question',
  land: 'start.land.question',
};

/** The setup questions (spec section 3): one per screen, answers saved as the farmer goes, no account. */
export default function Start() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<StartAnswers>(() => loadStartAnswers() ?? EMPTY_ANSWERS);
  const [index, setIndex] = useState(0);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    saveStartAnswers(answers);
  }, [answers]);

  const steps = stepsFor(answers);
  const safeIndex = Math.min(index, steps.length - 1);
  const step = steps[safeIndex];
  const last = safeIndex === steps.length - 1;

  const change = (patch: Partial<StartAnswers>) => setAnswers((current) => ({ ...current, ...patch }));

  const finish = (final: StartAnswers) => {
    saveStartAnswers(final);
    navigate('/start/result');
  };

  const goNext = () => {
    if (!canLeave(step, answers)) {
      setTried(true);
      return;
    }
    setTried(false);
    if (last) finish(answers);
    else setIndex(safeIndex + 1);
  };

  const goBack = () => {
    setTried(false);
    setIndex(Math.max(0, safeIndex - 1));
  };

  // Number fields (goals and land) show their own messages; this line covers the choices.
  const blocked = tried && !canLeave(step, answers);
  const message = !blocked || step === 'land' || step === 'goals' ? null : t('start.error.choose');

  const screens: Record<StepId, JSX.Element> = {
    bird: <BirdStep answers={answers} onChange={change} />,
    goals: <GoalsStep answers={answers} onChange={change} />,
    loan: <LoanStep answers={answers} onChange={change} />,
    place: <PlaceStep answers={answers} onChange={change} />,
    land: <LandStep answers={answers} onChange={change} />,
  };

  let extra: JSX.Element | null = null;
  if (step === 'goals') {
    extra = (
      <Button
        type="button"
        variant="ghost"
        size="lg"
        onClick={() => {
          const cleared: StartAnswers = { ...answers, birds: '', budget: '', income: '', loan: null, birdsFromExample: false };
          setAnswers(cleared);
          setTried(false);
          // Without money there is no loan screen, so the next screen is Place.
          setIndex(stepsFor(cleared).indexOf('place'));
        }}
      >
        {t('start.goals.examples')}
      </Button>
    );
  } else if (step === 'land') {
    extra = (
      <Button type="button" variant="ghost" size="lg" onClick={() => finish({ ...answers, landSkipped: true })}>
        {t('start.land.skip')}
      </Button>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className={cn('mx-auto grid min-h-[calc(100svh-4rem)] max-w-6xl content-start gap-16 px-4 pb-24 pt-8 sm:px-6 lg:px-8 lg:pt-16', safeIndex > 0 && 'lg:grid-cols-[minmax(0,1fr)_18rem]')}>
        <WizardFrame
          index={safeIndex}
          total={steps.length}
          question={t(QUESTION[step])}
          message={message}
          onBack={safeIndex > 0 ? goBack : undefined}
          onNext={goNext}
          nextLabel={last ? t('start.seeFarm') : t('start.next')}
          extra={extra}
        >
          {screens[step]}
        </WizardFrame>
        <AnswersSoFar answers={answers} done={steps.slice(0, safeIndex)} />
      </main>
      <SiteFooter />
    </div>
  );
}
