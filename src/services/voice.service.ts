import { z } from 'zod';
import type { Locale } from '@/i18n/messages';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.DEV ? 'http://localhost:5000' : '');

/** Who is drawn speaking: Asha, a woman, or Ravi, a man. */
export type GuidePersonId = 'asha' | 'ravi';

const voiceSchema = z.object({
  id: z.string(),
  name: z.string(),
  person: z.enum(['asha', 'ravi']),
  latest: z.boolean().catch(false),
  recommended: z.boolean().catch(false),
});
export type HostedVoice = z.infer<typeof voiceSchema>;

/** The hosted voices for a language: none when the server has no voice service, null when it cannot be reached. */
export async function fetchVoices(locale: Locale): Promise<HostedVoice[] | null> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/voice?language=${locale}`);
    const parsed = z.object({ enabled: z.literal(true), voices: z.array(voiceSchema) }).safeParse(await response.json());
    return parsed.success ? parsed.data.voices : [];
  } catch {
    return null;
  }
}

export async function fetchSpeech(token: string, line: { text: string; language: Locale; voice: string; slow: boolean }): Promise<ArrayBuffer> {
  const response = await fetch(`${API_BASE_URL}/api/voice/speak`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(line),
  });
  if (!response.ok) throw new Error(`Voice request failed (${response.status})`);
  return response.arrayBuffer();
}
