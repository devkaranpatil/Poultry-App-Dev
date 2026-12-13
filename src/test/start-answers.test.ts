import { beforeEach, describe, expect, it } from 'vitest';
import {
  EMPTY_ANSWERS,
  birdTypeOf,
  canLeave,
  goalErrors,
  landErrors,
  landSqm,
  loadStartAnswers,
  parseAmount,
  saveStartAnswers,
  stepsFor,
  toPlanRequest,
  type StartAnswers,
} from '@/lib/startAnswers';

const base: StartAnswers = { ...EMPTY_ANSWERS, goal: 'meat', state: 'Maharashtra', district: 'Pune' };

beforeEach(() => window.localStorage.clear());

describe('parseAmount', () => {
  it('reads plain numbers, Indian and spaced grouping', () => {
    expect(parseAmount('500', { max: 1e9 })).toEqual({ value: 500 });
    expect(parseAmount('1,00,000', { max: 1e9 })).toEqual({ value: 100000 });
    expect(parseAmount(' 5 000 ', { max: 1e9 })).toEqual({ value: 5000 });
  });
  it('treats empty as not given', () => {
    expect(parseAmount('', { max: 10 })).toEqual({});
    expect(parseAmount('   ', { max: 10 })).toEqual({});
  });
  it('rejects zero, negatives, text, fractions of a bird and huge numbers', () => {
    expect(parseAmount('0', { max: 10 }).error).toBe('positive');
    expect(parseAmount('-5', { max: 10 }).error).toBe('positive');
    expect(parseAmount('abc', { max: 10 }).error).toBe('positive');
    expect(parseAmount('12.5', { integer: true, max: 100 }).error).toBe('whole');
    expect(parseAmount('11', { max: 10 }).error).toBe('tooBig');
  });
});

describe('which screens', () => {
  it('asks about a loan only when money is given', () => {
    expect(stepsFor(base)).toEqual(['bird', 'goals', 'place', 'land']);
    expect(stepsFor({ ...base, budget: '500000' })).toEqual(['bird', 'goals', 'loan', 'place', 'land']);
    expect(stepsFor({ ...base, budget: 'abc' })).toEqual(['bird', 'goals', 'place', 'land']);
  });

  it('needs a bird, cages or floor for eggs, a loan answer, a state and district', () => {
    expect(canLeave('bird', { ...base, goal: null })).toBe(false);
    expect(canLeave('bird', { ...base, goal: 'eggs' })).toBe(false);
    expect(canLeave('bird', { ...base, goal: 'eggs', layerHousing: 'floor' })).toBe(true);
    expect(canLeave('loan', { ...base, budget: '500000' })).toBe(false);
    expect(canLeave('loan', { ...base, budget: '500000', loan: 'unsure' })).toBe(true);
    expect(canLeave('place', { ...base, district: '' })).toBe(false);
    expect(canLeave('goals', { ...base, birds: '-1' })).toBe(false);
    expect(canLeave('goals', base)).toBe(true);
    expect(canLeave('land', { ...base, landUnit: 'hectares', landHectares: '-1' })).toBe(false);
    expect(canLeave('land', { ...base, landUnit: 'hectares', landHectares: '0.5' })).toBe(true);
    expect(canLeave('land', { ...base, landUnit: 'sqft', landSqft: '30000000' })).toBe(false);
    expect(canLeave('land', { ...base, landUnit: 'sqft', landSqft: '20,000' })).toBe(true);
  });
});

describe('field errors', () => {
  it('flags only the bad goal field', () => {
    expect(goalErrors({ ...base, birds: '12.5', budget: '500000', income: '0' })).toEqual({ birds: 'whole', income: 'positive' });
  });
  it('checks only the land unit in use', () => {
    expect(landErrors({ ...base, landUnit: 'acres', landAcres: '-1', landGuntha: 'x' })).toEqual({ acres: 'positive' });
  });
});

describe('toPlanRequest', () => {
  it('maps the cards to bird types', () => {
    expect(birdTypeOf({ ...base, goal: 'meat' })).toBe('broiler');
    expect(birdTypeOf({ ...base, goal: 'desi' })).toBe('desi');
    expect(birdTypeOf({ ...base, goal: 'eggs', layerHousing: 'cage' })).toBe('layer-cage');
    expect(birdTypeOf({ ...base, goal: 'eggs', layerHousing: 'floor' })).toBe('layer-floor');
    expect(birdTypeOf({ ...base, goal: 'eggs' })).toBeNull();
  });

  it('sends only what was given', () => {
    expect(toPlanRequest(base)).toEqual({ birdType: 'broiler', state: 'Maharashtra', district: 'Pune' });
    expect(toPlanRequest({ ...base, birds: '1,000', budget: '500000', loan: 'no', income: '25000' })).toEqual({
      birdType: 'broiler', state: 'Maharashtra', district: 'Pune', birds: 1000, budgetInr: 500000, loan: 'no', incomeMonthlyInr: 25000,
    });
  });

  it('drops a stale loan answer once the money is removed', () => {
    expect(toPlanRequest({ ...base, budget: '', loan: 'yes' })).toEqual({ birdType: 'broiler', state: 'Maharashtra', district: 'Pune' });
  });

  it('sends land in the unit chosen, and none when skipped', () => {
    expect(toPlanRequest({ ...base, landUnit: 'acres', landAcres: '2' })?.land).toEqual({ acres: 2 });
    expect(toPlanRequest({ ...base, landUnit: 'guntha', landGuntha: '20' })?.land).toEqual({ guntha: 20 });
    expect(toPlanRequest({ ...base, landUnit: 'hectares', landHectares: '2' })?.land).toEqual({ areaSqm: 20000 });
    expect(toPlanRequest({ ...base, landUnit: 'sqft', landSqft: '10000' })?.land?.areaSqm).toBeCloseTo(929.0304);
    expect(toPlanRequest({ ...base, landUnit: 'acres', landAcres: '2', landSkipped: true })?.land).toBeUndefined();
  });

  it('returns null for anything the planner must not be called with', () => {
    expect(toPlanRequest({ ...base, birds: 'abc' })).toBeNull();
    expect(toPlanRequest({ ...base, budget: '500000' })).toBeNull(); // loan not answered
    expect(toPlanRequest({ ...base, district: '' })).toBeNull();
    expect(toPlanRequest({ ...base, goal: null })).toBeNull();
    expect(toPlanRequest({ ...base, landUnit: 'acres', landAcres: '0' })).toBeNull();
  });

  it('converts land to square metres', () => {
    expect(landSqm({ ...base, landUnit: 'acres', landAcres: '1' })).toBeCloseTo(4046.86);
    expect(landSqm({ ...base, landUnit: 'guntha', landGuntha: '1' })).toBeCloseTo(101.17);
    expect(landSqm({ ...base, landUnit: 'hectares', landHectares: '1' })).toBe(10000);
    expect(landSqm({ ...base, landUnit: 'sqft', landSqft: '43560' })).toBeCloseTo(4046.86, 0);
    expect(landSqm(base)).toBeNull();
  });
});

describe('storage', () => {
  it('saves and loads answers', () => {
    saveStartAnswers({ ...base, birds: '500' });
    expect(loadStartAnswers()).toEqual({ ...base, birds: '500' });
  });

  it('remembers that the birds came from an example farm', () => {
    saveStartAnswers({ ...base, birds: '500', birdsFromExample: true });
    expect(loadStartAnswers()?.birdsFromExample).toBe(true);
    window.localStorage.setItem('farm.startAnswers.v1', JSON.stringify({ goal: 'meat', birdsFromExample: 'yes' }));
    expect(loadStartAnswers()?.birdsFromExample).toBe(false);
  });

  it('reads an old length x width answer back as square feet', () => {
    localStorage.setItem('farm.startAnswers.v1', JSON.stringify({ ...base, landUnit: 'metres', landLength: '60', landWidth: '40' }));
    const loaded = loadStartAnswers();
    expect(loaded?.landUnit).toBe('sqft');
    expect(loaded?.landSqft).toBe('25833');
  });

  it('keeps the valid fields of an old or damaged save and blanks the rest', () => {
    window.localStorage.setItem('farm.startAnswers.v1', JSON.stringify({ goal: 'eggs', layerHousing: 'tent', birds: 42, state: 'Goa', loan: 'maybe' }));
    expect(loadStartAnswers()).toEqual({ ...EMPTY_ANSWERS, goal: 'eggs', state: 'Goa' });
    expect(loadStartAnswers()?.birdsFromExample).toBe(false);
    window.localStorage.setItem('farm.startAnswers.v1', '{not json');
    expect(loadStartAnswers()).toBeNull();
  });

  it('works when storage throws', () => {
    const getItem = Storage.prototype.getItem;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.getItem = () => { throw new Error('blocked'); };
    Storage.prototype.setItem = () => { throw new Error('blocked'); };
    try {
      expect(loadStartAnswers()).toBeNull();
      expect(() => saveStartAnswers(base)).not.toThrow();
    } finally {
      Storage.prototype.getItem = getItem;
      Storage.prototype.setItem = setItem;
    }
  });
});
