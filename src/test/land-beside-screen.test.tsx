import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
import { cropWater } from '@/lib/cropPlan';
import { clearGuestFarm } from '@/lib/guestFarm';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { FarmLand } from '@/types/land';
import { sampleResult } from './helpers/poultryResult';
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';

const ACRE = 4046.86;
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
const litres = (value: number) => Math.round(value).toLocaleString('en-IN');

const withLand = (land: Partial<FarmLand> = {}, config: Partial<FarmConfig> = {}): FarmConfig =>
  normalizeFarmConfig({ ...PUNE, ...config, land: { areaSqm: 3 * ACRE, reservedSqm: ACRE, ...land } });
const LAYERS = { birdType: 'layer-floor', housingSystem: 'open-sided' } as Partial<FarmConfig>;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  clearGuestFarm();
  middle.broken = false;
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
});

const open = async (part: string, config: FarmConfig) => {
  saveDraft(config);
  renderFarm('/farm');
  await screen.findByTestId('viewer', {}, { timeout: 3000 });
  fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: part }));
};
const editor = () => screen.getByTestId('part-editor');
const inside = () => within(editor());
const field = (name: RegExp | string) => inside().getByRole('textbox', { name });
const enter = (input: HTMLElement, value: string) => {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const pick = (name: RegExp | string, value: string) => fireEvent.change(inside().getByRole('combobox', { name }), { target: { value } });
const uses = () => middle.config!.land?.uses;
const add = (kind: string, area: string) => {
  fireEvent.click(within(inside().getByRole('radiogroup', { name: en('land.beside.addKind') })).getByRole('radio', { name: kind }));
  fireEvent.change(field(/Area to add/), { target: { value: area } });
  fireEvent.click(inside().getByRole('button', { name: en('land.beside.add') }));
};
const undo = () => fireEvent.click(screen.getByTestId('viewport-undo'));

describe('what the kept ground is for', () => {
  it('a farm without land has nothing new on Land, Water or Manure', async () => {
    await open('Land', PUNE);
    expect(editor()).not.toHaveTextContent(en('land.beside.title'));
    fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: 'Water' }));
    expect(editor()).not.toHaveTextContent(en('land.beside.waterTitle'));
    fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: 'Manure & waste' }));
    expect(editor()).not.toHaveTextContent(en('land.beside.manureTitle'));
  });

  it('offers to keep some ground when none is kept', async () => {
    await open('Land', withLand({ reservedSqm: undefined }));
    expect(editor()).toHaveTextContent(en('land.beside.noKept'));
    fireEvent.click(inside().getByRole('button', { name: en('land.beside.keepButton') }));
    expect(document.activeElement?.id).toBe('land-reserved');
    expect(uses()).toBeUndefined();
  });

  it('adds a crop with its area, then its crop, watering and profit; one undo each', async () => {
    await open('Land', withLand());
    add('Crop', '0.5');
    expect(uses()).toEqual([{ kind: 'crop', areaSqm: expect.closeTo(ACRE / 2, 0) }]);
    expect(editor()).toHaveTextContent(en('land.beside.undecided', { amount: '0.5 acre' }));
    pick(/Crop on A/, 'maize');
    pick(/Watering of A/, 'drip');
    expect(editor()).toHaveTextContent(en('land.beside.emptyProfit'));
    enter(field(/Profit in a year from A/), '20,000');
    expect(uses()![0]).toMatchObject({ crop: 'maize', irrigation: 'drip', profitInrPerYear: 20000 });
    enter(field(/Profit in a year from A/), '');
    expect(uses()![0]).not.toHaveProperty('profitInrPerYear');
    undo();
    expect(uses()![0].profitInrPerYear).toBe(20000);
  });

  it('refuses more than the kept ground and says what is left; what is left can be typed as shown', async () => {
    await open('Land', withLand({ uses: [{ kind: 'road', areaSqm: 2000 }] }));
    add('Pond', '1');
    expect(uses()).toHaveLength(1);
    expect(inside().getByRole('alert')).toHaveTextContent(en('land.beside.tooMuch', { amount: '0.51 acre' }));
    add('Pond', '0.51');
    expect(uses()![1].areaSqm).toBeCloseTo(ACRE - 2000, 1);
    expect(editor()).toHaveTextContent(en('land.beside.allDecided'));
    expect(editor()).toHaveTextContent(en('land.beside.pond'));
  });

  it('keeps a wrong area or profit in the field, says why, and changes nothing', async () => {
    await open('Land', withLand({ uses: [{ kind: 'crop', crop: 'maize', areaSqm: 1000 }] }));
    enter(field(/Area of A/), '2 acre');
    expect(field(/Area of A/)).toHaveValue('2 acre');
    expect(inside().getByRole('alert')).toHaveTextContent(en('land.screen.numberOnly'));
    enter(field(/Profit in a year from A/), '-5');
    expect(editor()).toHaveTextContent(en('land.beside.profitBad'));
    expect(uses()).toEqual([{ kind: 'crop', crop: 'maize', areaSqm: 1000 }]);
  });

  it('removes a use, and stops at six', async () => {
    await open('Land', withLand({ uses: Array.from({ length: 6 }, () => ({ kind: 'road' as const, areaSqm: 100 })) }));
    expect(editor()).toHaveTextContent(en('land.beside.full'));
    expect(inside().queryByRole('button', { name: en('land.beside.add') })).toBeNull();
    fireEvent.click(inside().getByRole('button', { name: en('land.beside.remove', { letter: 'F', name: 'Road' }) }));
    expect(uses()).toHaveLength(5);
  });

  it('tells a cut of the uses and of the leased and bought ground', async () => {
    await open('Land', withLand({ uses: [{ kind: 'road', areaSqm: 3000 }], parts: [{ kind: 'lease', areaSqm: 2 * ACRE, rentInrPerYear: 40000 }] }));
    enter(field(/Ground kept for other uses/), '0.5');
    expect(uses()![0].areaSqm).toBeCloseTo(ACRE / 2, 0);
    expect(inside().getByTestId('land-uses-cut')).toHaveTextContent('0.74');
    enter(field(/Land area/), '1');
    expect(inside().getByTestId('land-parts-cut')).toHaveTextContent('2 acres');
  });

  it('only shows leased and bought ground, with a link to Cost', async () => {
    await open('Land', withLand({ parts: [{ kind: 'lease', areaSqm: ACRE, rentInrPerYear: 40000, leaseYears: 8 }] }));
    expect(editor()).toHaveTextContent('₹40,000');
    expect(inside().getByRole('link', { name: en('land.beside.costLink') })).toHaveAttribute('href', '/farm/money/cost');
  });
});

describe('water for birds and crops', () => {
  const maize = { kind: 'crop' as const, crop: 'maize', areaSqm: 2000 };

  it('adds them up, and tells the hours the pump must run', async () => {
    await open('Water', withLand({ uses: [maize, { kind: 'crop', areaSqm: 500 }] }));
    const crops = cropWater(maize)!.litresPerDay;
    expect(editor()).toHaveTextContent(`${litres(crops)} L`);
    expect(editor()).toHaveTextContent(en('land.beside.noCropChosen'));
    expect(editor()).toHaveTextContent(en('land.beside.rain'));
    enter(field(/pump or well/), '5000');
    expect(middle.config!.land!.waterLitresPerHour).toBe(5000);
    expect(inside().getByTestId('pump-hours')).toHaveTextContent('hours a day');
    enter(field(/pump or well/), '10');
    expect(inside().getByTestId('pump-hours')).toHaveTextContent(en('land.beside.over'));
    enter(field(/pump or well/), '0');
    expect(inside().getByRole('alert')).toHaveTextContent(en('land.beside.pumpBad'));
    expect(middle.config!.land!.waterLitresPerHour).toBe(10);
  });

  it('asks for the years of a lease before any drip share is shown', async () => {
    await open('Water', withLand({ uses: [maize], parts: [{ kind: 'lease', areaSqm: ACRE }] }));
    expect(editor()).toHaveTextContent(en('land.beside.dripAsk'));
    expect(editor()).not.toHaveTextContent('55%');
    expect(editor()).not.toHaveTextContent('45%');
  });

  it('says a short lease needs 7 years, and shows the shares for owned ground', async () => {
    await open('Water', withLand({ uses: [maize], parts: [{ kind: 'lease', areaSqm: ACRE, leaseYears: 3 }] }));
    expect(editor()).toHaveTextContent(en('land.beside.dripLease', { years: 7 }));
    expect(editor()).toHaveTextContent(en('land.beside.dripOwn'));
    expect(editor()).toHaveTextContent('55%');
  });
});

describe('manure for the farmer’s own crops', () => {
  it('gives tonnes, N P K and the acres it feeds for laying hens, and takes the share off the manure sold', async () => {
    await open('Manure & waste', withLand({}, LAYERS));
    expect(editor()).toHaveTextContent(/tonnes/);
    expect(editor()).toHaveTextContent('Nitrogen (N)');
    expect(editor()).toHaveTextContent('irrigated maize');
    expect(editor()).toHaveTextContent(en('land.beside.compost'));
    expect(editor()).toHaveTextContent(en('land.beside.raw'));
    enter(field(/Share kept/), '50');
    expect(middle.config!.land!.manureToCropsPct).toBe(50);
    expect(await inside().findByText(/Manure sold goes down by ₹/, {}, { timeout: 3000 })).toBeInTheDocument();
    enter(field(/Share kept/), '120');
    expect(inside().getByRole('alert')).toHaveTextContent(en('land.beside.pctBad'));
    expect(middle.config!.land!.manureToCropsPct).toBe(50);
  });

  it('says there is no figure for the manure of meat birds, and never invents one', async () => {
    await open('Manure & waste', withLand());
    expect(editor()).toHaveTextContent(en('land.beside.noTonnes', { birds: 'Broiler' }));
    expect(editor()).not.toHaveTextContent('Nitrogen (N)');
    expect(field(/Share kept/)).toBeInTheDocument();
  });

  it('says so when the money cannot be worked out', async () => {
    calc.mockRejectedValue(new Error('offline'));
    await open('Manure & waste', withLand({ manureToCropsPct: 40 }, LAYERS));
    expect(await inside().findByText(en('land.beside.moneyFailed'), {}, { timeout: 3000 })).toBeInTheDocument();
  });
});
