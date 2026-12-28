import type { FigureSource } from '@/lib/poultrySources';
import type { BirdType } from '@/types/farm';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.DEV ? 'http://localhost:5000' : '');

/** One day of a flock, as it was written. */
export interface FlockDay {
  day: string;
  deaths: number;
  feedKg: number | null;
  eggs: number | null;
  note: string | null;
  /** The worker who wrote it; null for the farmer. A worker's phone is not told. */
  by?: string | null;
}

export interface Vaccination {
  /** The first day of age, which names it in the schedule. */
  fromDay: number;
  vaccine: string;
  route: string;
  from: string;
  to: string;
  doneOn: string | null;
  by?: string | null;
}

/** What both the farmer and a worker see of a flock. */
export interface WorkFlock {
  id: string;
  birdType: BirdType;
  /** Its house, which may have gone from the farm; null when no house has had its bird. */
  houseId?: string | null;
  /** The shed in that house. */
  shedNo: number;
  birdsNow: number;
  ageDays: number;
  /** Kept for eggs, so eggs are counted. */
  eggs: boolean;
  days: FlockDay[];
  /** Null for a bird without an official schedule; a worker gets an empty list. */
  vaccinations: Vaccination[] | null;
  vaccinationSource: FigureSource | null;
}

export interface Flock extends WorkFlock {
  placedOn: string;
  closedOn: string | null;
  birdsPlaced: number;
  deaths: number;
  /** When a meat flock reaches the planned rearing days. */
  readyOn: string | null;
}

export type StockUnit = 'kg' | 'bags' | 'litres' | 'doses' | 'pieces';
export interface StockItem {
  id: string;
  kind: 'feed' | 'other';
  name: string;
  unit: StockUnit;
  left: number;
  lowAt?: number | null;
}

export type AlertId = 'vaccine-due' | 'vaccine-late' | 'not-written' | 'deaths-over-plan' | 'deaths-sudden' | 'ready' | 'stock-low' | 'feed-ends';
export interface FarmAlert {
  id: AlertId;
  level: 'now' | 'soon';
  flockId?: string;
  birdType?: BirdType;
  houseId?: string | null;
  shedNo?: number;
  stockId?: string;
  vars: Record<string, string | number>;
}

export interface Worker {
  id: string;
  name: string;
  joinedAt: string | null;
  lastSeenAt: string | null;
  inviteEndsAt: string | null;
}

/** A house of the farm as it was last saved. */
export interface WorkHouse {
  id: string;
  name?: string;
  birdType: BirdType;
  shedCount: number;
}

/** What a page of work is drawn from. */
export interface WorkDay<F extends WorkFlock = WorkFlock> {
  /** Today in India, by the server. */
  today: string;
  /** In the order of their ids. Absent only while the website is newer than its server. */
  houses?: WorkHouse[];
  flocks: F[];
  stock: StockItem[];
  alerts: FarmAlert[];
}
export interface ManagedFarm extends WorkDay<Flock> {
  kinds: Array<{ birdType: BirdType; sheds: number; eggs: boolean }>;
  workers: Worker[];
}
export interface WorkerDay extends WorkDay {
  worker: string;
  farm: string;
}

export type DayEntry = Pick<FlockDay, 'deaths' | 'feedKg' | 'eggs' | 'note'>;
export type NewFlock = { birdType: BirdType; houseId?: string; shedNo: number; placedOn: string; birdsPlaced: number };
export type NewStock = { kind: StockItem['kind']; name: string; unit: StockUnit; amount: number; lowAt: number | null };

/** A refused request. `code` names the reasons the app has its own words for; status 0 when the server was not reached. */
export class ManagerError extends Error {
  constructor(message: string, readonly status = 0, readonly code?: string) {
    super(message);
    this.name = 'ManagerError';
  }
}

async function send<T>(path: string, authorization: string | null, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: { ...(authorization ? { Authorization: authorization } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ManagerError('Not reached');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) throw new ManagerError(payload?.message || 'Request failed', response.status, payload?.code);
  return payload as T;
}

const id = encodeURIComponent;

/** What both may write; each answers with the work as it is now. */
export interface WorkApi<T> {
  load: () => Promise<T>;
  writeDay: (flockId: string, day: string, entry: DayEntry) => Promise<T>;
  setVaccinated: (flockId: string, fromDay: number, done: boolean) => Promise<T>;
  moveStock: (stockId: string, change: number) => Promise<T>;
}

function workApi<T>(call: (path: string, method?: string, body?: unknown) => Promise<T>): WorkApi<T> {
  return {
    load: () => call(''),
    writeDay: (flockId, day, entry) => call(`/flocks/${id(flockId)}/days/${id(day)}`, 'PUT', entry),
    setVaccinated: (flockId, fromDay, done) => call(`/flocks/${id(flockId)}/vaccinations/${fromDay}`, done ? 'PUT' : 'DELETE'),
    moveStock: (stockId, change) => call(`/stock/${id(stockId)}/moves`, 'POST', { change }),
  };
}

/** The farm manager of a saved farm, for its owner. */
export function managerApi(token: string, farmId: string) {
  const raw = (path: string, method?: string, body?: unknown) => send<{ manager: ManagedFarm; code?: string }>(`/api/manager/${id(farmId)}${path}`, `Bearer ${token}`, method, body);
  const call = async (path: string, method?: string, body?: unknown) => (await raw(path, method, body)).manager;
  return {
    ...workApi(call),
    addFlock: (flock: NewFlock) => call('/flocks', 'POST', flock),
    closeFlock: (flockId: string, closedOn: string) => call(`/flocks/${id(flockId)}/close`, 'POST', { closedOn }),
    removeFlock: (flockId: string) => call(`/flocks/${id(flockId)}`, 'DELETE'),
    addStock: (item: NewStock) => call('/stock', 'POST', item),
    setLowAt: (stockId: string, lowAt: number | null) => call(`/stock/${id(stockId)}`, 'PATCH', { lowAt }),
    removeStock: (stockId: string) => call(`/stock/${id(stockId)}`, 'DELETE'),
    removeWorker: (workerId: string) => call(`/workers/${id(workerId)}`, 'DELETE'),
    /** The code of the worker's link comes this once. */
    invite: async (name: string) => {
      const { manager, code = '' } = await raw('/workers', 'POST', { name });
      return { manager, code };
    },
  };
}
export type ManagerApi = ReturnType<typeof managerApi>;

/** The same work from a worker's phone. */
export function workerApi(key: string): WorkApi<WorkerDay> {
  return workApi(async (path, method, body) => (await send<{ work: WorkerDay }>(`/api/worker${path}`, `Worker ${key}`, method, body)).work);
}

export const joinFarm = async (code: string) => (await send<{ key: string }>('/api/worker/join', null, 'POST', { code })).key;

/* The key of a worker's phone. Only on this device; the server keeps a hash of it. */
const WORK_KEY = 'farm.work.v1';
export function loadWorkKey(): string | null {
  try {
    return window.localStorage.getItem(WORK_KEY);
  } catch {
    return null;
  }
}
export function saveWorkKey(key: string | null) {
  try {
    if (key) window.localStorage.setItem(WORK_KEY, key);
    else window.localStorage.removeItem(WORK_KEY);
  } catch {
    // Storage is blocked: the phone stays joined for this visit only.
  }
}
