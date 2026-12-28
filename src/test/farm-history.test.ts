import { describe, expect, it } from 'vitest';
import { HISTORY_LIMIT, MERGE_WINDOW_MS, cancel, change, redo, startHistory, undo } from '@/lib/farmHistory';
import { withConfig, type FarmState } from '@/lib/farmState';
import { addHouse, houses } from '@/lib/shedGroups';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

// 14 x 7 m, gable, broilers.
const farm: FarmState = {
  config: normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' }),
  assumptions: defaultPoultryAssumptions('broiler', 'independent', 'Maharashtra'),
  loanTerms: poultryLoanTerms('broiler'),
};
const set = (from: FarmState, patch: Partial<FarmConfig>) => withConfig(from, { ...from.config, ...patch });
const price = (from: FarmState, patch: Record<string, number>): FarmState => ({ ...from, assumptions: { ...from.assumptions, ...patch } as PoultryAssumptions });

describe('undo and redo', () => {
  it('puts settings, prices and loan terms back, newest first, and does them again', () => {
    let h = startHistory(farm);
    h = change(h, set(h.now, { roofType: 'monitor' }), 0);
    h = change(h, price(h.now, { feedInrPerKg: 41 }), 10_000);
    h = change(h, { ...h.now, loanTerms: { ...h.now.loanTerms, interestPct: 9 } }, 20_000);
    const last = h.now;
    h = undo(h);
    expect(h.now.loanTerms).toEqual(farm.loanTerms);
    expect(h.now.assumptions.feedInrPerKg).toBe(41);
    h = undo(undo(h));
    expect(h.now).toEqual(farm);
    expect(redo(redo(redo(h))).now).toEqual(last);
  });

  it('does nothing when there is nothing to undo, redo or change', () => {
    const h = startHistory(farm);
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
    expect(change(h, { ...farm, config: { ...farm.config } }, 0)).toBe(h);
  });

  it('never gives a new house the id of one whose adding was undone, whose birds may already be there', () => {
    const ids = (from: FarmState) => houses(from.config).map((each) => each.id);
    const two = change(startHistory(farm), addHouse(farm, 'broiler')!, 0);
    expect(ids(two.now)).toEqual(['h1', 'h2']);
    // Undone by the button, or as a step still going on.
    expect(ids(addHouse(undo(two).now, 'broiler')!)).toEqual(['h1', 'h3']);
    expect(ids(addHouse(cancel(change(startHistory(farm), two.now, 0, 'drag'), 'drag').now, 'broiler')!)).toEqual(['h1', 'h3']);
    // Also after more steps back, and the farm saved and read again.
    const back = undo(undo(change(change(startHistory(farm), set(farm, { roofType: 'monitor' }), 0), addHouse(set(farm, { roofType: 'monitor' }), 'broiler')!, 10_000)));
    expect(ids(addHouse({ ...back.now, config: normalizeFarmConfig(JSON.parse(JSON.stringify(back.now.config))) }, 'broiler')!)).toEqual(['h1', 'h3']);
    // Done again it is the same house, with its birds.
    expect(redo(undo(two)).now).toEqual(two.now);
  });

  it('clears redo after a new change and caps the list', () => {
    let h = undo(change(startHistory(farm), set(farm, { entry: 'anteroom' }), 0));
    expect(h.future).toHaveLength(1);
    h = change(h, set(h.now, { entry: 'single-door' }), 10_000);
    expect(h.future).toHaveLength(0);
    for (let i = 0; i < HISTORY_LIMIT + 20; i += 1) h = change(h, set(h.now, { roofType: i % 2 ? 'gable' : 'monitor' }), 20_000 + i);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
  });
});

describe('what counts as one step', () => {
  it('folds one drag into one step', () => {
    let h = startHistory(farm);
    for (const length of [15, 16, 17]) h = change(h, set(h.now, { length }), length * 1000, 'drag-1');
    expect(h.past).toHaveLength(1);
    expect(undo(h).now.config.length).toBe(14);
  });

  it('drops a drag that ends where it started (Esc cancels it)', () => {
    let h = change(startHistory(farm), set(farm, { width: 9 }), 0, 'drag-2');
    h = change(h, set(h.now, { width: 7 }), 10, 'drag-2');
    expect(h.past).toHaveLength(0);
    expect(h.now).toEqual(farm);
  });

  it('merges a quick run on one size or one price, but not separate choices or later changes', () => {
    let h = change(startHistory(farm), set(farm, { width: 8 }), 0);
    h = change(h, set(h.now, { width: 9 }), MERGE_WINDOW_MS / 2);
    expect(h.past).toHaveLength(1);
    h = change(h, set(h.now, { width: 10 }), MERGE_WINDOW_MS * 3);
    expect(h.past).toHaveLength(2);

    let prices = change(startHistory(farm), price(farm, { feedInrPerKg: 41 }), 0);
    prices = change(prices, price(prices.now, { feedInrPerKg: 42 }), 100);
    expect(prices.past).toHaveLength(1);
    prices = change(prices, price(prices.now, { chickInr: 50 }), 200);
    expect(prices.past).toHaveLength(2);

    let choices = change(startHistory(farm), set(farm, { roofSheet: 'galvalume' }), 0);
    choices = change(choices, set(choices.now, { roofSheet: 'fibre-cement' }), 10);
    expect(choices.past).toHaveLength(2);
  });

  it('never merges into a step that was done again', () => {
    let h = change(startHistory(farm), set(farm, { width: 8 }), 0);
    h = redo(undo(h));
    h = change(h, set(h.now, { width: 9 }), 100);
    expect(undo(h).now.config.width).toBe(8);
  });

  it('counts a new state and the district picked after it as one step', () => {
    let h = change(startHistory(farm), set(farm, { state: 'Kerala', district: '' }), 0);
    h = change(h, set(h.now, { district: 'Kollam' }), 10_000);
    expect(h.past).toHaveLength(1);
    expect(undo(h).now).toEqual(farm);
  });

  it('keeps other changes made before the district is picked as steps of their own', () => {
    let h = change(startHistory(farm), set(farm, { state: 'Kerala', district: '' }), 0);
    h = change(h, set(h.now, { roofType: 'monitor' }), 10_000);
    h = change(h, set(h.now, { length: 30 }), 20_000);
    expect(undo(h).now.config).toMatchObject({ length: 14, roofType: 'monitor' });
    h = change(h, set(h.now, { district: 'Kollam' }), 30_000);
    expect(undo(h).now.config).toMatchObject({ length: 30, roofType: 'monitor', state: 'Kerala' });
    expect(undo(undo(undo(undo(h)))).now).toEqual(farm);
  });

  it('leaves no empty step when the farmer goes back to the old place by hand', () => {
    let h = startHistory(farm);
    for (const place of [{ state: 'Kerala', district: '' }, { state: 'Maharashtra', district: '' }, { district: 'Nagpur' }]) h = change(h, set(h.now, place), h.past.length * 10_000);
    expect(h.now).toEqual(farm);
    expect(h.past).toHaveLength(0);
  });

  it('cancels a drag back to exactly the farm before it', () => {
    let h = change(startHistory(farm), set(farm, { roofType: 'monitor' }), 0);
    const before = h.now;
    for (const width of [8, 9]) h = change(h, set(h.now, { width }), 10_000, 'drag-3');
    h = cancel(h, 'drag-3');
    expect(h.now).toBe(before);
    expect(h.past).toHaveLength(1);
    expect(cancel(h, 'drag-3')).toBe(h);
    expect(cancel(h, undefined)).toBe(h);
  });

  it('has nothing to undo while a new farm gets its size', () => {
    const blank = { ...farm, config: { ...farm.config, length: 0, width: 0 } };
    let h = change(startHistory(blank), set(blank, { length: 14 }), 0);
    h = change(h, set(h.now, { width: 7 }), 10_000);
    expect(h.past).toHaveLength(0);
    h = change(h, set(h.now, { roofType: 'monitor' }), 20_000);
    expect(h.past).toHaveLength(1);
  });
});
