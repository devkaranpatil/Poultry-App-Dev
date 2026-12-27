/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { outcomeOf, selectPrewarmJobs } = require('../../backend/scripts/prewarmCache');
const { runCalculation } = require('../../backend/routes/farm');
const evalSet = require('../../datasets/eval/assistant-questions.json');
const { liftUserLimits } = require('../../backend/scripts/lib/aiScriptServer');

describe('liftUserLimits', () => {
  it('overrides the per-user limits that backend/.env sets, so a script asking many questions is not refused', () => {
    const env: Record<string, string> = { AI_RATE_LIMIT_MAX: '30', AI_DAILY_QUESTIONS_PER_USER: '30', AI_HOSTED_CALLS_PER_MONTH: '3000' };
    liftUserLimits(env);
    expect(env.AI_RATE_LIMIT_MAX).toBe('100000');
    expect(env.AI_DAILY_QUESTIONS_PER_USER).toBe('100000');
    expect(env.AI_HOSTED_CALLS_PER_MONTH).toBe('3000'); // the monthly budget still protects the free tier
  });
});

describe('outcomeOf', () => {
  it('sorts each reply, whichever model wrote it', () => {
    expect(outcomeOf(true, { cached: true, provider: 'primary' })).toBe('cached');
    expect(outcomeOf(true, { cacheId: 'x', provider: 'primary' })).toBe('stored');
    expect(outcomeOf(true, { cacheId: null, provider: 'primary' })).toBe('notStored');
    // The server's own model is the main one: its answers are stored like any other, not a sign to stop.
    expect(outcomeOf(true, { cacheId: 'y', provider: 'local' })).toBe('stored');
    expect(outcomeOf(true, { cacheId: null, provider: 'local' })).toBe('notStored');
    expect(outcomeOf(false, {})).toBe('failed');
  });
});

const baseProject = { length: 14, width: 7, birdType: 'broiler', state: 'Maharashtra', district: 'Pune' };

describe('selectPrewarmJobs', () => {
  it('asks each popular question for the state, district and bird it was asked about', () => {
    const jobs = selectPrewarmJobs(
      { en: [{ question: 'What is NLM?', state: 'Bihar', district: 'Patna', birdType: 'layer', asked: 9 }], hi: [], mr: [] },
      baseProject,
      { saleInrPerKg: 100 }
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ locale: 'en', question: 'What is NLM?' });
    expect(jobs[0].body).toEqual({
      config: { ...baseProject, state: 'Bihar', district: 'Patna', birdType: 'layer', feedingSystem: 'manual' },
      assumptions: { saleInrPerKg: 100 },
      locale: 'en',
      messages: [{ role: 'user', content: 'What is NLM?' }],
    });
  });

  it('keeps the sample farm where a question has no state or bird recorded', () => {
    const [job] = selectPrewarmJobs({ mr: [{ question: 'अनुदान?', state: '', district: '', birdType: '', asked: 2 }] }, baseProject, undefined);
    expect(job.body.config).toEqual(baseProject);
    expect(job.body).not.toHaveProperty('assumptions');
  });

  it('keeps the sample farm\'s place where only a district was recorded, as it may be in another state', () => {
    const [job] = selectPrewarmJobs({ en: [{ question: 'Who are you?', state: '', district: 'Shimla', birdType: 'broiler', asked: 1 }] }, baseProject);
    expect(job.body.config).toMatchObject({ state: 'Maharashtra', district: 'Pune' });
  });

  it('drops the sample district where a question has a state but no district', () => {
    const [job] = selectPrewarmJobs({ en: [{ question: 'Subsidy?', state: 'Bihar', district: '', birdType: '', asked: 1 }] }, baseProject);
    expect(job.body.config).toMatchObject({ state: 'Bihar', district: '' });
  });

  it.each(['broiler', 'layer-cage', 'layer-floor', 'desi'])('makes a farm the planner accepts for %s', (birdType) => {
    const [job] = selectPrewarmJobs({ en: [{ question: 'Cost?', state: 'Bihar', district: 'Patna', birdType, asked: 1 }] }, evalSet.project);
    expect(runCalculation(job.body.config, {}).errors).toBeFalsy();
  });
});
