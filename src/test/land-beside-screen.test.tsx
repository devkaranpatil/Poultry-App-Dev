import { createRequire } from 'module';
import { act as tick, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { manureYear } from '@/app/screens/farm/farmGround';
import { translate } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
import { cropWater } from '@/lib/cropPlan';
import { clearGuestFarm } from '@/lib/guestFarm';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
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

const road = (areaSqm: number) => ({ kind: 'road' as const, areaSqm });
const maizeUse = (areaSqm: number) => ({ kind: 'crop' as const, crop: 'maize', areaSqm });
/** Typed, with the keyboard still in the field: no blur. */
const half = (name: RegExp, value: string) => {
  const input = field(name);
  // Really focused, so that moving the keyboard away blurs it as a browser does.
  tick(() => input.focus());
  fireEvent.change(input, { target: { value } });
  return input;
};
const removeUse = (letter: string) => fireEvent.click(inside().getByRole('button', { name: new RegExp(`Remove ${letter}\\.`) }));
const close = () => fireEvent.click(inside().getByRole('button', { name: en('farm3d.close') }));
const farmDoes = (actions: Parameters<NonNullable<typeof middle.act>>[0]) => tick(() => void middle.act!(actions));
const areas = () => (uses() ?? []).map((use) => Math.round(use.areaSqm));

/** The next case starts as the first did: nothing left of the farm before. */
const fresh = () => {
  cleanup();
  window.localStorage.clear();
  clearGuestFarm();
};

describe('a figure being typed while the uses change', () => {
  it('a use added by the guide stays, and the typed figure still goes to its own use', async () => {
    await open('Land', withLand({ uses: [road(1000)] }));
    const input = half(/Area of A/, '0.2');
    farmDoes([{ action: 'landUses', to: [road(1000), maizeUse(800)] }]);
    fireEvent.blur(input);
    expect(areas()).toEqual([809, 800]);
  });

  it('a removed use never comes back: the other, the typed one itself, and on closing', async () => {
    await open('Land', withLand({ uses: [road(1000), maizeUse(500)] }));
    half(/Area of A/, '0.1');
    removeUse('B');
    // Leaving the field for the next use finishes A, as a tap on Remove does in a browser.
    expect(areas()).toEqual([405]);
    close();
    expect(areas()).toEqual([405]);
    fresh();
    await open('Land', withLand({ uses: [road(1000), maizeUse(500)] }));
    half(/Area of A/, '0.1');
    removeUse('A');
    expect(areas()).toEqual([500]);
    expect(field(/Area of A/)).toHaveValue('0.12');
    close();
    expect(areas()).toEqual([500]);
  });

  it('an undone use stays undone, and taken-away ground takes the typed figure with it', async () => {
    await open('Land', withLand({ uses: [road(1000)] }));
    add('Pond', '0.1');
    half(/Area of A/, '0.2');
    undo();
    close();
    expect(areas()).toEqual([809]);
    fresh();
    await open('Land', withLand({ uses: [road(1000)] }));
    half(/Area of A/, '0.2');
    farmDoes([{ action: 'landReserved', to: null }]);
    expect(uses()).toBeUndefined();
  });

  it('closing the part applies a finished figure once', async () => {
    await open('Land', withLand({ uses: [road(1000)] }));
    half(/Area of A/, '0.2');
    close();
    expect(areas()).toEqual([809]);
    undo();
    expect(areas()).toEqual([1000]);
  });
});

describe('refusals and cuts', () => {
  it('says why when a little too much is typed in square feet', async () => {
    await open('Land', withLand({ reservedSqm: 92.9 }));
    fireEvent.click(inside().getByRole('radio', { name: 'Square feet' }));
    add('Road', '1004');
    expect(uses()).toBeUndefined();
    expect(field(/Area to add/)).toHaveValue('1004');
    expect(inside().getByRole('alert')).toHaveTextContent('999.97');
    // The words follow the unit.
    fireEvent.click(inside().getByRole('radio', { name: 'Acres' }));
    expect(inside().getByRole('alert')).not.toHaveTextContent('999.97');
  });

  it('a refused figure that has become right can be applied, by its button or Enter', async () => {
    await open('Land', withLand({ uses: [road(1000)] }));
    enter(field(/Area of A/), '2');
    enter(field(/Ground kept/), '2.5');
    expect(uses()![0].areaSqm).toBe(1000);
    fireEvent.click(inside().getByRole('button', { name: en('land.beside.apply', { n: '2' }) }));
    expect(areas()).toEqual([8094]);
    fresh();
    await open('Land', withLand({ uses: [road(1000)] }));
    enter(field(/Area of A/), '2');
    enter(field(/Ground kept/), '2.5');
    fireEvent.keyDown(field(/Area of A/), { key: 'Enter' });
    expect(areas()).toEqual([8094]);
  });

  it('the farmer’s own smaller kept ground says nothing of smaller land, and says when uses are removed', async () => {
    await open('Land', withLand({ uses: [road(3000)] }));
    enter(field(/Ground kept/), '0.5');
    expect(inside().queryByTestId('land-cut')).toBeNull();
    expect(inside().getByTestId('land-uses-cut')).not.toHaveTextContent(en('land.beside.profitCut'));
    enter(field(/Ground kept/), '');
    expect(inside().getByTestId('land-uses-cut')).toHaveTextContent(en('land.beside.usesRemoved'));
    expect(inside().queryByTestId('land-cut')).toBeNull();
  });

  it('speaks of profit only when a cut use had one', async () => {
    await open('Land', withLand({ uses: [{ ...maizeUse(3000), profitInrPerYear: 100 }] }));
    enter(field(/Ground kept/), '0.5');
    expect(inside().getByTestId('land-uses-cut')).toHaveTextContent(en('land.beside.profitCut'));
  });

  it('keeps the keyboard in the list after a remove and after the Add that fills the ground', async () => {
    await open('Land', withLand({ uses: [road(1000), maizeUse(500)] }));
    removeUse('A');
    expect(document.activeElement).toHaveTextContent('A. Maize');
    removeUse('A');
    expect(document.activeElement?.id).toBe('land-uses-title');
    add('Road', '1');
    expect(document.activeElement?.id).toBe('land-uses-title');
  });

  it('marks the choice, not the area, when no kind is chosen; rows are list items', async () => {
    await open('Land', withLand({ uses: [road(1000)] }));
    fireEvent.change(field(/Area to add/), { target: { value: '0.1' } });
    fireEvent.click(inside().getByRole('button', { name: en('land.beside.add') }));
    expect(inside().getByRole('alert')).toHaveTextContent(en('land.beside.kindNeeded'));
    expect(field(/Area to add/)).not.toHaveAttribute('aria-invalid');
    expect(inside().getByRole('group', { name: 'A. Road' }).parentElement!.tagName).toBe('LI');
  });

  it('never shows a small area as 0, and offers watering with a capital', async () => {
    await open('Land', withLand({ uses: [{ kind: 'crop', areaSqm: 4 }] }));
    expect(field(/Area of A/)).toHaveValue('0.00099');
    expect(inside().getByRole('option', { name: 'Drip lines' })).toBeInTheDocument();
  });
});

describe('words of water, help and manure', () => {
  const help = () => inside().getByTestId('drip-help');
  const lease = (leaseYears: number) => ({ kind: 'lease' as const, areaSqm: ACRE, leaseYears });

  it('marks the lease years to be verified', async () => {
    await open('Water', withLand({ uses: [maizeUse(1000)], parts: [lease(7)] }));
    expect(within(help()).getByText(en('land.beside.dripLease', { years: 7 }), { exact: false })).toHaveTextContent('Verify');
    expect(help()).toHaveTextContent(en('land.beside.dripWhereBoth', { years: 7 }));
    expect(help()).toHaveTextContent('5 hectares');
  });

  it('shows the shares when one of several leases is long enough, and says for which ground', async () => {
    await open('Water', withLand({ uses: [maizeUse(1000)], parts: [lease(3), { ...lease(10), areaSqm: 2 * ACRE }] }));
    expect(help()).toHaveTextContent(en('land.beside.dripWhereLong', { years: 7 }));
    expect(help()).toHaveTextContent('55%');
  });

  it('says 1 hour and 1 year', async () => {
    await open('Water', withLand({ uses: [road(10)] }));
    enter(field(/pump or well/), '495');
    expect(inside().getByTestId('pump-hours')).toHaveTextContent('1 hour a day');
    fresh();
    await open('Land', withLand({ parts: [lease(1)] }));
    expect(inside().getByTestId('land-tenure')).toHaveTextContent('Lease of 1 year');
    expect(inside().getByTestId('land-tenure')).not.toHaveTextContent('1 years');
  });

  it('says why the yearly manure is not 52 weeks', async () => {
    await open('Manure & waste', withLand({}, LAYERS));
    expect(editor()).toHaveTextContent(en('land.beside.tonnesNote'));
  });
});

describe('the manure of the year', () => {
  const req = createRequire(import.meta.url);
  const { runPoultryCalculation } = req('../../backend/services/poultry/calculator');

  it('is what the calculator counts, over three houses with their own prices and a contract farm', () => {
    const { land: _land, ...shed } = withLand({}, LAYERS);
    const house = (id: string, birdType: string, prices: object) => ({ ...shed, others: undefined, id, birdType, housingSystem: 'open-sided', prices });
    for (const [birdType, others] of [
      ['layer-floor', []],
      ['layer-floor', [house('h2', 'layer-cage', { manureInrPerTonne: 1000, layerManureKgPerWeek: 1.5, layingWeeks: 60 }), house('h3', 'broiler', { manureInrPerBird: 0 })]],
      ['broiler', [house('h2', 'layer-cage', { manureInrPerTonne: 1000 })]],
    ] as const) {
      const config = withLand({ manureToCropsPct: 100 }, { birdType, housingSystem: 'open-sided', others: others as never, ...(birdType === 'broiler' ? { farmingModel: 'contract' as const } : {}) });
      const assumptions = { ...defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), ...(birdType === 'broiler' ? { manureInrPerBird: 0 } : { manureInrPerTonne: 1000 }) } as PoultryAssumptions;
      // At Rs 1,000 a tonne, the rupees kept back are the kilos.
      const { result } = runPoultryCalculation({ ...config, stateName: config.state }, assumptions);
      expect(manureYear(config, assumptions).kg).toBeCloseTo(result.farm.land.manureKeptInrPerYear, 4);
    }
  });
});

describe('a held figure stays with its own use', () => {
  const offered = () => inside().getByRole('button', { name: en('land.beside.apply', { n: '2' }) });
  const held = async () => {
    await open('Land', withLand({ uses: [road(1000)] }));
    enter(field(/Area of A/), '2');
    enter(field(/Ground kept/), '2.5');
  };

  it.each(['Enter', ' '])('pressing %j on the offer button leaves it to its click, and the keyboard goes to the field', async (key) => {
    await held();
    const button = offered();
    tick(() => button.focus());
    // A browser turns the key on a button into a click; the key itself must do nothing.
    fireEvent.keyDown(button, { key });
    expect(areas()).toEqual([1000]);
    fireEvent.click(button, { detail: 0 });
    expect(areas()).toEqual([8094]);
    expect(document.activeElement).toBe(field(/Area of A/));
  });

  it('a refused area stays with its words when the crop, the watering or the profit of that use changes', async () => {
    await open('Land', withLand({ uses: [maizeUse(1000)] }));
    enter(field(/Area of A/), '2 acre');
    pick(/Watering of A/, 'drip');
    pick(/Crop on A/, 'cotton');
    enter(field(/Profit in a year from A/), '500');
    expect(uses()![0]).toMatchObject({ crop: 'cotton', irrigation: 'drip', profitInrPerYear: 500 });
    expect(field(/Area of A/)).toHaveValue('2 acre');
    expect(inside().getByRole('alert')).toHaveTextContent(en('land.screen.numberOnly'));
    enter(field(/Profit in a year from A/), '-5');
    enter(field(/Area of A/), '0.3');
    expect(field(/Profit in a year from A/)).toHaveValue('-5');
  });

  it.each([
    ['refused', '2 acre'],
    ['half typed', '0.1'],
  ])('a %s figure of a removed use does not pass to one exactly like it', async (_how, typed) => {
    await open('Land', withLand({ uses: [road(1000), road(1000)] }));
    if (typed === '0.1') half(/Area of A/, typed);
    else enter(field(/Area of A/), typed);
    // The keyboard leaves no field first: the click alone takes the row away.
    removeUse('A');
    expect(field(/Area of A/)).toHaveValue('0.25');
    expect(inside().queryByRole('alert')).toBeNull();
    close();
    expect(areas()).toEqual([1000]);
  });

  it('keeps the figure of the use that moves up', async () => {
    await open('Land', withLand({ uses: [road(1000), maizeUse(500)] }));
    enter(field(/Area of B/), '2 acre');
    removeUse('A');
    expect(field(/Area of A/)).toHaveValue('2 acre');
  });

  it('never gives a figure to another use that comes to its place', async () => {
    await open('Land', withLand({ uses: [maizeUse(1000), { ...maizeUse(1000), crop: 'cotton' }] }));
    enter(field(/Area of A/), '2 acre');
    farmDoes([{ action: 'landUses', to: [{ ...maizeUse(1000), crop: 'cotton' }] }]);
    expect(field(/Area of A/)).toHaveValue('0.25');
  });
});
