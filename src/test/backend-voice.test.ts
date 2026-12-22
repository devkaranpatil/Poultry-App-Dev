/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeSupabase } from './helpers/fakeSupabase';

const supabase = installFakeSupabase();
const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { createVoice, createAudioCache, voicesFor } = require('../../backend/services/voice');
const { createQuota, memoryStore } = require('../../backend/services/assistant/quota');
const { connectDb, closeDb, query } = require('../../backend/config/db');
const { clearTokenCache } = require('../../backend/services/supabaseAuth');

const KEY = 'test-voice-key';
const audio = () => new Response(new Uint8Array([1, 2, 3]), { status: 200 });
const voiceWith = (fetchImpl: typeof fetch, options = {}) =>
  createVoice({ fetchImpl, quota: createQuota({ store: memoryStore(), limits: {} }), ...options });

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite:memory';
  await connectDb();
}, 60_000);
afterAll(async () => {
  await closeDb();
  supabase.restore();
});
beforeEach(() => {
  clearTokenCache();
  process.env.VOICE_API_KEY = KEY;
});
afterEach(() => {
  delete process.env.VOICE_API_KEY;
  delete process.env.VOICE_CHARACTERS_PER_MONTH;
});

describe('the guide’s voices', () => {
  it('offers a woman’s and a man’s voice in every language, the recommended ones first', () => {
    for (const language of ['en', 'hi', 'mr']) {
      const voices = voicesFor(language);
      expect(voices[0].recommended).toBe(true);
      expect(new Set(voices.map((v: { person: string }) => v.person))).toEqual(new Set(['asha', 'ravi']));
    }
  });

  it('asks the service once for the same line, also when two farmers ask together', async () => {
    const fetchImpl = vi.fn(async () => audio());
    const voice = voiceWith(fetchImpl as unknown as typeof fetch);
    const line = { text: 'नमस्कार', language: 'mr', voiceId: 'priya' };
    const [first, second] = await Promise.all([voice.speak(line), voice.speak(line)]);
    await voice.speak(line);
    expect(first).toEqual(second);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.sarvam.ai/text-to-speech/stream');
    expect(JSON.parse(String(init.body))).toMatchObject({ language_code: 'mr-IN', model: 'bulbul:v3', speaker: 'priya', text: 'नमस्कार' });
    await voice.speak({ ...line, slow: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('falls back to a voice of the language when the chosen one does not speak it', async () => {
    const fetchImpl = vi.fn(async () => audio());
    await voiceWith(fetchImpl as unknown as typeof fetch).speak({ text: 'x', language: 'mr', voiceId: 'aparna' });
    expect(JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body)).speaker).toBe('priya');
  });

  it('stops at the monthly allowance and gives back what a failed line took', async () => {
    process.env.VOICE_CHARACTERS_PER_MONTH = '10';
    let up = false;
    const fetchImpl = vi.fn(async () => (up ? audio() : new Response('no', { status: 500 })));
    const voice = voiceWith(fetchImpl as unknown as typeof fetch);
    await expect(voice.speak({ text: '12345678', language: 'en' })).rejects.toMatchObject({ code: 'VOICE_UNAVAILABLE' });
    up = true;
    await voice.speak({ text: '12345678', language: 'en' });
    await expect(voice.speak({ text: '123', language: 'en' })).rejects.toMatchObject({ code: 'VOICE_LIMIT' });
    await voice.speak({ text: '12', language: 'en' });
  });

  it('keeps only the newest audio that fits', () => {
    const cache = createAudioCache(5);
    cache.set('a', Buffer.from('123'));
    cache.set('b', Buffer.from('45'));
    cache.get('a');
    cache.set('c', Buffer.from('67'));
    expect(cache.get('b')).toBeNull();
    expect(cache.get('a')).not.toBeNull();
  });
});

describe('/api/voice', () => {
  it('says there is no voice service without a key, and never shows the key', async () => {
    const on = await request(app).get('/api/voice?language=hi');
    expect(on.body.enabled).toBe(true);
    expect(JSON.stringify(on.body)).not.toContain(KEY);
    delete process.env.VOICE_API_KEY;
    const off = await request(app).get('/api/voice');
    expect(off.body).toMatchObject({ enabled: false, voices: [] });
  });

  it('reads only for signed-in farmers, and refuses long text', async () => {
    expect((await request(app).post('/api/voice/speak').send({ text: 'hello', language: 'en' })).status).toBe(401);
    const token = supabase.signIn({ email: 'voice@example.test', name: 'Voice' });
    const auth = { Authorization: `Bearer ${token}` };
    expect((await request(app).post('/api/voice/speak').set(auth).send({ text: 'x'.repeat(601), language: 'en' })).status).toBe(400);
    delete process.env.VOICE_API_KEY;
    const none = await request(app).post('/api/voice/speak').set(auth).send({ text: 'hello', language: 'en' });
    expect(none.status).toBe(503);
    expect(none.body.code).toBe('VOICE_NOT_CONFIGURED');
  });

  it('counts spoken characters in the database', async () => {
    const quota = createQuota({ limits: {} });
    expect(await quota.takeCharacters(40, 50)).toBe(true);
    expect(await quota.takeCharacters(40, 50)).toBe(false);
    await quota.returnCharacters(15);
    const { rows } = await query("select count from ai_usage where subject = 'voice'");
    expect(Number(rows[0].count)).toBe(25);
  });
});
