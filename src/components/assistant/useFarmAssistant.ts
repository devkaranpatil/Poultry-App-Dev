import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import type { AiAssistant } from '@/hooks/useAiAssistant';
import { useSpeechOutput } from '@/hooks/useSpeechOutput';
import { getSound, setSound, voiceSound } from '@/lib/guideVoice';
import { createShared } from '@/lib/sharedState';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import type { LoanTerms } from '@/lib/loan';
import { bargainFarm, type BargainAnswer } from '@/services/calculation.service';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { FarmFigures, PlanLand } from '@/types/plan';
import { replyText } from './words';

/** A farm the assistant can change, with everything needed to put it back. */
export interface AssistantFarm {
  config: FarmConfig;
  assumptions: PoultryAssumptions | Record<string, never>;
  loanTerms?: LoanTerms;
  /** Which farm this is, where there are several to talk about; its replies only change that one. */
  key?: string;
  /** Its figures, when the assistant worked them out. */
  figures?: FarmFigures;
}

export type AssistantItem =
  | { id: string; from: 'farmer'; text: string }
  | { id: string; from: 'assistant'; text: string; answer?: Extract<BargainAnswer, { kind: 'answer' }>; undo?: AssistantFarm; farmKey?: string }
  /** An answer the advisor writes, kept in its own list. */
  | { id: string; from: 'advisor'; index: number; farmKey?: string };

/** The conversation goes along from page to page. */
const conversation = createShared<AssistantItem[]>([]);
const setItems = conversation.set;
let nextId = 0;
const newId = () => `a${(nextId += 1)}`;

/** A key for the farm open now, new each time one is opened. */
let visits = 0;
export const newVisit = () => `visit${(visits += 1)}`;

/** An answer without what only the eye needs: source numbers and Markdown. */
export const forVoice = (text: string) => text.replace(/\[\d+(?:,\s*\d+)*\]/g, '').replace(/[*_#`>|]+/g, ' ').replace(/^\s*-\s+/gm, '').replace(/[ \t]{2,}/g, ' ').trim();

/**
 * The assistant's conversation about one farm. A wish it can read ("fewer birds, but keep the profit") is worked out
 * by the calculator and offered; nothing changes until the farmer takes it. Anything else goes to the advisor.
 * On a page without a farm (`farm` null) everything does.
 */
export function useFarmAssistant({ farm, land, onTake, ai, canAskAdvisor }: {
  farm: AssistantFarm | null;
  land?: PlanLand | null;
  onTake: (next: AssistantFarm) => void;
  ai: AiAssistant;
  canAskAdvisor: boolean;
}) {
  const { t, language } = useI18n();
  const { isAuthenticated } = useAuth();
  const voice = useSpeechOutput(language);
  const items = conversation.use();
  const [busy, setBusy] = useState(false);
  const sound = voiceSound.use();
  const readAloud = sound ?? getSound();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const { speak } = voice;

  // The advisor's answer is read once it is whole.
  const writing = useRef(false);
  useEffect(() => {
    const finished = writing.current && !ai.chatStreaming;
    writing.current = ai.chatStreaming;
    const last = items[items.length - 1];
    if (!finished || last?.from !== 'advisor') return;
    const content = ai.messages[last.index]?.content;
    if (content && getSound()) speak(last.id, forVoice(content));
  }, [ai.chatStreaming, ai.messages, items, speak]);

  const say = (item: Omit<Extract<AssistantItem, { from: 'assistant' }>, 'id' | 'from' | 'farmKey'>) => {
    const id = newId();
    setItems((list) => [...list, { ...item, id, from: 'assistant', farmKey: farm?.key }]);
    if (readAloud) speak(id, item.text);
  };

  const send = async (text: string) => {
    const wish = text.trim().slice(0, 500);
    if (!wish || busy || ai.chatStreaming) return;
    setItems((list) => [...list, { id: newId(), from: 'farmer', text: wish }]);
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const answer = farm ? await bargainFarm(wish, { config: farm.config, assumptions: farm.assumptions, land }, controller.signal) : null;
      if (controller.signal.aborted) return;
      if (answer?.kind === 'answer') {
        say({ text: replyText(answer, t), answer });
      } else if (canAskAdvisor) {
        // The advisor adds the question and then its answer to its own list.
        const index = ai.messages.length + 1;
        setItems((list) => [...list, { id: newId(), from: 'advisor', index, farmKey: farm?.key }]);
        void ai.sendChat(wish);
      } else {
        say({ text: t(!farm ? 'guide.noAdvisor' : isAuthenticated ? 'assist.unclearSignedIn' : 'assist.unclear') });
      }
    } catch {
      if (!controller.signal.aborted) say({ text: t('assist.failed') });
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  /** A reply about another farm is only to read. */
  const isCurrent = (item: { farmKey?: string }) => farm !== null && item.farmKey === farm.key;

  const take = (next: { config: unknown; assumptions: unknown }, figures: FarmFigures | undefined) => {
    if (!farm) return;
    const before = farm;
    onTake({ key: farm.key, config: normalizeFarmConfig(next.config as Partial<FarmConfig>), assumptions: next.assumptions as PoultryAssumptions, figures });
    // Only the latest change can be undone: an older one would also take back what came after it.
    setItems((list) => list.map((item) => (item.from === 'assistant' && item.undo && isCurrent(item) ? { ...item, undo: undefined } : item)));
    say({ text: t('assist.applied'), undo: before });
  };

  const undo = (id: string, before: AssistantFarm) => {
    onTake(before);
    setItems((list) => list.map((item) => (item.id === id && item.from === 'assistant' ? { ...item, undo: undefined } : item)));
    say({ text: t('assist.undone') });
  };

  return { items, isCurrent, busy: busy || ai.chatStreaming, send, take, undo, voice, readAloud, setReadAloud: setSound, ai };
}

export type FarmAssistantState = ReturnType<typeof useFarmAssistant>;
