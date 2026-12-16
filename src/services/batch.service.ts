import type { LoggedBatch } from '@/lib/planVsActual';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.DEV ? 'http://localhost:5000' : '');

/** What the farmer types for one batch (item 19); the server checks it again. */
export type NewBatch = Omit<LoggedBatch, 'id' | 'createdAt' | 'feedKg' | 'soldKg' | 'eggs' | 'moneyInInr' | 'costsInr' | 'notes'> &
  Partial<Pick<LoggedBatch, 'feedKg' | 'soldKg' | 'eggs' | 'moneyInInr' | 'costsInr'>> & { notes?: string };

async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}/api/batches${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.success === false) throw new Error(payload?.message || 'Request failed');
  return payload as T;
}

export const listBatches = async (token: string) => (await call<{ batches: LoggedBatch[] }>(token, '')).batches;

export const logBatch = async (token: string, batch: NewBatch) =>
  (await call<{ batch: LoggedBatch }>(token, '', { method: 'POST', body: JSON.stringify(batch) })).batch;

export const deleteBatch = async (token: string, id: string) => {
  await call<{ deleted: boolean }>(token, `/${encodeURIComponent(id)}`, { method: 'DELETE' });
};
