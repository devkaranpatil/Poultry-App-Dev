/** The "Send feedback" form. Anyone may send; a signed-in person's message is linked to their account. */
import type { FeedbackKind } from '@/services/admin.service';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.DEV ? 'http://localhost:5000' : '');

export interface FeedbackInput {
  kind: FeedbackKind;
  message: string;
  page?: string;
  /** A reply address, for someone who is not signed in. */
  contact?: string;
}

export async function sendFeedback(input: FeedbackInput, token?: string | null): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(typeof payload?.message === 'string' && payload.message ? payload.message : '');
  }
}
