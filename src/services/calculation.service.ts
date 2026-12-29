import type { FarmAction } from '@/lib/farmActions';
import type { LoanTerms } from '@/lib/loan';
import type { FarmConfig } from '@/types/farm';
import type { CalculationResult as FarmCalculationResult } from '@/types/farm';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import type { FarmFigures, PlanLand, PlanRequest, PlanResponse } from '@/types/plan';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() ||
  (import.meta.env.DEV ? 'http://localhost:5000' : '');

/** A failed request, with the HTTP status. */
export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'RequestError';
  }
}

async function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal,
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) {
    throw new RequestError(payload?.message || 'Request failed', response.status);
  }

  return payload as T;
}

/** The setup as the backend names it: `stateName` for the state (the backend accepts both). */
export function toFarmPayload(config: FarmConfig): Record<string, unknown> {
  const { state, ...rest } = config;
  return { ...rest, stateName: state };
}

/** Every figure for a setup and the farmer's planning assumptions, worked out by the server. */
export async function calculateFarm(
  config: FarmConfig,
  assumptions: Partial<PoultryAssumptions>,
  signal?: AbortSignal
): Promise<FarmCalculationResult> {
  const response = await postJson<{ success: true; data: FarmCalculationResult }>(
    '/api/farm/calculate',
    { config: toFarmPayload(config), assumptions },
    signal
  );
  return response.data;
}

/** The farm that fits the farmer's answers (spec section 4), worked out by the server. */
export async function planFarm(request: PlanRequest, signal?: AbortSignal): Promise<PlanResponse> {
  const response = await postJson<{ success: true; data: PlanResponse }>('/api/farm/plan', request, signal);
  return response.data;
}

export interface BackendHealth {
  status: string;
  service: string;
  uptimeSeconds: number;
  nodeVersion: string;
  env: string;
}

export async function fetchBackendHealth(): Promise<BackendHealth> {
  const response = await fetch(`${API_BASE_URL}/api/health`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.message || 'Health check failed');
  }

  return payload as BackendHealth;
}

/** One change to compare the farm with (item 13): more birds, or another bird, shed, farming model, feeding or roof. */
export interface DesignChange {
  birds?: number;
  birdType?: string;
  housingSystem?: string;
  farmingModel?: string;
  feedingSystem?: string;
  roofSheet?: string;
}

export interface DesignComparison {
  changes: Array<{ field: string; from: unknown; to: unknown }>;
  /** The other design's setup, ready to take. */
  config: FarmConfig;
  assumptions: PoultryAssumptions;
  result: FarmCalculationResult;
}

/** The farm's other design, built by the server with the same rules as a what-if question. */
export async function compareDesign(
  config: FarmConfig,
  assumptions: Partial<PoultryAssumptions>,
  change: DesignChange,
  signal?: AbortSignal
): Promise<DesignComparison> {
  const response = await postJson<{ success: true; data: DesignComparison }>(
    '/api/farm/compare',
    { config: toFarmPayload(config), assumptions, change },
    signal
  );
  return response.data;
}

/** A farm the assistant offers: its setup and prices, ready to take, and its figures. */
export interface BargainProposal {
  kind: 'asked' | 'contract' | 'independent' | 'bird' | 'housing' | 'roof' | 'feeding' | 'smaller' | 'bigger' | 'land-fits' | 'longer' | 'batches';
  /** The ground under the sheds, on the farms offered for the farmer's land. */
  usedSqm?: number;
  changes: Array<{ field: string; from: unknown; to: unknown }>;
  config: FarmConfig;
  assumptions: PoultryAssumptions;
  figures: FarmFigures;
  /** Whether it fits the farmer's land, when that is known. */
  land: { availableSqm: number; fits: boolean } | null;
}

export type BargainNote =
  | 'cannot-have-both'
  | 'asked-costs-profit'
  | 'nothing-better'
  | 'within-budget'
  | 'budget-too-small'
  | 'profit-out-of-reach'
  | 'no-change'
  | 'not-possible'
  /** Farms were found, but each breaks a limit the farmer named or something they ruled out. */
  | 'nothing-left';

export type BargainAnswer = { kind: 'unclear' } | { kind: 'answer'; note: BargainNote | null; now: FarmFigures; proposals: BargainProposal[] };

/** What a wish in the farmer's own words does to the farm, worked out by the server ("fewer birds, but keep the profit"). */
export async function bargainFarm(
  text: string,
  { config, assumptions, land }: { config: FarmConfig; assumptions: Partial<PoultryAssumptions>; land?: PlanLand | null },
  signal?: AbortSignal
): Promise<BargainAnswer> {
  const response = await postJson<{ success: true; data: BargainAnswer }>(
    '/api/farm/bargain',
    { text, config: toFarmPayload(config), assumptions, land: land ?? null },
    signal
  );
  return response.data;
}

/** A question as the server asks it: words that fit more than one reading. */
export interface ServerQuestion {
  id: string;
  choices: Array<{ id: string; actions: FarmAction[] }>;
  /** The price or rate a bare number answers. */
  expects?: string;
  /** More or less, when only that was said. */
  way?: 1 | -1;
  /** The farmer's words the question is about, which the server reads again with the answer. */
  words?: string;
}

/** One thing the server found out about land, space or houses, with its numbers (backend/services/landTalk.js). */
export interface FarmFact {
  id: string;
  [value: string]: string | number | boolean;
}

/** What the farmer wants and has ruled out so far. The server writes it (backend/services/talk.js); the browser keeps it and sends it back. */
export interface FarmTalk {
  goal: 'words' | 'size' | 'longer' | 'bird' | 'fill' | 'none';
  wish?: string;
  budgetInr?: number;
  land?: PlanLand | null;
  without: string[];
  skipped: Array<'budget' | 'land'>;
  maxCostInr?: number;
  maxBirds?: number;
  /** The farm on offer, which "too costly" and "fewer birds" are about; added by the browser. */
  shown?: { birds: number; costInr: number };
}

export type SayAnswer =
  /** `talk`: only when the order takes back something ruled out before. */
  | { kind: 'do'; actions: FarmAction[]; facts?: FarmFact[]; talk?: FarmTalk }
  /** A question answered: nothing is changed. `offer`: actions to carry out only if the farmer says yes; `correct`: sent back with what is said next, which may put the offer's price right. */
  | { kind: 'tell'; facts: FarmFact[]; offer?: FarmAction[]; correct?: ServerQuestion; talk?: FarmTalk }
  | { kind: 'ask'; question: ServerQuestion; talk?: FarmTalk }
  /** `moreLoses`: a bigger farm of the same birds would only lose more. */
  | { kind: 'offer'; note: BargainNote | null; now: FarmFigures; proposals: BargainProposal[]; facts?: FarmFact[]; talk?: FarmTalk; moreLoses?: boolean }
  | { kind: 'unclear' };

/** What the farmer's words ask of the farm on the screen, read by fixed rules on the server. `question` is the one still open. */
export async function sayToFarm(
  text: string,
  { config, assumptions, loanTerms, land, question, talk }: { config: FarmConfig; assumptions: Partial<PoultryAssumptions>; loanTerms?: LoanTerms; land?: PlanLand | null; question?: ServerQuestion | null; talk?: FarmTalk | null },
  signal?: AbortSignal
): Promise<SayAnswer> {
  const open = question && { id: question.id, expects: question.expects, way: question.way, words: question.words, choices: question.choices.map(({ id, actions }) => ({ id, actions })) };
  const response = await postJson<{ success: true; data: SayAnswer }>(
    '/api/farm/say',
    { text, config: toFarmPayload(config), assumptions, loanTerms, land: land ?? null, question: open ?? null, talk: talk ?? null },
    signal
  );
  return response.data;
}
