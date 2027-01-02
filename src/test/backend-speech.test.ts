/** @vitest-environment node */
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { createSpeech, withLakhs, MAX_BYTES } = require('../../backend/services/speech');
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

// A stand-in for worker.py with the same protocol. The first sample says what it does.
const WORKER = `
let held = Buffer.alloc(0), head = null;
process.stdin.on('end', () => process.exit(0));
process.stdin.on('data', (d) => {
  held = Buffer.concat([held, d]);
  for (;;) {
    if (!head) {
      const at = held.indexOf(10);
      if (at < 0) return;
      head = JSON.parse(held.subarray(0, at)); held = held.subarray(at + 1);
    }
    if (held.length < head.bytes) return;
    const pcm = held.subarray(0, head.bytes); held = held.subarray(head.bytes);
    const { id, language } = head; head = null;
    const kind = pcm.readInt16LE(0);
    if (kind === 1) process.exit(1);
    if (kind === 2) continue;
    const answer = kind === 3 ? { id, error: 'failed' } : { id, text: language + ' ' + pcm.length + ' पाच ' + process.pid };
    process.stdout.write(JSON.stringify(answer) + '\\n');
  }
});`;
let folder = '';
const open: Array<{ close: () => void }> = [];
const speechWith = (options = {}) => {
  const speech = createSpeech({ command: process.execPath, args: [join(folder, 'worker.cjs')], ...options });
  open.push(speech);
  return speech;
};
const samples = (first: number, length = 1600) => {
  const pcm = Buffer.alloc(length * 2);
  pcm.writeInt16LE(first, 0);
  return pcm;
};

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'kukkut-speech-'));
  writeFileSync(join(folder, 'worker.cjs'), WORKER);
});
afterEach(() => open.splice(0).forEach((each) => each.close()));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe('the speech program', () => {
  it('answers several farmers from one process, each with their own words', async () => {
    const speech = speechWith();
    const [mr, hi] = await Promise.all([
      speech.transcribe({ pcm: samples(0, 1600), language: 'mr' }),
      speech.transcribe({ pcm: samples(0, 40_000), language: 'hi' }),
    ]);
    expect(mr).toMatch(/^mr 3200 पाच/);
    expect(hi).toMatch(/^hi 80000 पाच/);
    expect(mr.split(' ').pop()).toBe(hi.split(' ').pop());
  });

  it('starts again after the program stops', async () => {
    const speech = speechWith();
    await expect(speech.transcribe({ pcm: samples(1), language: 'en' })).rejects.toMatchObject({ code: 'SPEECH_UNAVAILABLE' });
    await expect(speech.transcribe({ pcm: samples(0), language: 'en' })).resolves.toMatch(/^en/);
  });

  it('gives up on a recording that takes too long, and goes on with the next', async () => {
    const speech = speechWith({ timeoutMs: 1500 });
    await expect(speech.transcribe({ pcm: samples(2), language: 'en' })).rejects.toMatchObject({ code: 'SPEECH_UNAVAILABLE' });
    await expect(speech.transcribe({ pcm: samples(0), language: 'en' })).resolves.toMatch(/^en/);
  });

  it('fails one recording without failing the others, and turns farmers away when too many wait', async () => {
    const speech = speechWith({ maxWaiting: 2 });
    const bad = speech.transcribe({ pcm: samples(3), language: 'en' });
    const good = speech.transcribe({ pcm: samples(0), language: 'en' });
    await expect(speech.transcribe({ pcm: samples(0), language: 'en' })).rejects.toMatchObject({ code: 'SPEECH_BUSY' });
    await expect(bad).rejects.toMatchObject({ code: 'SPEECH_UNAVAILABLE' });
    await expect(good).resolves.toMatch(/^en/);
  });

  it('says it is unavailable when the program is not installed', async () => {
    const speech = speechWith({ command: join(folder, 'no-such-python') });
    await expect(speech.transcribe({ pcm: samples(0), language: 'en' })).rejects.toMatchObject({ code: 'SPEECH_UNAVAILABLE' });
  });
});

describe('lakh, as an Indian voice says it in English', () => {
  it.each([
    ['I have ten lark rupees.', 'I have ten lakh rupees.'],
    ['Take a loan of five luck.', 'Take a loan of five lakh.'],
    ['Two and a half lunch.', 'Two and a half lakh.'],
    ['I have 15 larks', 'I have 15 lakhs'],
    ['Good luck with the lunch', 'Good luck with the lunch'],
  ])('%s', (heard, meant) => expect(withLakhs(heard)).toBe(meant));
});

// What the model wrote on 2027-01-02 for these sentences read by Microsoft's Indian voices. The last but one was said as
// "बाराशे", which the rules do not know in writing.
const HEARD = [
  ['en', 'I want five thousand birds', 'I want five thousand birds.'],
  ['en', 'I have ten lakh rupees', 'I have ten lark rupees.'],
  ['en', 'two acres of land', 'Two acres of land.'],
  ['en', 'Take a loan of five lakh', 'Take a loan of five luck.'],
  ['en', 'yes', 'Yes!'],
  ['hi', 'मुझे पाँच हज़ार मुर्गियाँ चाहिए', 'मुझे 5 हज़ार मुर्गियाँ चाहिए.'],
  ['hi', 'मेरे पास दस लाख रुपये हैं', 'मेरे पास 10 लाख रुपये हैं.'],
  ['hi', 'ढाई हज़ार ब्रॉयलर', 'ढाई हज़ार ब्रॉइलर.'],
  ['hi', 'मेरे पास दो एकड़ ज़मीन है', 'मेरे पास दो एकड़ ज़मीन है.'],
  ['hi', 'बारह सौ लेयर मुर्गियों का शेड बनाओ', '1200 लेयर मुर्गियों का शेड बनाओ.'],
  ['hi', 'हाँ', 'हाँ.'],
  ['mr', 'मला पाच हजार कोंबड्या हव्या आहेत', 'मला पाच हजार कोंबड्या हव्या आहेत.'],
  ['mr', 'माझ्याकडे दहा लाख रुपये आहेत', 'माझ्याकडे 10 लाख रुपये आहेत.'],
  ['mr', 'अडीच हजार ब्रॉयलर', 'अडीच हजार ब्रॉयलर.'],
  ['mr', 'माझ्याकडे दोन एकर जमीन आहे', 'माझ्याकडे दोन एकर जमीन आहे.'],
  ['mr', '1200 लेयर कोंबड्यांसाठी शेड बांधा', '1200 layer कोंबड्यांसाठी शेड बांधा.'],
  ['mr', 'हो', 'हो.'],
];

describe('the guide understands the heard words as it does the written ones', () => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
  const farm = { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
  const inShort = (text: string) => {
    const { kind, actions, question, proposals } = say({ text, ...farm, runCalculation: runPoultryCalculation });
    return { kind, actions, asks: question?.id, offers: proposals?.map((each: { config: unknown }) => each.config) };
  };
  it.each(HEARD)('%s: %s', (language, said, heard) => {
    const answer = inShort(said);
    expect(answer.kind).not.toBe('invalid');
    expect(inShort(language === 'en' ? withLakhs(heard) : heard)).toEqual(answer);
  });
});

describe('/api/voice/transcribe', () => {
  const send = (pcm: Buffer, language = 'mr') => request(app).post(`/api/voice/transcribe?language=${language}`).set('Content-Type', 'application/octet-stream').send(pcm);
  const setUp = () => {
    process.env.SPEECH_PYTHON = process.execPath;
    process.env.SPEECH_WORKER = join(folder, 'worker.cjs');
  };
  afterEach(() => {
    process.env.SPEECH_PYTHON = 'off';
    delete process.env.SPEECH_WORKER;
  });
  afterAll(() => {
    require('../../backend/routes/voice').speech.close();
    delete process.env.SPEECH_PYTHON;
  });

  it('needs the speech program, and says whether it is there', async () => {
    process.env.SPEECH_PYTHON = 'off';
    expect((await request(app).get('/api/voice')).body.hears).toBe(false);
    const none = await send(samples(0));
    expect(none.status).toBe(503);
    expect(none.body.code).toBe('SPEECH_UNAVAILABLE');
    setUp();
    expect((await request(app).get('/api/voice')).body.hears).toBe(true);
  });

  it('writes down what a visitor said, without signing in', async () => {
    setUp();
    const answer = await send(samples(0));
    expect(answer.status).toBe(200);
    expect(answer.body.text).toMatch(/^mr 3200/);
  });

  it('refuses what is not a short recording in one of the app’s languages', async () => {
    setUp();
    expect((await send(Buffer.alloc(0))).status).toBe(400);
    expect((await send(Buffer.alloc(3201))).status).toBe(400);
    expect((await send(samples(0), 'fr')).status).toBe(400);
    expect((await send(Buffer.alloc(MAX_BYTES + 2))).status).toBe(413);
    expect((await request(app).post('/api/voice/transcribe?language=en').send({ text: 'hello' })).status).toBe(400);
  });
});
