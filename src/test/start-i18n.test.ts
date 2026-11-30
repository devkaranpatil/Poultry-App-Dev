import { describe, expect, it } from 'vitest';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';

const startKeys = Object.keys(messages.en).filter((key) => key.startsWith('start.'));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('setup questions wording', () => {
  it('covers the screens and the result', () => {
    expect(startKeys.length).toBeGreaterThan(90);
  });

  it.each([['Hindi', hi], ['Marathi', mr]] as const)('gives every start.* key in %s with the same placeholders', (_name, dict) => {
    const missing = startKeys.filter((key) => !dict[key]);
    expect(missing).toEqual([]);
    for (const key of startKeys) expect(placeholders(dict[key]), key).toEqual(placeholders(messages.en[key]));
  });
});
