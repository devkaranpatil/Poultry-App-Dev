import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { SiteFooter, SiteHeader } from '@/app/shell/SiteShell';
import { AnswersSoFar } from '@/components/start/AnswersSoFar';
import { rupees } from '@/components/assistant/words';
import { StartGuide } from '@/components/guide/StartGuide';
import { WizardFrame } from '@/components/start/WizardFrame';
import { BirdStep, GoalsStep, LandStep, LoanStep, PlaceStep } from '@/components/start/steps';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { getChoice, voiceChoice } from '@/lib/guideVoice';
import { readAnswer, type AskId } from '@/lib/spokenAnswers';
import { cn } from '@/lib/utils';
import { EMPTY_ANSWERS, canLeave, goalErrors, landErrors, loadStartAnswers, saveStartAnswers, stepsFor, type StartAnswers, type StepId } from '@/lib/startAnswers';

const QUESTION: Record<StepId, string> = {
  bird: 'start.bird.question',
  goals: 'start.goals.question',
  loan: 'start.loan.question',
  place: 'start.place.question',
  land: 'start.land.question',
};

type Translate = ReturnType<typeof useI18n>['t'];

/** An answer said back, so a word heard wrongly is noticed: "5,000 birds, ₹10 lakh to invest". */
function inWords(patch: Partial<StartAnswers>, t: Translate): string {
  const said: string[] = [];
  if (patch.goal) said.push(t(`start.bird.${patch.goal}`));
  if (patch.layerHousing) said.push(t(`start.bird.${patch.layerHousing}`));
  if (patch.birds) said.push(t('guide.said.birds', { n: formatNumber(Number(patch.birds)) }));
  if (patch.budget) said.push(t('guide.said.budget', { amount: rupees(Number(patch.budget), t) }));
  if (patch.income) said.push(t('guide.said.income', { amount: rupees(Number(patch.income), t) }));
  if (patch.loan) said.push(t(`guide.said.loan.${patch.loan}`));
  if (patch.district) said.push(patch.district);
  else if (patch.state) said.push(patch.state);
  return said.join(', ');
}

/** The setup questions (spec section 3): one per screen, asked by the guide, answered by voice, typing or tapping. */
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

  const { person } = voiceChoice.use() ?? getChoice();
  // What the guide says before the question: a greeting at first, then the answer just heard. `only` leaves the question out.
  const [lead, setLead] = useState<{ text: string; only?: boolean }>(() => ({ text: t('guide.iAm', { name: t(`guide.${getChoice().person}`) }) }));
  const [turn, setTurn] = useState(0);
  const say = (text: string, only = false) => {
    setLead({ text, only });
    setTurn((n) => n + 1);
  };
  const ask: AskId = step === 'bird' && answers.goal === 'eggs' && !answers.layerHousing ? 'housing' : step;
  const line = lead.only ? lead.text : [lead.text, t(`guide.ask.${ask}`)].filter(Boolean).join(' ');
  // Another guide says hello in their own name.
  const greeted = useRef(person);
  useEffect(() => {
    if (greeted.current === person) return;
    greeted.current = person;
    setLead({ text: t('guide.iAm', { name: t(`guide.${person}`) }) });
  }, [person, t]);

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
    setLead({ text: '' });
    if (last) finish(answers);
    else setIndex(safeIndex + 1);
  };

  const goBack = () => {
    setTried(false);
    setLead({ text: '' });
    setIndex(Math.max(0, safeIndex - 1));
  };

  const showExamples = () => {
    const cleared: StartAnswers = { ...answers, birds: '', budget: '', income: '', loan: null, birdsFromExample: false };
    setAnswers(cleared);
    setTried(false);
    setLead({ text: '' });
    // Without money there is no loan screen, so the next screen is Place.
    setIndex(stepsFor(cleared).indexOf('place'));
  };

  const heardAnswer = (said: string) => {
    const heard = readAnswer(ask, said, answers);
    if ('missed' in heard && heard.missed) return say(t('guide.missed'));
    if ('command' in heard) {
      if (heard.command === 'back') return goBack();
      if (heard.command === 'repeat') return say('');
      if (heard.command === 'skip' && step === 'land') return finish({ ...answers, landSkipped: true });
      if (heard.command === 'skip' && step === 'goals') return showExamples();
      if (canLeave(step, answers)) return goNext();
      return say(t('start.error.choose'));
    }
    if (!('patch' in heard)) return undefined;
    const next = { ...answers, ...heard.patch };
    setAnswers(next);
    setTried(false);
    const got = inWords(heard.patch, t);
    if (!canLeave(step, next)) {
      if (step === 'place') return say(`${got}. ${t('guide.ask.district')}`, true);
      if (Object.keys(step === 'land' ? landErrors(next) : step === 'goals' ? goalErrors(next) : {}).length > 0) return say(t('guide.badNumber'));
      return say(got ? t('guide.got', { what: got }) : '');
    }
    const after = stepsFor(next);
    const at = after.indexOf(step) + 1;
    if (at >= after.length) return finish(next);
    setIndex(at);
    return say(t('guide.got', { what: got }));
  };
  const latest = useRef(heardAnswer);
  latest.current = heardAnswer;
  const onAnswer = useCallback((said: string) => void latest.current(said), []);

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
        onClick={showExamples}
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
      <main className={cn('mx-auto grid min-h-[calc(100svh-4rem)] max-w-6xl content-start gap-16 px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pt-8', safeIndex > 0 && 'lg:grid-cols-[minmax(0,1fr)_18rem]')}>
        <div className="min-w-0">
        <div className="mb-6 max-w-3xl">
          <StartGuide line={line} turn={turn} onAnswer={onAnswer} />
        </div>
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
        </div>
        <AnswersSoFar answers={answers} done={steps.slice(0, safeIndex)} />
      </main>
      <SiteFooter />
    </div>
  );
}
