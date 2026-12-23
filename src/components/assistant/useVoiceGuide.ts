import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import type { AiAssistant } from '@/hooks/useAiAssistant';
import type { FarmUndo } from '@/hooks/useFarmHistory';
import { useSpeechOutput } from '@/hooks/useSpeechOutput';
import { getSound } from '@/lib/guideVoice';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import type { LoanTerms } from '@/lib/loan';
import { readReply } from '@/lib/spokenAnswers';
import { bargainFarm, type BargainNote, type BargainProposal } from '@/services/calculation.service';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { FarmFigures, PlanLand, SectionId } from '@/types/plan';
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
}

export const GUIDE = 'guide';

/** An answer without what only the eye needs: source numbers and Markdown. */
export const forVoice = (text: string) => text.replace(/\[\d+(?:,\s*\d+)*\]/g, '').replace(/[*_#`>|]+/g, ' ').replace(/^\s*-\s+/gm, '').replace(/[ \t]{2,}/g, ' ').trim();

const baseOf = (farm: GuideFarm | null) => (farm ? JSON.stringify([farm.key, farm.config, farm.assumptions]) : '');

/**
 * The voice guide's mind: one thing said at a time, never a list of messages. A wish it can read ("fewer birds, but
 * keep the profit") is worked out by the calculator into farms that are shown one by one on the page itself
 * (`onPreview`); "yes", "next", "no" and "undo" answer them. Nothing changes until the farmer says yes. Anything
 * else goes to the advisor. On a page without a farm (`farm` null) everything does.
 */
export function useVoiceGuide({ farm, land, onTake, history, onPreview, onCommand, section, ai, canAskAdvisor }: {
  farm: GuideFarm | null;
  land?: PlanLand | null;
  onTake?: (next: GuideFarm) => void;
  /** The farm's own undo, where the page has one: "undo" then takes back the last change, whoever made it. */
  history?: Pick<FarmUndo, 'canUndo' | 'back' | 'undo'>;
  /** The farm to show in place of the farmer's own while it is offered; null puts their own back. */
  onPreview?: (config: FarmConfig | null) => void;
  /** What the page itself can do ("show me the water"); true when it did. */
  onCommand?: (said: string) => boolean;
  /** The part of the farm on the screen, which a question is probably about. */
  section?: SectionId;
  ai: AiAssistant;
  canAskAdvisor: boolean;
}) {
  const { t, language } = useI18n();
  const { isAuthenticated } = useAuth();
  const voice = useSpeechOutput(language);
  const { speak, stop } = voice;
  const [said, setSaid] = useState('');
  const [heard, setHeard] = useState('');
  const [working, setWorking] = useState(false);
  const [offered, setOffered] = useState<Offer | null>(null);
  const [before, setBefore] = useState<GuideFarm | null>(null);
  /** Where the advisor's answer to the last question is in its list. */
  const [answerAt, setAnswerAt] = useState<number | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const base = baseOf(farm);
  const offer = offered?.base === base ? offered : null;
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

  const tell = (text: string) => {
    setSaid(text);
    if (getSound()) speak(GUIDE, text);
  };

  const show = (next: Offer, first: boolean) => {
    setOffered(next);
    const farmText = proposalText(next.farms[next.at], next.now, t);
    const how = first ? t(next.farms.length > 1 ? 'voice.choose' : 'voice.chooseOne') : '';
    tell([first ? leadText(next.note, next.farms.length, t) : '', farmText, how].filter(Boolean).join(' '));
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
  const undo = () => {
    if (!canUndo) return;
    setBefore(null);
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
    }
    tell(forVoice(message.content));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the writing ends
  }, [ai.chatStreaming]);

  const busy = working || ai.chatStreaming;

  const send = async (text: string) => {
    const wish = text.trim().slice(0, 500);
    if (!wish || busy) return;
    stop();
    setHeard(wish);
    const reply = readReply(wish);
    if (offer && reply === 'yes') return take();
    if (offer && reply === 'next') return void turn(1);
    if (offer && reply === 'back') return void turn(-1);
    if (offer && reply === 'no') return keep();
    if (canUndo && reply === 'undo') return undo();
    setAnswerAt(null);
    if (onCommand?.(wish)) return setOffered(null);
    setWorking(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const found = farm ? await bargainFarm(wish, { config: farm.config, assumptions: farm.assumptions, land }, controller.signal) : null;
      if (controller.signal.aborted) return;
      if (found?.kind === 'answer') {
        if (found.proposals.length > 0) show({ note: found.note, now: found.now, farms: found.proposals, at: 0, base }, true);
        else {
          setOffered(null);
          tell(t(`assist.note.${found.note ?? 'nothing-better'}`));
        }
      } else if (canAskAdvisor) {
        setOffered(null);
        // The advisor adds the question and then its answer to its own list.
        setAnswerAt(ai.messages.length + 1);
        void ai.sendChat(wish, section);
      } else {
        tell(t(!farm ? 'guide.noAdvisor' : isAuthenticated ? 'assist.unclearSignedIn' : 'assist.unclear'));
      }
    } catch {
      if (!controller.signal.aborted) tell(t('assist.failed'));
    } finally {
      if (!controller.signal.aborted) setWorking(false);
    }
  };

  return {
    voice, said, heard, busy, tell, send,
    offer, shown, next: () => turn(1), take, keep,
    undo: undoable && isLast ? undo : null,
    answer, answering: ai.chatStreaming, closeAnswer: () => setAnswerAt(null),
    stopAnswer: ai.stopChat,
    rate: (vote: Parameters<AiAssistant['rateAnswer']>[1]) => answerAt !== null && void ai.rateAnswer(answerAt, vote),
  };
}

export type VoiceGuide = ReturnType<typeof useVoiceGuide>;
