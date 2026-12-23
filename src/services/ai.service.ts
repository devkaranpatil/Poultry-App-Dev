import { z } from 'zod';
import type { FarmAction } from '@/lib/farmActions';
import type { FarmConfig } from '@/types/farm';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import type { Locale } from '@/i18n/messages';
import type { SectionId } from '@/types/plan';
import { toFarmPayload } from '@/services/calculation.service';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.DEV ? 'http://localhost:5000' : '');

/** Marker the backend appends if the stream fails after it has started. */
const STREAM_ERROR_MARKER = '[[AI_STREAM_ERROR]]';
/** Marker after which the backend sends the sources of the answer, as JSON. */
const SOURCES_MARKER = '[[AI_SOURCES]]';

export type AdvisorVerdict = 'strong' | 'viable' | 'marginal' | 'weak';
export type RecommendationCategory = 'structure' | 'birds' | 'climate' | 'cost' | 'operations';

export interface AdvisorReport {
  summary: string;
  verdict: AdvisorVerdict;
  strengths: string[];
  risks: Array<{ title: string; detail: string; severity: 'low' | 'medium' | 'high' }>;
  recommendations: Array<{ title: string; detail: string; category: RecommendationCategory; impact: string }>;
}

/** A document passage the assistant used for an answer. `cited` is false when it only looks related. */
/** Only web links become clickable: anything else (say a javascript: URL) is shown as plain text. */
const webUrl = z
  .string()
  .nullable()
  .transform((url) => (url && /^https?:\/\//i.test(url) ? url : null));

const aiSourceSchema = z.object({
  n: z.number(),
  title: z.string(),
  publisher: z.string().catch(''),
  url: webUrl.catch(null),
  section: z.string().nullable().catch(null),
  cited: z.boolean().catch(false),
});

export type AiSource = z.infer<typeof aiSourceSchema>;

/** Keeps the sources that have the expected shape; a broken item is dropped instead of breaking the reply. */
const sourceList = z.array(z.unknown()).transform((items) =>
  items.flatMap((item) => {
    const parsed = aiSourceSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  })
);

const scenarioFigures = z.object({
  birds: z.number(),
  capitalCostInr: z.number(),
  financedCostInr: z.number(),
  subsidyInr: z.number(),
  netInvestmentInr: z.number(),
  annualProfitInr: z.number(),
  paybackYears: z.number().nullable(),
  breakEvenPrice: z.number().nullable(),
  product: z.enum(['meat', 'eggs']),
});

/** A "what if" the planner calculated for this answer: the change, and the figures now and with it. */
const scenarioSchema = z.object({
  changes: z.array(z.object({ field: z.string(), from: z.union([z.string(), z.number()]).nullable(), to: z.union([z.string(), z.number()]) })),
  baseline: scenarioFigures.optional(),
  scenario: scenarioFigures.optional(),
  note: z.string().nullable().optional(),
  error: z.string().optional(),
  /** The changed farm, ready to take. */
  design: z.object({ config: z.record(z.string(), z.unknown()), assumptions: z.record(z.string(), z.unknown()) }).optional().catch(undefined),
});

export type AiScenario = z.infer<typeof scenarioSchema>;

/** What the backend appends after an answer: the sources, figures the sources do not support, and any what-if. */
const replyTrailerSchema = z.union([
  z.object({
    sources: sourceList,
    unverified: z.array(z.coerce.string()).catch([]),
    scenario: scenarioSchema.optional().catch(undefined),
    provider: z.string().optional().catch(undefined),
    cached: z.boolean().optional().catch(undefined),
    cacheId: z.string().optional().catch(undefined),
  }),
  // the older bare-array form
  sourceList.transform((sources) => ({ sources, unverified: [] as string[], scenario: undefined, provider: undefined, cached: undefined, cacheId: undefined })),
]);

/** Which model wrote an answer ("primary", "nvidia" or "local"), whether it came from the saved answers, and the
 * saved answer's id, which 👍/👎 refer to. All missing from servers older than the answer cache. */
export interface AiReplyMeta {
  provider?: string;
  cached?: boolean;
  cacheId?: string;
}

export type AiVote = 'up' | 'down';

export interface ChatMessage extends AiReplyMeta {
  role: 'user' | 'assistant';
  content: string;
  sources?: AiSource[];
  /** Figures in the answer that appear in none of its sources or in the project's own numbers. */
  unverified?: string[];
  /** A "what if" the planner calculated for this answer. */
  scenario?: AiScenario;
  /** The user's 👍 or 👎 on this answer, once sent. */
  vote?: AiVote;
}

export interface AiProjectContext {
  config: FarmConfig;
  /** The farmer's planning assumptions; the server works out every figure from them. */
  assumptions?: Partial<PoultryAssumptions>;
  locale: Locale;
  /** The farm section the farmer is reading, so the answer starts there. */
  section?: SectionId;
  /** Asked with no farm open: the answer is general and the setup is not read. */
  noFarm?: boolean;
}

export class AiRequestError extends Error {
  constructor(
    message: string,
    readonly code: 'AI_NOT_CONFIGURED' | 'AI_UNAVAILABLE' | 'AI_BUSY' | 'RATE_LIMITED' | 'DAILY_LIMIT' | 'UNKNOWN' = 'UNKNOWN'
  ) {
    super(message);
    this.name = 'AiRequestError';
  }
}

function buildBody(context: AiProjectContext, extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    config: toFarmPayload(context.config),
    locale: context.locale,
    assumptions: context.assumptions ?? {},
    section: context.section,
    noFarm: context.noFarm || undefined,
    ...extra,
  });
}

async function toAiError(response: Response): Promise<AiRequestError> {
  const payload = await response.json().catch(() => ({}));
  const code =
    response.status === 429
      ? payload?.code === 'AI_DAILY_LIMIT'
        ? 'DAILY_LIMIT' // today's questions are used up; they come back at midnight, India time
        : 'RATE_LIMITED' // too many in a few minutes
      : payload?.code === 'AI_NOT_CONFIGURED' || payload?.code === 'AI_UNAVAILABLE' || payload?.code === 'AI_BUSY'
        ? payload.code
        : 'UNKNOWN';
  return new AiRequestError(payload?.message || 'AI request failed', code);
}

async function postAi(path: string, token: string, body: string, signal?: AbortSignal): Promise<Response> {
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new AiRequestError('Cannot reach the server. Check your connection and try again.', 'AI_UNAVAILABLE');
  }
}

export interface AiStatus {
  enabled: boolean;
  model: string | null;
  /** How the assistant looks things up: keywords only, or keywords plus embeddings. */
  retrieval?: { mode: 'keyword' | 'hybrid'; passages: number; documents: number; embeddings: string; embeddingProgress: number };
}

export async function getAiStatus(): Promise<AiStatus> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/ai/status`);
    const payload = await response.json();
    return { enabled: Boolean(payload?.enabled), model: payload?.model ?? null, retrieval: payload?.retrieval };
  } catch {
    return { enabled: false, model: null };
  }
}

export async function requestAdvisorReport(
  token: string,
  context: AiProjectContext,
  signal?: AbortSignal
): Promise<AdvisorReport> {
  const response = await postAi('/api/ai/advisor', token, buildBody(context), signal);
  if (!response.ok) throw await toAiError(response);
  const payload = await response.json();
  return payload.report as AdvisorReport;
}

/** An order the fixed rules could not read, read by the AI into the same actions; null when it is not an order. */
export async function readOrderWithAi(token: string, text: string, signal?: AbortSignal): Promise<FarmAction[] | null> {
  const response = await postAi('/api/ai/orders', token, JSON.stringify({ text }), signal);
  if (!response.ok) throw await toAiError(response);
  const payload: { data?: { kind: 'do'; actions: FarmAction[] } | { kind: 'unclear' } } = await response.json();
  return payload.data?.kind === 'do' ? payload.data.actions : null;
}

/** Does the text end with the start of a marker (e.g. "[[AI_SO")? Then wait for more before showing it. */
function endsWithPartialMarker(text: string): number {
  for (const marker of [SOURCES_MARKER, STREAM_ERROR_MARKER]) {
    for (let length = Math.min(marker.length - 1, text.length); length > 0; length -= 1) {
      if (text.endsWith(marker.slice(0, length))) return text.length - length;
    }
  }
  return -1;
}

interface ReplyParts {
  answer: string;
  sources: AiSource[] | undefined;
  unverified: string[];
  scenario?: AiScenario;
  meta: AiReplyMeta;
}

/** Splits a streamed reply into the answer to display and the sources the backend appended after it. */
function splitReply(raw: string): ReplyParts {
  const markerAt = raw.indexOf(SOURCES_MARKER);
  if (markerAt >= 0) {
    let sources: AiSource[] | undefined;
    let unverified: string[] = [];
    let scenario: AiScenario | undefined;
    let meta: AiReplyMeta = {};
    try {
      const trailer = replyTrailerSchema.safeParse(JSON.parse(raw.slice(markerAt + SOURCES_MARKER.length)));
      if (trailer.success) {
        const { provider, cached, cacheId } = trailer.data;
        ({ sources, unverified, scenario } = trailer.data);
        meta = { provider, cached, cacheId };
      }
    } catch {
      sources = undefined; // the JSON has not fully arrived yet
    }
    return { answer: raw.slice(0, markerAt).trimEnd(), sources, unverified, scenario, meta };
  }
  const partialAt = endsWithPartialMarker(raw);
  return { answer: partialAt >= 0 ? raw.slice(0, partialAt) : raw, sources: undefined, unverified: [], meta: {} };
}

/** Sends 👍 or 👎 for a saved answer. A 👎 takes the answer out of the saved answers for review. Never throws. */
export async function sendAiFeedback(token: string, cacheId: string, vote: AiVote): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/ai/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ cacheId, vote }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Sends the conversation and streams the assistant's reply, calling `onText`
 * with the full text so far after every chunk and `onSources` once the sources
 * of the answer arrive. Resolves with the final text.
 */
export async function streamChat(
  token: string,
  context: AiProjectContext,
  messages: ChatMessage[],
  onText: (textSoFar: string) => void,
  signal?: AbortSignal,
  onSources?: (sources: AiSource[], unverified: string[], scenario: AiScenario | undefined, meta: AiReplyMeta) => void
): Promise<string> {
  const outgoing = messages.map(({ role, content }) => ({ role, content })); // sources are display-only
  const response = await postAi('/api/ai/chat', token, buildBody(context, { messages: outgoing }), signal);
  if (!response.ok) throw await toAiError(response);
  if (!response.body) {
    const { answer, sources, unverified, scenario, meta } = splitReply(await response.text());
    onText(answer);
    if (sources) onSources?.(sources, unverified, scenario, meta);
    return answer;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let raw = '';
  let shown: string | null = null;
  const show = (text: string) => {
    if (text === shown) return; // nothing new to display (for example while the sources trailer arrives)
    shown = text;
    onText(text);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
    const errorAt = raw.indexOf(STREAM_ERROR_MARKER);
    if (errorAt >= 0) {
      show(splitReply(raw.slice(0, errorAt)).answer.trimEnd());
      throw new AiRequestError('The AI reply was interrupted. Please try again.', 'AI_UNAVAILABLE');
    }
    show(splitReply(raw).answer);
  }
  raw += decoder.decode();
  const { answer, sources, unverified, scenario, meta } = splitReply(raw);
  show(answer);
  if (sources) onSources?.(sources, unverified, scenario, meta);
  return answer;
}
