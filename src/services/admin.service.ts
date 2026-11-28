/** The owner's admin page. The API allows only emails listed in ADMIN_EMAILS and answers 403 to everyone else. */
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.DEV ? 'http://localhost:5000' : '');

export interface AdminOverview {
  users: {
    total: number;
    recent: Array<{ name: string; email: string; emailVerified: boolean; createdAt: string | null; lastLoginAt: string | null }>;
  };
  farms: { total: number };
  ai: {
    questionsByDay: Array<{ day: string; questions: number }>;
    hostedCallsByMonth: Array<{ month: string; calls: number }>;
  };
  cache: {
    answers: number;
    hits: number;
    hitRate: number;
    byProvider: Array<{ provider: string; answers: number; hits: number }>;
  };
  topQuestions: Array<{ question: string; locale: string; state: string; birdType: string; asked: number; lastAskedAt: string | null }>;
  review: Array<{ id: string; question: string; answer: string; language: string; provider: string; model: string | null; flaggedAt: string | null }>;
  feedback: {
    total: number;
    recent: Array<{ id: string; kind: FeedbackKind; message: string; page: string | null; email: string | null; createdAt: string | null }>;
  };
}

export type FeedbackKind = 'problem' | 'idea' | 'praise' | 'other';

export class AdminError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'AdminError';
  }
}

async function call<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new AdminError(payload?.message || 'The admin request failed', response.status);
  return payload as T;
}

export async function getAdminOverview(token: string): Promise<AdminOverview> {
  return (await call<{ overview: AdminOverview }>('/api/admin/overview', token)).overview;
}

/** "restore" serves a 👎 answer again; "discard" deletes it. */
export async function reviewAnswer(token: string, id: string, action: 'restore' | 'discard'): Promise<void> {
  await call(`/api/admin/review/${encodeURIComponent(id)}`, token, { method: 'POST', body: JSON.stringify({ action }) });
}
