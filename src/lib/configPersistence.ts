import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';

export const SHARE_PARAM = 'setup';
// v2: the poultry setup; a v1 draft held the polyhouse fields and is not read.
const DRAFT_STORAGE_KEY = 'farm.draft.v2';

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

/** Compact, URL-safe encoding of a setup for share links. */
export function encodeShareParam(config: FarmConfig): string {
  return toBase64Url(JSON.stringify(normalizeFarmConfig(config)));
}

/** About twice the longest farm a link can hold: ten houses with every price typed come to 15,000 to 18,000 characters. */
const MAX_SHARE_CHARS = 40_000;

/** Decodes a share link value; returns null for anything malformed, and reads nothing longer than a farm can be. */
export function decodeShareParam(value: string | null): FarmConfig | null {
  if (!value || value.length > MAX_SHARE_CHARS) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(value));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return normalizeFarmConfig(parsed as Partial<FarmConfig>);
  } catch {
    return null;
  }
}

export function buildShareUrl(config: FarmConfig, origin = window.location.origin): string {
  const url = new URL('/farm', origin);
  url.searchParams.set(SHARE_PARAM, encodeShareParam(config));
  return url.toString();
}

export function loadDraft(): FarmConfig | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return normalizeFarmConfig(parsed as Partial<FarmConfig>);
  } catch {
    return null;
  }
}

/** Forgets the working draft, so the designer starts from an empty setup. */
export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Nothing to clear if storage is blocked.
  }
}

export function saveDraft(config: FarmConfig): void {
  try {
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Storage can be full or blocked (private mode); the draft is a convenience only.
  }
}
