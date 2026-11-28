/** The person's own data (India's DPDP Act): download everything Kukkut keeps about them, or delete the account. */
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.DEV ? 'http://localhost:5000' : '');

async function errorMessage(response: Response, fallback: string): Promise<string> {
  const payload = await response.json().catch(() => null);
  return typeof payload?.message === 'string' && payload.message ? payload.message : fallback;
}

/** Fetches "my data" as a JSON file, with the name the server gave it. */
export async function fetchMyData(token: string): Promise<{ name: string; blob: Blob }> {
  const response = await fetch(`${API_BASE_URL}/api/auth/me/export`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(await errorMessage(response, 'Could not download your data.'));
  const disposition = response.headers.get('content-disposition') || '';
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] || 'kukkut-my-data.json';
  return { name, blob: await response.blob() };
}

/** Saves a file in the browser. */
export function saveFile({ name, blob }: { name: string; blob: Blob }): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface DeleteResult {
  /** False when the sign-in is shared with another app that still holds this person's data. */
  profileDeleted: boolean;
  signInDeleted: boolean;
}

/** Deletes the account. The server requires the typed confirmation, which the page collects before calling this. */
export async function deleteMyAccount(token: string): Promise<DeleteResult> {
  const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ confirm: 'DELETE' }),
  });
  if (!response.ok) throw new Error(await errorMessage(response, 'Could not delete the account.'));
  const payload = await response.json();
  return { profileDeleted: Boolean(payload.profileDeleted), signInDeleted: Boolean(payload.signInDeleted) };
}
