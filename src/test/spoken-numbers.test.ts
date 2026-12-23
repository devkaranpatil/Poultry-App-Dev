/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { numbersIn } from '@/lib/spokenAnswers';

const require = createRequire(import.meta.url);
const { numbersAsDigits, readNumbers, tidy } = require('../../backend/services/spokenNumbers');
const values = (text: string) => readNumbers(tidy(text)).map((each: { value: number }) => each.value);

describe('numbers as they are said', () => {
  it.each([
    ['20m long', [20]],
    ['1,00,000 birds', [100000]],
    ['two thousand five hundred', [2500]],
    ['two and a half thousand', [2500]],
    ['डेढ़ लाख', [150000]],
    ['साढ़े तीन हजार', [3500]],
    ['दो हजार', [2000]],
    ['20 hazar', [20000]],
    ['20 by 8 metres', [20, 8]],
    ['3, 4', [3, 4]],
    ['make it longer', []],
  ])('reads "%s"', (text, expected) => {
    expect(values(text)).toEqual(expected);
  });

  it('does not take the "please" of "कर दो" for the number two', () => {
    expect(values('मुर्गियां 3000 कर दो')).toEqual([3000]);
    expect(values('मुर्गियां बढ़ा दो भाई')).toEqual([]);
    expect(values('दो शेड')).toEqual([2]);
  });

  it('writes numbers in digits and leaves "half" a word', () => {
    expect(numbersAsDigits('20 हजार महीना')).toBe('20000 महीना');
    expect(numbersAsDigits('डेढ़ लाख')).toBe('1.5 lakh');
    expect(numbersAsDigits('half the birds')).toBe('half the birds');
  });

  it.each(['50 thousand', 'डेढ़ लाख', 'साडेतीन लाख', '1,00,000', 'दहा हजार'])('reads "%s" as the setup questions do', (text) => {
    expect(values(text)).toEqual(numbersIn(text).map((each) => each.value));
  });
});
