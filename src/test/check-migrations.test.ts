/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { migrationNames, missingMigrations } = require('../../backend/scripts/checkMigrations');

describe('checkMigrations', () => {
  it('reads every migration file as its name without the timestamp, in order', () => {
    const names: string[] = migrationNames();
    expect(names[0]).toBe('initial_schema');
    expect(names).toContain('ai_usage');
    expect(names).toContain('ai_answer_cache');
    expect(names.every((name) => !/^\d/.test(name) && !name.endsWith('.sql'))).toBe(true);
  });

  it('matches by name, so a migration applied under a later timestamp still counts', () => {
    expect(missingMigrations(['initial_schema', 'ai_usage'], ['ai_usage', 'initial_schema'])).toEqual([]);
  });

  it('lists the migrations the database has not applied', () => {
    expect(missingMigrations(['initial_schema', 'ai_usage', 'ai_answer_cache'], ['initial_schema'])).toEqual([
      'ai_usage',
      'ai_answer_cache',
    ]);
  });
});
