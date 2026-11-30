import { describe, expect, it } from 'vitest';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';

const NEW_START = ['start.result.openFarm', 'start.result.save', 'start.result.lengthDefault', 'start.result.invalid', 'start.chip.lakh', 'start.chip.thousand'];
const keys = [...Object.keys(messages.en).filter((key) => key.startsWith('farm.')), ...NEW_START];
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('farm sections wording', () => {
  it('covers the home, the sections and Ask AI', () => {
    expect(keys.length).toBeGreaterThan(90);
  });

  it.each([['Hindi', hi], ['Marathi', mr]] as const)('gives every key in %s with the same placeholders', (_name, dict) => {
    expect(keys.filter((key) => !dict[key])).toEqual([]);
    for (const key of keys) expect(placeholders(dict[key]), key).toEqual(placeholders(messages.en[key]));
  });
});
