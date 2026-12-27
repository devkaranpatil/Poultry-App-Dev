import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { FarmBoard } from '@/components/start/FarmBoard';
import { rupees } from '@/components/assistant/words';
import { StartGuide } from '@/components/guide/StartGuide';
import { BirdStep, GoalsStep, LandStep, LoanStep, PlaceStep } from '@/components/start/steps';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { getChoice, voiceChoice } from '@/lib/guideVoice';
import { readAnswer, type AskId } from '@/lib/spokenAnswers';
import { EMPTY_ANSWERS, canLeave, goalErrors, landErrors, loadStartAnswers, saveStartAnswers, stepsFor, type StartAnswers, type StepId, westernDigits } from '@/lib/startAnswers';

type Translate = ReturnType<typeof useI18n>['t'];

const digitsOf = (typed: string) => westernDigits(typed).replace(/[,\s]/g, '');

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

/** The setup questions: the guide leads, one at a time, answered by tapping, talking or typing, while the farm fills in beside. */
export default function Start() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<StartAnswers>(() => loadStartAnswers() ?? EMPTY_ANSWERS);
  const [index, setIndex] = useState(0);
  const [tried, setTried] = useState(false);
  // The state was just given, so the guide asks for the district alone.
  const [stateGiven, setStateGiven] = useState(false);

  useEffect(() => {
    saveStartAnswers(answers);
  }, [answers]);

  const steps = stepsFor(answers);
  const safeIndex = Math.min(index, steps.length - 1);
  const step = steps[safeIndex];
  const last = safeIndex === steps.length - 1;
  const housing = step === 'bird' && answers.goal === 'eggs' && !answers.layerHousing;
  const ask: AskId = housing ? 'housing' : step;

  const { person } = voiceChoice.use() ?? getChoice();
  // What the guide says before the question: a greeting at first, then the answer just heard.
  const [lead, setLead] = useState(() => t('guide.iAm', { name: t(`guide.${getChoice().person}`) }));
  const [turn, setTurn] = useState(0);
  const say = (text: string) => {
    setLead(text);
    setTurn((n) => n + 1);
  };
  // Another guide says hello in their own name.
  const greeted = useRef(person);
  useEffect(() => {
    if (greeted.current === person) return;
    greeted.current = person;
    setLead(t('guide.iAm', { name: t(`guide.${person}`) }));
  }, [person, t]);

  const go = (to: number, text = '') => {
    setTried(false);
    setStateGiven(false);
    setIndex(to);
    say(text);
  };

  const finish = (final: StartAnswers) => {
    saveStartAnswers(final);
    navigate('/start/result');
  };

  const change = (patch: Partial<StartAnswers>) => {
    setAnswers((current) => ({ ...current, ...patch }));
    if (patch.state) {
      setStateGiven(true);
      say(t('guide.got', { what: patch.state }));
    }
  };

  const goNext = () => {
    if (!canLeave(step, answers)) return setTried(true);
    if (last) return finish(answers);
    // Answers given by hand are said back too.
    const { birds, budget, income, district } = answers;
    const got = inWords(step === 'place' ? { district } : step === 'goals' ? { birds: digitsOf(birds), budget: digitsOf(budget), income: digitsOf(income) } : {}, t);
    return go(safeIndex + 1, got ? t('guide.got', { what: got }) : '');
  };

  const goBack = () => {
    // From cages or floor, back to which bird.
    if (housing) {
      setAnswers({ ...answers, goal: null });
      return say('');
    }
    return go(Math.max(0, safeIndex - 1));
  };

  const showExamples = () => {
    const cleared: StartAnswers = { ...answers, birds: '', budget: '', income: '', loan: null, birdsFromExample: false };
    setAnswers(cleared);
    // Without money there is no loan question.
    go(stepsFor(cleared).indexOf('land'));
  };

  /** An answer from a tap, the microphone or the keyboard: said back, and on to the next question once this one is complete. */
  const take = (patch: Partial<StartAnswers>) => {
    const next = { ...answers, ...patch };
    setAnswers(next);
    setTried(false);
    const got = t('guide.got', { what: inWords(patch, t) });
    if (!canLeave(step, next)) {
      if (step === 'place') setStateGiven(true);
      const wrong = step === 'land' ? landErrors(next) : step === 'goals' ? goalErrors(next) : {};
      return say(Object.keys(wrong).length > 0 ? t('guide.badNumber') : got);
    }
    const after = stepsFor(next);
    const at = after.indexOf(step) + 1;
    return at >= after.length ? finish(next) : go(at, got);
  };

  const heardAnswer = (said: string) => {
    const heard = readAnswer(ask, said, answers);
    if ('missed' in heard && heard.missed) return say(t('guide.missed'));
    if ('patch' in heard) return take(heard.patch);
    if (!('command' in heard)) return undefined;
    if (heard.command === 'back') return goBack();
    if (heard.command === 'repeat') return say('');
    if (heard.command === 'skip' && step === 'land') return finish({ ...answers, landSkipped: true });
    if (heard.command === 'skip' && step === 'goals') return showExamples();
    return canLeave(step, answers) ? goNext() : say(t('start.error.choose'));
  };
  const latest = useRef(heardAnswer);
  latest.current = heardAnswer;
  const onAnswer = useCallback((said: string) => void latest.current(said), []);

  const screens: Record<StepId, JSX.Element> = {
    place: <PlaceStep answers={answers} onChange={change} />,
    bird: <BirdStep answers={answers} housing={housing} onPick={take} />,
    goals: <GoalsStep answers={answers} onChange={change} />,
    loan: <LoanStep answers={answers} onPick={take} />,
    land: <LandStep answers={answers} onChange={change} />,
  };
  // A tap answers these two, so Next is only there when they were answered before.
  const needsNext = (step !== 'bird' && step !== 'loan') || canLeave(step, answers);

  return (
    <div className="on-field min-h-dvh text-foreground">
      <main className="mx-auto flex min-h-dvh max-w-[96rem] flex-col gap-3 p-3 sm:p-4 lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-4">
        <StartGuide
          lead={lead}
          question={t(`guide.ask.${step === 'place' && stateGiven ? 'district' : ask}`)}
          turn={turn}
          index={safeIndex}
          total={steps.length}
          onBack={safeIndex > 0 || housing ? goBack : undefined}
          onAnswer={onAnswer}
        >
          {screens[step]}
          {/* Number fields show their own messages; this line covers the place. */}
          {tried && step === 'place' && !canLeave(step, answers) ? (
            <p role="alert" className="mt-4 text-copy-15 font-semibold text-destructive">
              {t('start.error.choose')}
            </p>
          ) : null}
          {needsNext ? (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button type="button" size="lg" className="min-w-40 rounded-full" onClick={goNext}>
                {t(last ? 'start.seeFarm' : 'start.next')}
                <ArrowRight />
              </Button>
              {step === 'goals' ? (
                <Button type="button" variant="ghost" size="lg" className="rounded-full" onClick={showExamples}>
                  {t('start.goals.examples')}
                </Button>
              ) : step === 'land' ? (
                <Button type="button" variant="ghost" size="lg" className="rounded-full" onClick={() => finish({ ...answers, landSkipped: true })}>
                  {t('start.land.skip')}
                </Button>
              ) : null}
            </div>
          ) : null}
        </StartGuide>
        <FarmBoard answers={answers} step={step} onGo={(to) => go(steps.indexOf(to))} />
      </main>
    </div>
  );
}
