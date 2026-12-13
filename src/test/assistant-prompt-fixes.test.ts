// The prompt fixes for the answers the 2026-12-13 hosted evaluation got wrong or only half right.
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { buildProjectFacts, chatGuidance } = require('../../backend/services/assistant/prompt');
const planner = require('../../backend/services/poultry/planner');

const smallFarm = () => {
  const e = planner.evaluate({ state: 'Maharashtra', district: 'Nagpur', birdType: 'broiler' }, 1000);
  return buildProjectFacts(e.config, e.result);
};

describe('what the assistant is told about the project', () => {
  it("names the planner's shed rate and whose rate it is", () => {
    const facts = smallFarm();
    expect(facts.shedRate).toContain('Rs 319 per sq ft');
    expect(facts.shedRate).toContain('NABARD Unit Cost 2023-24, Jharkhand');
  });

  it('lists the CPCB distances for farms above 5,000 birds, apart from this farm', () => {
    const facts = smallFarm();
    expect(facts.siting.forFarmsAbove5000Birds).toContain('residential zones');
    expect(facts.siting.forFarmsAbove5000Birds).toContain('at least 500 m');
    expect(facts.siting.rulesForThisFarm.join(' ')).not.toContain('500 m');
  });
});

describe('the greeting rule', () => {
  it('goes with a short message that could be a greeting', () => {
    expect(chatGuidance('Thanks!')).toContain('greeting');
    expect(chatGuidance('नमस्ते')).toContain('greeting');
  });

  it('is left out of a real question, so it cannot be repeated in the answer', () => {
    expect(chatGuidance('What if I keep 5,000 broilers?')).not.toContain('greeting');
    expect(chatGuidance('How much floor space does a broiler need on deep litter?')).not.toContain('greeting');
  });
});
