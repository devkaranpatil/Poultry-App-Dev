/** @vitest-environment node */
import { createRequire } from 'module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { classifyAnswer, contextKeys, createAnswerCache, normalizeQuestion } = require('../../backend/services/assistant/answerCache');
const { connectDb, closeDb, query } = require('../../backend/config/db');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

// Hand-made embeddings: the first two questions mean the same, the third does not.
const VECTORS: Record<string, number[]> = {
  'What is the NLM subsidy?': [1, 0, 0],
  'How much is the NLM subsidy?': [0.98, 0.2, 0],
  'Broiler vaccine schedule?': [0, 1, 0],
  'Is my shed profitable?': [0, 0, 1],
  'Is a monitor roof good?': [0, 0.7, 0.7],
  'Is a monitor roof good for my shed?': [0, 0.71, 0.7],
};
const embed = async (texts: string[]) => texts.map((text) => VECTORS[text] ?? [0.1, 0.1, 0.1]);

const farm = (state: string, birds: number) => ({
  location: { state, district: 'X' },
  flock: { birdType: 'broiler', birds },
  money: { profitInr: birds * 10 },
});
const nagpur = farm('Maharashtra', 1076);
const pune = farm('Maharashtra', 4000);
const patna = farm('Bihar', 1076);

const sourcesText = 'NLM-EDP gives 50% capital subsidy up to Rs 25 lakh for a poultry unit.';
const generalAnswer = 'NLM-EDP pays 50% of the project cost, up to Rs 25 lakh [1].';

let clock = new Date('2026-11-28T10:00:00Z');
const cache = (extra: Json = {}) =>
  createAnswerCache({ embed, now: () => clock, versionTag: 'v1', enabled: () => true, ...extra });

const saveGeneral = (c: Json, facts: Json, question = 'What is the NLM subsidy?', language = 'English') =>
  c.save({ question, language, facts, answer: generalAnswer, trailer: { sources: [] }, provider: 'primary', model: 'primary:qwen', sourcesText });

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite:memory';
  await connectDb();
}, 60_000);

afterAll(async () => {
  await closeDb();
});

describe('helpers', () => {
  it('normalises case, punctuation and spacing, and keeps Devanagari', () => {
    expect(normalizeQuestion('  What is the NLM   subsidy?? ')).toBe('what is the nlm subsidy');
    expect(normalizeQuestion('NLM अनुदान कितना है?')).toBe('nlm अनुदान कितना है');
  });

  it('treats answers about "my"/"your" farm, or with figures not in the sources, as project answers', () => {
    expect(classifyAnswer({ question: 'Is my shed profitable?', answer: 'Yes.', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'Roof?', answer: 'Your shed needs a monitor roof.', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'मेरा मुनाफा?', answer: 'ठीक है', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'Profit?', answer: 'About Rs 1,23,000 a year.', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'What is NLM?', answer: generalAnswer, sourcesText })).toBe('general');
  });

  it('also treats I/we/this-shed wording, single digits, Devanagari digits and the district as project answers', () => {
    expect(classifyAnswer({ question: 'Should I add foggers?', answer: 'Foggers help in severe heat.', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'Foggers?', answer: 'This shed needs foggers.', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'Payback?', answer: 'It pays back in 3 years.', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'भुगतान?', answer: 'भुगतान ७ साल में', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'अपने शेड में पंखे?', answer: 'हाँ', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'Heat?', answer: 'Nagpur gets severe heat.', sourcesText, facts: { location: { district: 'Nagpur' } } })).toBe('project');
  });

  it('keys general answers by language, state and bird, and project answers by every figure', () => {
    const keys = contextKeys({ language: 'English', facts: nagpur });
    expect(keys.general).toBe('g|English|Maharashtra|broiler');
    expect(keys.project).not.toBe(contextKeys({ language: 'English', facts: pune }).project);
  });
});

describe('createAnswerCache', () => {
  it('shares a general answer with every farm of the same state and bird, not with another state', async () => {
    const c = cache();
    const id = await saveGeneral(c, nagpur);
    expect(id).toBeTruthy();
    const hit = await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: pune });
    expect(hit).toMatchObject({ id, answer: generalAnswer, provider: 'primary', kind: 'general' });
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: patna })).toBeNull();
  });

  it('never gives one farm the project answer of another', async () => {
    const c = cache();
    await c.save({
      question: 'Is my shed profitable?', language: 'English', facts: nagpur,
      answer: 'Your shed makes Rs 10,760 a year.', trailer: {}, provider: 'primary', model: 'm', sourcesText,
    });
    expect(await c.lookup({ question: 'Is my shed profitable?', language: 'English', facts: nagpur })).not.toBeNull();
    expect(await c.lookup({ question: 'Is my shed profitable?', language: 'English', facts: pune })).toBeNull();
  });

  it('finds a question asked in other words, and not an unrelated one', async () => {
    const c = cache();
    await saveGeneral(c, farm('Gujarat', 500));
    const gujarat = farm('Gujarat', 800);
    expect(await c.lookup({ question: 'How much is the NLM subsidy?', language: 'English', facts: gujarat })).not.toBeNull();
    expect(await c.lookup({ question: 'Broiler vaccine schedule?', language: 'English', facts: gujarat })).toBeNull();
  });

  it('does not match below the similarity threshold', async () => {
    const c = cache({ threshold: 0.999 });
    await saveGeneral(c, farm('Kerala', 500));
    expect(await c.lookup({ question: 'How much is the NLM subsidy?', language: 'English', facts: farm('Kerala', 600) })).toBeNull();
  });

  it('does not answer in another language', async () => {
    const c = cache();
    await saveGeneral(c, farm('Punjab', 500));
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'Hindi', facts: farm('Punjab', 500) })).toBeNull();
  });

  it('forgets answers after 30 days and when the prompt or documents change', async () => {
    const c = cache();
    await saveGeneral(c, farm('Assam', 500));
    const assam = farm('Assam', 700);
    expect(await cache({ versionTag: 'v2' }).lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: assam })).toBeNull();
    clock = new Date('2026-12-29T10:00:00Z');
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: assam })).toBeNull();
    clock = new Date('2026-11-28T10:00:00Z');
  });

  it('removes an answer marked unhelpful', async () => {
    const c = cache();
    const id = await saveGeneral(c, farm('Goa', 500));
    expect(await c.feedback(id, 'down')).toBe(true);
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: farm('Goa', 500) })).toBeNull();
    const { rows } = await query('select removed, flagged_at from ai_answer_cache where id = $1', [id]);
    expect(rows[0].removed).toBe(true);
    expect(rows[0].flagged_at).not.toBeNull();
  });

  it('counts questions and lists the most asked per language', async () => {
    const c = cache();
    for (let i = 0; i < 3; i += 1) await c.recordQuestion({ question: 'What is the NLM subsidy?', locale: 'en', state: 'Bihar', district: 'Patna', birdType: 'broiler' });
    await c.recordQuestion({ question: 'Broiler vaccine schedule?', locale: 'en', state: 'Bihar', district: 'Patna', birdType: 'broiler' });
    await c.recordQuestion({ question: 'टीका कब?', locale: 'hi', state: 'Bihar', district: 'Patna', birdType: 'broiler' });
    const top = await c.topQuestions('en', 50);
    expect(top[0]).toMatchObject({ question: 'What is the NLM subsidy?', asked: 3, state: 'Bihar', district: 'Patna', birdType: 'broiler' });
    expect(top.map((row: Json) => row.question)).not.toContain('टीका कब?');
  });

  it('never answers a personal question from a shared general entry', async () => {
    const c = cache();
    await c.save({
      question: 'Is a monitor roof good?', language: 'English', facts: farm('Haryana', 500),
      answer: 'A monitor roof keeps sheds cooler [1].', trailer: {}, provider: 'primary', model: 'm', sourcesText,
    });
    expect(await c.lookup({ question: 'Is a monitor roof good for my shed?', language: 'English', facts: farm('Haryana', 900) })).toBeNull();
  });

  it('does nothing when switched off', async () => {
    const c = cache({ enabled: () => false });
    expect(await saveGeneral(c, farm('Sikkim', 500))).toBeNull();
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: farm('Sikkim', 500) })).toBeNull();
  });
});
