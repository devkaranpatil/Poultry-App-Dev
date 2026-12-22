import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import type { AiAssistant } from '@/hooks/useAiAssistant';
import { useSpeechOutput } from '@/hooks/useSpeechOutput';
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

const VOICE_KEY = 'farm.assistant.voice';
const readVoice = () => {
  try {
    return window.localStorage.getItem(VOICE_KEY) === 'on';
  } catch {
    return false;
  }
};

/**
 * The assistant's conversation about one farm. A wish it can read ("fewer birds, but keep the profit") is worked out
 * by the calculator and offered; nothing changes until the farmer takes it. Anything else goes to the advisor.
 */
export function useFarmAssistant({ farm, land, onTake, ai, canAskAdvisor }: {
  farm: AssistantFarm;
  land?: PlanLand | null;
  onTake: (next: AssistantFarm) => void;
  ai: AiAssistant;
  canAskAdvisor: boolean;
}) {
  const { t, language } = useI18n();
  const { isAuthenticated } = useAuth();
  const voice = useSpeechOutput(language);
  const [items, setItems] = useState<AssistantItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [readAloud, setReadAloudState] = useState(readVoice);
  const nextId = useRef(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const newId = () => `a${(nextId.current += 1)}`;
  const { speak, stop } = voice;

  const setReadAloud = useCallback(
    (on: boolean) => {
      setReadAloudState(on);
      if (!on) stop();
      try {
        window.localStorage.setItem(VOICE_KEY, on ? 'on' : 'off');
      } catch {
        // Storage blocked: the choice lasts for this visit.
      }
    },
    [stop]
  );

  const say = (item: Omit<Extract<AssistantItem, { from: 'assistant' }>, 'id' | 'from' | 'farmKey'>) => {
    const id = newId();
    setItems((list) => [...list, { ...item, id, from: 'assistant', farmKey: farm.key }]);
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
      const answer = await bargainFarm(wish, { config: farm.config, assumptions: farm.assumptions, land }, controller.signal);
      if (controller.signal.aborted) return;
      if (answer.kind === 'answer') {
        say({ text: replyText(answer, t), answer });
      } else if (canAskAdvisor) {
        // The advisor adds the question and then its answer to its own list.
        const index = ai.messages.length + 1;
        setItems((list) => [...list, { id: newId(), from: 'advisor', index, farmKey: farm.key }]);
        void ai.sendChat(wish);
      } else {
        say({ text: t(isAuthenticated ? 'assist.unclearSignedIn' : 'assist.unclear') });
      }
    } catch {
      if (!controller.signal.aborted) say({ text: t('assist.failed') });
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  /** A reply about another farm is only to read. */
  const isCurrent = (item: { farmKey?: string }) => item.farmKey === farm.key;

  const take = (next: { config: unknown; assumptions: unknown }, figures: FarmFigures | undefined) => {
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

  return { items, isCurrent, busy: busy || ai.chatStreaming, send, take, undo, voice, readAloud, setReadAloud, ai };
}

export type FarmAssistantState = ReturnType<typeof useFarmAssistant>;
