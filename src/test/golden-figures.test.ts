/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import golden from './fixtures/golden-figures.json';

const require = createRequire(import.meta.url);
const { runPoultryCalculation: run } = require('../../backend/services/poultry/calculator');
const { simulatePoultryRisk } = require('../../backend/services/risk/poultryRisk');

/**
 * The full figures of 21 farms, recorded on 2026-12-27 from the code before land, ids and several houses of one bird
 * (docs/superpowers/plans/2026-12-27-land-and-houses.md). A farm of that day keeps every one of them: an answer may
 * gain the keys named here and change nothing else. Do not record the file again to make a change pass.
 */
const NEW_KEYS: string[] = ['flock.crowding', 'farm.kinds[].id'];

/** What differs from the recorded answer: changed or lost values, and keys that are new and not expected. */
function differences(old: unknown, now: unknown, path = ''): string[] {
  if (old === null || typeof old !== 'object' || now === null || typeof now !== 'object') return Object.is(old, now) ? [] : [`${path}: ${JSON.stringify(old)} is now ${JSON.stringify(now)}`];
  const [from, to] = [old as Record<string, unknown>, now as Record<string, unknown>];
  if (Array.isArray(old) && old.length !== (now as unknown[]).length) return [`${path}: ${old.length} entries are now ${(now as unknown[]).length}`];
  const at = (key: string) => (path ? `${path}.${key}` : key);
  const added = Object.keys(to).filter((key) => !(key in from) && !NEW_KEYS.includes(at(key).replace(/\.\d+(?=\.|$)/g, '[]'))).map((key) => `${at(key)} is new`);
  return [...added, ...Object.keys(from).flatMap((key) => (key in to ? differences(from[key], to[key], at(key)) : [`${at(key)} is gone`]))];
}
/** As the browser receives it. */
const sent = (value: unknown) => JSON.parse(JSON.stringify(value));

interface Answer { config: { birdType: string }; result: { flock: { birds: number }; financedCost: number; assumptions: object } }
const forRisk = ({ config, result }: Answer) => ({ birdType: config.birdType, flockSize: result.flock.birds, projectCost: result.financedCost, assumptions: result.assumptions });

describe('the figures of farms from before houses and land', () => {
  it.each(golden.map((farm) => [farm.name, farm] as const))('%s', (_name, farm) => {
    const answer = run(farm.config, farm.assumptions);
    expect(answer.errors).toBeUndefined();
    expect(differences(farm.result, sent(answer.result))).toEqual([]);
    const risk = simulatePoultryRisk({ ...forRisk(answer), others: (answer.kinds ?? []).slice(1).map(forRisk), trials: 500, years: 5, seed: 7 });
    expect(differences(farm.risk, sent(risk))).toEqual([]);
  });
});
