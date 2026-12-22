/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { planFarm } = require('../../backend/services/poultry/planner');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');
const { bargain } = require('../../backend/services/bargain');

interface Option { kind: string; plan: { birds: number; config: Record<string, unknown>; land: { fits: boolean } | null; ownMoneyInr: number }; figures: { annualProfitInr: number } }
const plan = (input: object) => planFarm({ state: 'Tamil Nadu', district: 'Namakkal', ...input }) as { kind: string; options: Option[] };
const broilers = plan({ birdType: 'broiler', birds: 5000 }).options[0].plan.config;
const ask = (text: string, config: object = broilers, extra: object = {}) => bargain({ text, config, runCalculation: runPoultryCalculation, ...extra });
const profitOf = (p: { figures: { annualProfitInr: number } }) => p.figures.annualProfitInr;

describe('three farms to choose from', () => {
  it('offers contract farming and another bird beside a broiler farm that loses money', () => {
    const { options } = plan({ birdType: 'broiler', birds: 5000, state: 'Maharashtra', district: 'Pune' });
    expect(options.map((o) => o.kind)).toEqual(['asked', 'contract', 'bird']);
    expect(profitOf(options[0])).toBeLessThan(0);
    expect(profitOf(options[1])).toBeGreaterThan(0);
    expect(profitOf(options[2])).toBeGreaterThan(0);
  });

  it('offers a smaller and a bigger farm where there is no contract', () => {
    expect(plan({ birdType: 'layer-cage', birds: 5000 }).options.map((o) => o.kind)).toEqual(['asked', 'smaller', 'bigger']);
  });

  it('never offers a farm the money or the land does not cover', () => {
    const { options } = plan({ birdType: 'layer-cage', budgetInr: 2_000_000, loan: 'no', land: { acres: 0.25 } });
    expect(options.length).toBeGreaterThan(1);
    for (const option of options) {
      expect(option.plan.ownMoneyInr).toBeLessThanOrEqual(2_000_000);
      expect(option.plan.land?.fits).toBe(true);
    }
  });
});

describe('bargaining in plain words', () => {
  it.each([
    ['2500 birds', 2500],
    ['पक्षी 3000 करा', 3000],
    ['500 fewer birds', 4506],
    ['half the birds', 2500],
  ])('"%s" is the whole farm, however many sheds it has', (text, birds) => {
    const [asked] = ask(text).proposals;
    expect(asked.figures.birds).toBeGreaterThanOrEqual(birds);
    expect(asked.figures.birds).toBeLessThan(birds * 1.03);
  });

  it.each(['fewer birds, but keep the profit', 'मुर्गियां कम करो लेकिन मुनाफा उतना ही रखो'])('says plainly when "%s" cannot be had', (text) => {
    const answer = ask(text);
    expect(answer.note).toBe('cannot-have-both');
    expect(answer.proposals[0].figures.birds).toBeLessThan(answer.now.birds);
    expect(profitOf(answer.proposals[0])).toBeLessThan(answer.now.annualProfitInr);
  });

  it('finds a way that keeps the profit when there is one', () => {
    const pune = plan({ birdType: 'broiler', birds: 5000, state: 'Maharashtra', district: 'Pune' }).options[0].plan.config;
    const answer = ask('fewer birds with more profit', pune);
    expect(answer.proposals.some((p: { kind: string }) => p.kind === 'contract' || p.kind === 'bird')).toBe(true);
    expect(profitOf(answer.proposals[1] ?? answer.proposals[0])).toBeGreaterThan(answer.now.annualProfitInr);
  });

  it.each(['make it cheaper', 'खर्च कमी करा', 'lower cost without losing profit'])('"%s" gives only farms that cost less', (text) => {
    const answer = ask(text);
    expect(answer.proposals.length).toBeGreaterThan(0);
    for (const p of answer.proposals) expect(p.figures.financedCostInr).toBeLessThan(answer.now.financedCostInr);
    if (text.includes('without')) for (const p of answer.proposals) expect(profitOf(p)).toBeGreaterThanOrEqual(answer.now.annualProfitInr * 0.995);
  });

  it('does not call a new roof a way to earn more', () => {
    const answer = ask('more profit');
    expect(answer.proposals.map((p: { kind: string }) => p.kind)).not.toContain('roof');
    for (const p of answer.proposals) expect(profitOf(p)).toBeGreaterThan(answer.now.annualProfitInr);
  });

  it.each(['I only have 15 lakh', 'मेरे पास सिर्फ 15 लाख है'])('"%s" fits the farm to the money', (text) => {
    for (const p of ask(text).proposals) expect(p.figures.financedCostInr).toBeLessThanOrEqual(1_500_000);
  });

  it('reads a monthly income as twelve times that in a year', () => {
    for (const p of ask('I want to earn 1 lakh a month').proposals) expect(profitOf(p)).toBeGreaterThanOrEqual(1_200_000);
  });

  it('changes one price and leaves the shed alone', () => {
    const [p] = ask('feed at 45').proposals;
    expect(p.assumptions.feedInrPerKg).toBe(45);
    expect(p.changes).toHaveLength(1);
  });

  it.each(['why is the profit low?', 'what is bird flu', 'hello', 'I do not want contract farming'])('leaves "%s" to the advisor', (text) => {
    expect(ask(text).kind).toBe('unclear');
  });

  it('says when a farm needs more land than there is', () => {
    expect(ask('20000 birds', broilers, { land: { acres: 0.1 } }).proposals[0].land.fits).toBe(false);
  });

  it('refuses a shed the bird is not kept in, with the reason', () => {
    const answer = ask('environment controlled shed', plan({ birdType: 'layer-floor', birds: 500 }).options[0].plan.config);
    expect(answer).toMatchObject({ note: 'not-possible', proposals: [] });
    expect(answer.reason).toBeTruthy();
  });

  it('answers over the API in the shape the app keeps', async () => {
    const ok = await request(app).post('/api/farm/bargain').send({ text: 'fewer birds', config: broilers });
    expect(ok.status).toBe(200);
    expect(ok.body.data.proposals[0].config.state).toBe('Tamil Nadu');
    expect(ok.body.data.proposals[0].config.stateName).toBeUndefined();
    expect((await request(app).post('/api/farm/bargain').send({ text: '', config: broilers })).status).toBe(400);
    expect((await request(app).post('/api/farm/bargain').send({ text: 'x'.repeat(501), config: broilers })).status).toBe(400);
  });
});
