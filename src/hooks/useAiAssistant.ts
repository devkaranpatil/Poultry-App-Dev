import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AiRequestError,
  getAiStatus,
  requestAdvisorReport,
  sendAiFeedback,
  streamChat,
  type AdvisorReport,
  type AiReplyMeta,
  type AiScenario,
  type AiSource,
  type AiStatus,
  type AiVote,
  type ChatMessage,
} from '@/services/ai.service';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import type { Locale } from '@/i18n/messages';
import type { SectionId } from '@/types/plan';
import type { FarmConfig } from '@/types/farm';
import { createShared } from '@/lib/sharedState';

interface UseAiAssistantInput {
  token: string | null;
  config: FarmConfig;
  assumptions: Partial<PoultryAssumptions>;
  locale: Locale;
  section?: SectionId;
  /** Asked from a page without a farm: `config` is not sent as the farmer's. */
  noFarm?: boolean;
  /** Which farm the chat is about. */
  farmKey?: string;
}

/**
 * The chat, kept from page to page. `from` is where the talk about the present farm (`about`) starts: earlier turns
 * stay on the screen but are not sent, so one farm's figures are not taken for another's.
 */
const chat = createShared<{ messages: ChatMessage[]; from: number; about: string }>({ messages: [], from: 0, about: '' });
const setMessages = (next: ChatMessage[] | ((now: ChatMessage[]) => ChatMessage[])) =>
  chat.set((now) => ({ ...now, messages: typeof next === 'function' ? next(now.messages) : next }));

/** A `farmKey` for a farm just opened. */
let chats = 0;
export const newChat = () => `farm${(chats += 1)}`;

/** A result plus the exact configuration it was generated for. */
interface Keyed<T> {
  value: T;
  configKey: string;
}

/** i18n key describing why an AI request failed. */
export type AiErrorKey =
  | 'ai.errorNotConfigured'
  | 'ai.errorRateLimited'
  | 'ai.errorDailyLimit'
  | 'ai.errorBusy'
  | 'ai.errorUnavailable';

export function toErrorKey(err: unknown): AiErrorKey {
  if (err instanceof AiRequestError) {
    if (err.code === 'AI_NOT_CONFIGURED') return 'ai.errorNotConfigured';
    if (err.code === 'DAILY_LIMIT') return 'ai.errorDailyLimit';
    if (err.code === 'RATE_LIMITED') return 'ai.errorRateLimited';
    if (err.code === 'AI_BUSY') return 'ai.errorBusy';
  }
  return 'ai.errorUnavailable';
}

const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

export function useAiAssistant({ token, config, assumptions, locale, section, noFarm = false, farmKey = '' }: UseAiAssistantInput) {
  // Everything the AI reads goes in the key, so changing the setup, the assumptions or the language marks a summary stale.
  const configKey = JSON.stringify({ config, assumptions, locale });
  const [status, setStatus] = useState<AiStatus | null>(null);

  const [advisor, setAdvisor] = useState<Keyed<AdvisorReport> | null>(null);
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorError, setAdvisorError] = useState<AiErrorKey | null>(null);

  const { messages } = chat.use();
  const [chatStreaming, setChatStreaming] = useState(false);
  const [chatError, setChatError] = useState<AiErrorKey | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getAiStatus().then((next) => {
      if (!cancelled) setStatus(next);
    });
    return () => {
      cancelled = true;
      chatAbortRef.current?.abort();
    };
  }, []);

  // The section only steers the chat; the whole-project summary never reads it.
  const context = { config, assumptions, locale, noFarm };

  const generateAdvisor = useCallback(async () => {
    if (!token) return;
    const key = configKey;
    setAdvisorLoading(true);
    setAdvisorError(null);
    try {
      const report = await requestAdvisorReport(token, context);
      setAdvisor({ value: report, configKey: key });
    } catch (err) {
      setAdvisorError(toErrorKey(err));
    } finally {
      setAdvisorLoading(false);
    }
    // `context` is rebuilt from these on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, configKey, assumptions, locale]);

  const sendChat = useCallback(
    async (text: string, asked: SectionId | undefined = section) => {
      const content = text.trim();
      if (!token || !content || chatStreaming) return;
      const history: ChatMessage[] = [...messages, { role: 'user', content }];
      const about = noFarm ? 'none' : farmKey;
      const from = chat.get().about === about ? chat.get().from : messages.length;
      chat.set({ messages: [...history, { role: 'assistant', content: '' }], from, about });
      setChatStreaming(true);
      setChatError(null);
      const controller = new AbortController();
      chatAbortRef.current = controller;

      let sources: AiSource[] | undefined;
      let unverified: string[] | undefined;
      let scenario: AiScenario | undefined;
      let meta: AiReplyMeta = {};
      const updateReply = (reply: string) =>
        setMessages((prev) => [...prev.slice(0, -1), { role: 'assistant', content: reply, sources, unverified, scenario, ...meta }]);

      try {
        await streamChat(token, { ...context, section: asked }, history.slice(from), updateReply, controller.signal, (found, unsupported, whatIf, details) => {
          sources = found;
          unverified = unsupported;
          scenario = whatIf;
          meta = details;
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            return last?.role === 'assistant'
              ? [...prev.slice(0, -1), { ...last, sources: found, unverified: unsupported, scenario: whatIf, ...details }]
              : prev;
          });
        });
      } catch (err) {
        if (!isAbort(err)) {
          setChatError(toErrorKey(err));
          // Drop an empty assistant bubble so the conversation stays valid.
          setMessages((prev) => (prev[prev.length - 1]?.content ? prev : prev.slice(0, -1)));
        }
      } finally {
        setChatStreaming(false);
        if (chatAbortRef.current === controller) chatAbortRef.current = null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, messages, chatStreaming, configKey, assumptions, locale, section, noFarm, farmKey]
  );

  /** Records 👍 or 👎 on an answer the server saved. The vote shows at once; it is taken back if sending fails. */
  const rateAnswer = useCallback(
    async (index: number, vote: AiVote) => {
      const target = messages[index];
      if (!token || !target?.cacheId || target.vote) return;
      const setVote = (next: AiVote | undefined) =>
        setMessages((prev) => prev.map((message, i) => (i === index ? { ...message, vote: next } : message)));
      setVote(vote);
      if (!(await sendAiFeedback(token, target.cacheId, vote))) setVote(undefined);
    },
    [token, messages]
  );

  const stopChat = useCallback(() => chatAbortRef.current?.abort(), []);
  const resetChat = useCallback(() => {
    chatAbortRef.current?.abort();
    chat.set({ messages: [], from: 0, about: '' });
    setChatError(null);
  }, []);

  return {
    status,
    advisor: advisor?.value ?? null,
    advisorStale: Boolean(advisor && advisor.configKey !== configKey),
    advisorLoading,
    advisorError,
    generateAdvisor,
    messages,
    chatStreaming,
    chatError,
    sendChat,
    rateAnswer,
    stopChat,
    resetChat,
  };
}

export type AiAssistant = ReturnType<typeof useAiAssistant>;
