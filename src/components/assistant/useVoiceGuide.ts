import { useCallback, useEffect, useRef, useState } from 'react';
import { landKey } from '@/lib/houseRules';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { toErrorKey, type AiAssistant } from '@/hooks/useAiAssistant';
import type { FarmUndo } from '@/hooks/useFarmHistory';
import { useSpeechOutput } from '@/hooks/useSpeechOutput';
import { getSound } from '@/lib/guideVoice';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import type { LoanTerms } from '@/lib/loan';
import type { FarmAction } from '@/lib/farmActions';
import { isOfflineFailure } from '@/lib/savedResults';
import { isPlainNo, readFarmOrder, readReply, tidy } from '@/lib/spokenAnswers';
import { AiRequestError, readOrderWithAi } from '@/services/ai.service';
import { bargainFarm, sayToFarm, type BargainNote, type BargainProposal, type FarmFact, type FarmTalk, type SayAnswer, type ServerQuestion } from '@/services/calculation.service';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { FarmFigures, PlanLand, SectionId } from '@/types/plan';
import { missingText } from './landCostText';
import { areaText, factsSaid, landSaidIn, unitFor, unitOf, type LandSaid, type LandUnit } from './landText';
import { changeText, lossText, misfitText, moneyText, questionText, tightText, type Money } from './orderText';
import { choiceSaid, isQuestion, readMove, readOwnAnswer, tryOrder, type FarmHands, type GuideCommand, type OpenQuestion } from './orders';
import { leadText, proposalText } from './words';

/** A farm the guide can change, with everything needed to put it back. */
export interface GuideFarm {
  config: FarmConfig;
  assumptions: PoultryAssumptions | Record<string, never>;
  loanTerms?: LoanTerms;
  /** Which farm this is, where there are several to talk about; an offer only changes that one. */
  key?: string;
  /** Its figures, when the guide worked them out. */
  figures?: FarmFigures;
}

/** Farms worked out for what the farmer asked, shown one at a time. */
interface Offer {
  note: BargainNote | null;
  now: FarmFigures;
  farms: BargainProposal[];
  at: number;
  /** The farm it was worked out for: once that changes, the offer is gone. */
  base: string;
  /** A bigger farm of the same birds would only lose more. */
  moreLoses?: boolean;
  /** What was found about the land the farms were worked out for. */
  facts?: FarmFact[];
}

export const GUIDE = 'guide';

/** Questions on the way to a goal: their answers narrow the search, they do not change the farm. */
const TALK_QUESTIONS = new Set(['budget', 'land', 'what-wrong']);

/** An answer without what only the eye needs: source numbers and Markdown. */
export const forVoice = (text: string) => text.replace(/\[\d+(?:,\s*\d+)*\]/g, '').replace(/[*_#`>|]+/g, ' ').replace(/^\s*-\s+/gm, '').replace(/[ \t]{2,}/g, ' ').trim();

/** Words with a number or a measure of ground in them, which may be meant to put an offer right. */
const NAMES_AN_AMOUNT = /\d|acre|gunth|ekar|ekad|hectare|एकर|एकड|एक\u095c|गुंठ|हेक्ट/;
/** What of the land is in the farm's year. */
const groundMoney = ({ config: { land } }: { config: FarmConfig }) =>
  JSON.stringify([land?.manureToCropsPct ?? 0, land?.parts?.map((part) => (part.kind === 'lease' ? (part.rentInrPerYear ?? 0) : 0)).filter(Boolean) ?? [], land?.uses?.map((use) => use.profitInrPerYear ?? 0).filter(Boolean) ?? []]);

const baseOf = (farm: Omit<GuideFarm, 'figures' | 'loanTerms'> | null) => (farm ? JSON.stringify([farm.key, farm.config, farm.assumptions]) : '');

/**
 * The voice guide's mind: one thing said at a time, never a list of messages. A clear order ("two metres longer") is
 * carried out at once where the page gives it `hands`, and can be undone; words that fit two readings, or a value the
 * farm cannot take, become a question. A goal ("more profit") becomes farms shown one by one on the page itself
 * (`onPreview`), and nothing changes until the farmer says yes. Anything else goes to the advisor. On a page without a
 * farm (`farm` null) everything does.
 */
export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, onCommand, section, ai, canAskAdvisor }: {
  farm: GuideFarm | null;
  hands?: FarmHands;
  land?: PlanLand | null;
  onTake?: (next: GuideFarm) => void;
  /** The farm's own undo, where the page has one: "undo" then takes back the last change, whoever made it. */
  history?: Pick<FarmUndo, 'canUndo' | 'back' | 'undo'>;
  /** The farm to show in place of the farmer's own while it is offered; null puts their own back. */
  onPreview?: (config: FarmConfig | null) => void;
  /** What the page itself can do ("show me the water"); true when it did, or what it still has to do. */
  onCommand?: (said: string) => boolean | GuideCommand;
  /** The part of the farm on the screen, which a question is probably about. */
  section?: SectionId;
  ai: AiAssistant;
  canAskAdvisor: boolean;
}) {
  const { t, language } = useI18n();
  const { isAuthenticated, token } = useAuth();
  const voice = useSpeechOutput(language);
  const { speak, stop } = voice;
  const [said, setSaid] = useState('');
  /** What is read aloud of it, where that is less than what is written. */
  const [aloud, setAloud] = useState('');
  const [heard, setHeard] = useState('');
  const [working, setWorking] = useState(false);
  const [offered, setOffered] = useState<Offer | null>(null);
  const [question, setQuestion] = useState<{ base: string; asked: OpenQuestion } | null>(null);
  /** The goal and its limits, for as long as it is about this farm. In memory only, so a reload clears it. */
  const [talk, setTalk] = useState<{ key?: string; so: FarmTalk } | null>(null);
  /** A change just made, whose new figures are still being worked out. */
  const [awaited, setAwaited] = useState<{ base: string; text: string; aloud: string; before: Money | null; missing: string } | null>(null);
  const [before, setBefore] = useState<GuideFarm | null>(null);
  /** Where the advisor's answer to the last question is in its list. */
  const [answerAt, setAnswerAt] = useState<number | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  /** Words said after an offer of land are on their way and may put it right: it can no longer be taken as it was. */
  const correcting = useRef(false);

  const base = baseOf(farm);
  // Land set on the farm since a talk named its own (by an order, a tap, a farm taken or an undo) is newer than that.
  const ground = landKey(farm?.config.land);
  useEffect(() => {
    setTalk((held) => (held?.so.land ? { ...held, so: { ...held.so, land: undefined } } : held));
  }, [ground]);
  const offer = offered?.base === base ? offered : null;
  const asked = question?.base === base ? question.asked : null;
  const talked = farm && talk && talk.key === farm.key ? talk.so : null;
  const shown = offer?.farms[offer.at] ?? null;
  const undoable = farm && before && before.key === farm.key ? before : null;
  // The button is for the guide's own change: gone once something else is the last step.
  const back = history?.back;
  const isLast = !history || (undoable !== null && back?.config === undoable.config && back?.assumptions === undoable.assumptions && back?.loanTerms === undoable.loanTerms);
  const canUndo = history ? history.canUndo : undoable !== null;
  const answer = answerAt === null ? null : (ai.messages[answerAt] ?? null);

  // The farm offered is the farm on the screen.
  const preview = useRef(onPreview);
  preview.current = onPreview;
  useEffect(() => {
    preview.current?.(shown ? normalizeFarmConfig(shown.config) : null);
  }, [shown]);
  useEffect(() => () => preview.current?.(null), []);

  /** While the farmer talks, the guide only writes: its voice would be heard as an order. */
  const listening = useRef(false);
  const onListening = useCallback((now: boolean) => void (listening.current = now), []);
  const tell = (text: string, spoken = text) => {
    setSaid(text);
    setAloud(spoken);
    if (getSound() && !listening.current) speak(GUIDE, spoken);
  };

  const ask = (next: OpenQuestion) => {
    setOffered(null);
    setQuestion({ base, asked: next });
    tell(next.text, next.aloud);
  };

  // The figures of a change are told once the calculator has them: together with the change, so it is said in one go.
  const money = hands?.money ?? null;
  const failed = hands?.failed === true;
  useEffect(() => {
    if (!awaited) return;
    if (awaited.base !== base) return setAwaited(null);
    if (!money && !failed) return;
    setAwaited(null);
    // Where the facts said it already, it is not said again.
    const missing = awaited.text.includes(awaited.missing) ? '' : awaited.missing;
    const after = money ? [moneyText(awaited.before, money, t), missing].filter(Boolean).join(' ') : t('order.noFigures');
    tell(`${awaited.text} ${after}`, `${awaited.aloud} ${after}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the figures are there
  }, [awaited, base, money, failed]);

  // The unit the farmer named stays with that land: after a yes, and in the next questions about it.
  const landSaid = useRef<LandSaid | null>(null);
  const factsIn = (facts: FarmFact[] | undefined, after = '') => {
    landSaid.current = landSaidIn(facts) ?? landSaid.current;
    return factsSaid(facts, t, after, landSaid.current);
  };

  const show = (next: Offer, first: boolean) => {
    setQuestion(null);
    setOffered(next);
    const farmText = proposalText(next.farms[next.at], next.now, t, (sqm) => areaText(sqm, t, unitOf(next.facts, landSaid.current)));
    const how = first ? t(next.farms.length > 1 ? 'voice.choose' : 'voice.chooseOne') : '';
    // Beside an offer only two lines are in sight, so the warning takes the place of the usual opening.
    const loses = next.moreLoses ? t('assist.moreLoses') : '';
    const found = next.facts ? factsIn(next.facts) : null;
    const lead = found ? [loses, found.aloud].filter(Boolean).join(' ') : next.moreLoses && !next.note ? loses : leadText(next.note, next.farms.length, t);
    // Beside each farm's profit, what is not counted in it; the first farm's facts may have said it.
    const missing = first && next.facts?.some((each) => each.id === 'cost-uncounted') ? '' : missingText(farm?.config.land, t);
    // A farm to take that has less of a lease, a purchase or a use says which, before the yes.
    const gone = farm ? lossText(farm.config, normalizeFarmConfig(next.farms[next.at].config), t, unitOf(next.facts, landSaid.current)) : '';
    const spoken = [first ? lead : '', farmText, gone, missing, how].filter(Boolean).join(' ');
    const shownOnly = first && found ? found.text.slice(found.aloud.length).trim() : '';
    tell([spoken, shownOnly].filter(Boolean).join(' '), spoken);
  };
  const turn = (by: 1 | -1) => offer && show({ ...offer, at: (offer.at + by + offer.farms.length) % offer.farms.length }, false);

  const take = () => {
    if (!farm || !shown) return;
    setBefore(farm);
    setOffered(null);
    onTake?.({ key: farm.key, config: normalizeFarmConfig(shown.config), assumptions: shown.assumptions, figures: shown.figures });
    tell(t('assist.applied'));
  };
  const keep = () => {
    setOffered(null);
    tell(t('voice.kept'));
  };
  /** Carries out an order at once, or asks what has to be known first. `found` is said after what was done. */
  const carryOut = (actions: FarmAction[], found: { text: string; aloud: string; unit?: LandUnit } = { text: '', aloud: '' }) => {
    if (!farm || !hands) return;
    setQuestion(null);
    setOffered(null);
    if (actions.length === 0) return tell(t('voice.kept'));
    const tried = tryOrder(hands.farm, actions, t);
    if ('question' in tried) return ask(tried.question);
    const unit = found.unit ?? unitFor(tried.farm.config.land?.areaSqm, landSaid.current);
    const changed = changeText(hands.farm, tried.farm, t, false, unit);
    if (!changed) return tell(found.text || t('order.already'), found.aloud || t('order.already'));
    const misfit = misfitText(hands.farm, tried.farm, t, found.text);
    const tight = tightText(hands.farm, tried.farm, t);
    const text = [changed, tight, misfit, found.text].filter(Boolean).join(' ');
    const spoken = [changeText(hands.farm, tried.farm, t, true, unit), tight, misfit, found.aloud].filter(Boolean).join(' ');
    hands.act(actions);
    setBefore(farm);
    const next = baseOf({ key: farm.key, config: tried.farm.config, assumptions: tried.farm.assumptions });
    // Loan terms do not change what the farm costs or makes, nor does the land unless its rent, its crops' profit or
    // its manure does.
    if (next === base || (actions.every((each) => each.action.startsWith('land') || each.action === 'manureToCrops') && groundMoney(hands.farm) === groundMoney(tried.farm))) return tell(text, spoken);
    stop();
    setSaid(text);
    setAloud(spoken);
    setAwaited({ base: next, text, aloud: spoken, before: hands.money, missing: missingText(tried.farm.config.land, t) });
  };
  const undo = () => {
    if (!canUndo) return;
    setBefore(null);
    setQuestion(null);
    setOffered(null);
    if (history) history.undo();
    else if (undoable) onTake?.(undoable);
    tell(t('assist.undone'));
  };

  // The advisor's answer is read once it is whole. A farm it worked out is offered like any other.
  const writing = useRef(false);
  useEffect(() => {
    const finished = writing.current && !ai.chatStreaming;
    writing.current = ai.chatStreaming;
    if (!finished || answerAt === null) return;
    const message = ai.messages[answerAt];
    if (!message?.content) {
      if (ai.chatError) tell(t(ai.chatError));
      return;
    }
    const scenario = message.scenario;
    if (farm && scenario?.design && scenario.baseline && scenario.scenario) {
      const { design } = scenario;
      setOffered({
        note: null,
        now: scenario.baseline,
        farms: [{ kind: 'asked', changes: [], config: normalizeFarmConfig(design.config as Partial<FarmConfig>), assumptions: design.assumptions as unknown as PoultryAssumptions, figures: scenario.scenario, land: null }],
        at: 0,
        base,
      });
      // It was not found for the goal of the talk before it, but it can be bargained over.
      setTalk({ key: farm.key, so: { goal: 'none', without: talked?.without ?? [], skipped: talked?.skipped ?? [], budgetInr: talked?.budgetInr, land: talked?.land } });
    }
    tell(forVoice(message.content));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the writing ends
  }, [ai.chatStreaming]);

  const busy = working || ai.chatStreaming;

  // What is true when an answer arrives, not when it was asked for.
  const whole = `${base}${JSON.stringify(farm?.loanTerms ?? null)}`;
  const latest = useRef({ whole, carryOut, ask, tell });
  latest.current = { whole, carryOut, ask, tell };

  const askAdvisor = (wish: string) => {
    setOffered(null);
    // The advisor adds the question and then its answer to its own list.
    setAnswerAt(ai.messages.length + 1);
    void ai.sendChat(wish, section);
  };

  /** Words the rules cannot read: a place in another script, then the AI, then the advisor. */
  const readFurther = async (wish: string, signal: AbortSignal): Promise<FarmAction[] | null> => {
    if (!hands) return null;
    const move = readMove(wish, hands.farm.config.state);
    if (move || !canAskAdvisor || !token || isQuestion(wish)) return move;
    return readOrderWithAi(token, wish, signal);
  };

  /** What the words mean for the farm: on a page without hands, only goals are read. */
  const understand = async (wish: string, open: OpenQuestion | null, signal: AbortSignal): Promise<SayAnswer> => {
    if (!farm) return { kind: 'unclear' };
    const about = { config: farm.config, assumptions: farm.assumptions, land };
    if (hands) {
      const so = talked && { ...talked, shown: shown ? { birds: shown.figures.birds, costInr: shown.figures.financedCostInr } : undefined };
      return sayToFarm(wish, { ...about, loanTerms: farm.loanTerms, question: open?.local ? (open.correct ?? null) : open, talk: so }, signal);
    }
    const found = await bargainFarm(wish, about, signal);
    return found.kind === 'answer' ? { ...found, kind: 'offer' } : found;
  };

  /** Does what the page takes on itself; a newer order stops it. */
  const run = async (command: GuideCommand) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setQuestion(null);
    setOffered(null);
    setWorking(true);
    try {
      await command({ tell: (text) => latest.current.tell(text), ask: (next) => latest.current.ask(next), signal });
    } catch {
      if (!signal.aborted) latest.current.tell(t('assist.failed'));
    } finally {
      if (!signal.aborted) setWorking(false);
    }
  };

  const send = async (text: string, open: OpenQuestion | null = asked) => {
    const typed = text.trim().slice(0, 500);
    // Answers the server reads: those of a talk about a goal, and of a question about the farmer's own words.
    const talking = open !== null && TALK_QUESTIONS.has(open.id);
    const narrows = talking || open?.words !== undefined;
    // The server knows these answers by their id, which is the same in every language.
    const wish = (narrows && choiceSaid(open, typed)?.id) || typed;
    // While the advisor writes, its own button stops it.
    if (!wish || ai.chatStreaming) return;
    // A yes meant for the offer being put right waits for it: the words are not sent, and nothing is stopped.
    if (correcting.current && readReply(wish) === 'yes') return;
    // A new wish takes the place of one still being worked out.
    request.current?.abort();
    setWorking(false);
    setAwaited(null);
    stop();
    // What was heard is complete.
    listening.current = false;
    setHeard(typed);
    const reply = readReply(wish);
    const wasCorrecting = correcting.current;
    correcting.current = false;
    if (offer && reply === 'yes') return take();
    if (offer && reply === 'next') return void turn(1);
    if (offer && reply === 'back') return void turn(-1);
    if (offer && reply === 'no') return keep();
    // Undo with an offer or a question about land open takes that back, and leaves the change made before it.
    if (reply === 'undo' && (offer || wasCorrecting || open?.id === 'land-offer' || open?.id.startsWith('land-cost-'))) return offer ? keep() : carryOut([]);
    if (canUndo && reply === 'undo') return undo();
    setAnswerAt(null);
    if (hands) {
      const read = open && !narrows && (choiceSaid(open, wish) ?? open.read?.(wish));
      if (read) return answerWith(read);
      // "No" to "how much money do you have?" is an answer to it.
      if (open && reply === 'no' && (!talking || open.id === 'what-wrong' || !isPlainNo(wish))) return carryOut([]);
      const own = open?.local ? readOwnAnswer(open, wish) : null;
      if (own) return carryOut(own);
      if (reply === 'undo') return tell(t('order.nothingToUndo'));
      const order = readFarmOrder(wish);
      if (order === 'save') return tell(hands.saveText);
      if (order === 'redo') {
        setOffered(null);
        return tell(t(hands.redo() ? 'order.redone' : 'order.nothingToRedo'));
      }
      if (order === 'start-over') {
        setOffered(null);
        setQuestion(null);
        setTalk(null);
        return tell(t('order.startedOver'));
      }
    }
    const command = onCommand?.(wish);
    if (typeof command === 'function') return run(command);
    if (command) {
      setQuestion(null);
      return setOffered(null);
    }
    setWorking(true);
    if (open?.id === 'land-offer') {
      correcting.current = true;
      setQuestion(null);
    }
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    /** Whether an answer still belongs to the farm on the screen. */
    const isCurrent = () => {
      if (latest.current.whole === whole) return true;
      tell(t('order.movedOn'));
      return false;
    };
    try {
      const found = await understand(wish, open, signal);
      if (signal.aborted) return;
      if (found.kind !== 'unclear') {
        if (!isCurrent()) return;
        if (found.talk) setTalk({ key: farm?.key, so: found.talk });
        if (found.kind === 'do') latest.current.carryOut(found.actions, factsIn(found.facts));
        else if (found.kind === 'ask') ask(questionText(found.question, t, farm?.config));
        else if (found.kind === 'tell') answerQuestion(found.facts, found.offer, found.correct);
        else if (found.proposals.length > 0) show({ note: found.note, now: found.now, farms: found.proposals, at: 0, base, moreLoses: found.moreLoses, facts: found.facts }, true);
        else {
          // With nothing left the farm on offer stays, to try another word on.
          if (found.note !== 'nothing-left') setOffered(null);
          setQuestion(null);
          tell([t(`assist.note.${found.note ?? 'nothing-better'}`), found.moreLoses ? t('assist.moreLoses') : ''].filter(Boolean).join(' '));
        }
        return;
      }
      setQuestion(null);
      const actions = await readFurther(wish, signal);
      if (signal.aborted) return;
      if (actions) {
        if (isCurrent()) latest.current.carryOut(actions);
      } else if (canAskAdvisor) askAdvisor(wish);
      // What was to be put right and was not understood must not stay to be taken with a yes. Other words that are no
      // answer do not lose what was offered: it is asked again.
      else if (open?.correct || (open?.id === 'land-offer' && NAMES_AN_AMOUNT.test(tidy(wish)))) tell(t('land.offer.dropped'));
      else if (open?.id === 'land-offer') ask({ ...open, text: t('land.offer.again'), aloud: undefined });
      else tell(t(!farm ? 'guide.noAdvisor' : isAuthenticated ? 'assist.unclearSignedIn' : 'assist.unclear'));
    } catch (err) {
      if (signal.aborted) return;
      const failed = hands && err instanceof AiRequestError ? `${t(toErrorKey(err))} ${t('order.aiLater')}` : t(hands && isOfflineFailure(err) ? 'order.offline' : 'assist.failed');
      tell(open?.id === 'land-offer' ? `${failed} ${t('land.offer.gone')}` : failed);
    } finally {
      if (!signal.aborted) {
        correcting.current = false;
        setWorking(false);
      }
    }
  };

  /** A question answered with facts: nothing changes unless the farmer then says yes to what is offered. */
  const answerQuestion = (facts: FarmFact[], offered_: FarmAction[] | undefined, correct?: ServerQuestion) => {
    setOffered(null);
    if (!offered_?.length) {
      setQuestion(null);
      const { text, aloud: spoken } = factsIn(facts);
      return tell(text, spoken);
    }
    // What a yes would drop or cut is named before it.
    const tried = hands && tryOrder(hands.farm, offered_, t);
    const gone = hands && tried && 'farm' in tried ? lossText(hands.farm.config, tried.farm.config, t, unitFor(hands.farm.config.land?.areaSqm, landSaidIn(facts) ?? landSaid.current)) : '';
    const found = factsIn(facts, [gone, t('land.offer.ask')].filter(Boolean).join(' '));
    ask({
      id: 'land-offer',
      local: true,
      correct,
      ...found,
      choices: [
        { id: 'yes', label: t('land.offer.yes'), actions: offered_ },
        { id: 'no', label: t('order.leaveIt'), actions: [] },
      ],
    });
  };

  /** An answer that was tapped instead of said. */
  const answerWith = (choice: OpenQuestion['choices'][number]) => {
    // The other bird is worked out by the server; the word is the same in every language.
    if (choice.id === 'compare') return void send('compare');
    if (asked && (TALK_QUESTIONS.has(asked.id) || asked.words !== undefined)) return void send(choice.label);
    request.current?.abort();
    setWorking(false);
    setAwaited(null);
    stop();
    setHeard(choice.label);
    if (choice.run) return void run(choice.run);
    carryOut(choice.actions);
  };

  return {
    voice, said, aloud, heard, busy, tell, send, onListening,
    offer, shown, next: () => turn(1), take, keep,
    question: asked, answerWith,
    undo: undoable && isLast && !offer && !asked ? undo : null,
    answer, answering: ai.chatStreaming, closeAnswer: () => setAnswerAt(null),
    stopAnswer: ai.stopChat,
    rate: (vote: Parameters<AiAssistant['rateAnswer']>[1]) => answerAt !== null && void ai.rateAnswer(answerAt, vote),
  };
}

export type VoiceGuide = ReturnType<typeof useVoiceGuide>;
