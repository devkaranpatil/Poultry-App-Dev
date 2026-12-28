import { readNumber, westernDigits } from '@/lib/startAnswers';

/* How a figure typed into the Land part and the parts beside it is read. */

/** Commas only between thousands ("20,000", "1,00,000"): "1,5" is not 15. */
const THOUSANDS = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/;

/** Words beside the figure ("2 acre"), a comma for a point, or two points: the farmer is told to type the number only. */
export function moreThanANumber(text: string) {
  const typed = westernDigits(text).replace(/\s/g, '');
  if (!/\d/.test(typed)) return false;
  return /[^\d.,+-]/.test(typed) || (typed.includes(',') && !THOUSANDS.test(typed)) || typed.split('.').length > 2;
}

/** A typed number: null when the field is empty, NaN when it is no number above 0. With `zero`, 0 is a number too. */
export function typedNumber(text: string, zero = false): number | null {
  if (moreThanANumber(text)) return NaN;
  const value = readNumber(text);
  if (value === null) return null;
  return Number.isFinite(value) && (value > 0 || (zero && value === 0)) ? value : NaN;
}
