// How a figure of the land is read and said, shared by the land's screens. Commas only between thousands ("20,000",
// "1,00,000"), as the Land part of the farm reads them.
import { formatNumber } from '@/lib/format';
import { SQM_PER_ACRE, SQM_PER_GUNTHA, SQM_PER_HECTARE, SQM_PER_SQFT, readNumber, westernDigits, type StartAnswers } from '@/lib/startAnswers';

export type Unit = StartAnswers['landUnit'];
export const UNITS: Record<Unit, number> = { acres: SQM_PER_ACRE, guntha: SQM_PER_GUNTHA, hectares: SQM_PER_HECTARE, sqft: SQM_PER_SQFT };

export type Translate = (key: string, vars?: Record<string, string | number>) => string;

const THOUSANDS = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/;

/** The figure typed: null when the field is empty, NaN when it is not a number of 0 or more alone. */
export function typedFigure(text: string): number | null {
  const typed = westernDigits(text).replace(/[\s₹]/g, '');
  if (typed === '') return null;
  if (!/^[\d.,]+$/.test(typed) || (typed.includes(',') && !THOUSANDS.test(typed)) || typed.split('.').length > 2) return NaN;
  const value = readNumber(typed);
  return value !== null && Number.isFinite(value) ? value : NaN;
}

export interface Range {
  min: number;
  max: number;
}

/** Why the text is not taken, in words; null when it is good or empty. */
export function figureProblem(text: string, range: Range, t: Translate): string | null {
  const value = typedFigure(text);
  if (value === null) return null;
  if (Number.isNaN(value)) return t('land.screen.numberOnly');
  return value < range.min || value > range.max ? t('land.cost.range', { min: formatNumber(range.min), max: formatNumber(range.max) }) : null;
}

export const inUnit = (sqm: number, unit: Unit) => Math.round((sqm / UNITS[unit]) * 100) / 100;
