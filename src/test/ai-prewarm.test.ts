/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { outcomeOf, selectPrewarmJobs } = require('../../backend/scripts/prewarmCache');

describe('outcomeOf', () => {
  it('sorts each reply, and spots the local model so the run can stop', () => {
    expect(outcomeOf(true, { cached: true, provider: 'primary' })).toBe('cached');
    expect(outcomeOf(true, { cacheId: 'x', provider: 'primary' })).toBe('stored');
    expect(outcomeOf(true, { cacheId: null, provider: 'primary' })).toBe('notStored');
    expect(outcomeOf(true, { cacheId: null, provider: 'local' })).toBe('local');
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
      config: { ...baseProject, state: 'Bihar', district: 'Patna', birdType: 'layer' },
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
});
