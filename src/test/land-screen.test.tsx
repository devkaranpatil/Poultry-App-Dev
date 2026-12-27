import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDraft } from '@/lib/configPersistence';
import { houseTitle, shedHouse, squarePlotSqm, tightHouses } from '@/lib/farmLand';
import { fitOnLand } from '@/lib/landFit';
import { clearGuestFarm, guestFarmFromPlan, saveGuestFarm } from '@/lib/guestFarm';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { translate } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { PlanRequest } from '@/types/plan';
import { plan, request } from './fixtures/guestPlan';
import { sampleResult } from './helpers/poultryResult';
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';

const ACRE = 4046.86;
const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);

/** Two houses of broilers of different sizes, the second one tight. */
const TWO: FarmConfig = normalizeFarmConfig({
  ...PUNE,
  length: 20,
  width: 7,
  others: [{ ...PUNE, id: 'h2', name: 'पूर्व की तरफ का बड़ा मुर्गी घर नंबर दो', length: 30, width: 7, stockingDensity: 0.7, shedCount: 2, prices: {} } as never],
});

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  clearGuestFarm();
  middle.broken = false;
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
});

const open = async (path = '/farm', config: FarmConfig = PUNE) => {
  saveDraft(config);
  renderFarm(path);
  await screen.findByTestId('viewer', {}, { timeout: 3000 });
};
const part = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name }));
const editor = () => screen.getByTestId('part-editor');
const field = (name: RegExp | string) => within(editor()).getByRole('textbox', { name });
const type = (input: HTMLElement, value: string) => {
  fireEvent.focus(input);
  // Key by key, as a phone's keyboard does.
  for (let i = 1; i <= value.length; i += 1) fireEvent.change(input, { target: { value: value.slice(0, i) } });
  if (value === '') fireEvent.change(input, { target: { value } });
};
const enter = (input: HTMLElement, value: string) => {
  type(input, value);
  fireEvent.blur(input);
};
const land = () => middle.config!.land;
const undo = () => fireEvent.click(screen.getByTestId('viewport-undo'));

describe('the Land part', () => {
  it('takes the area in a unit, draws the plot, and says the sheds fit; one undo step for the whole figure', async () => {
    await open();
    part('Land');
    expect(editor()).toHaveTextContent(en('land.view.noLand'));
    enter(field(/Land area/), '1.5');
    expect(land()?.areaSqm).toBeCloseTo(1.5 * ACRE, 1);
    expect(within(editor()).getByTestId('land-plan')).toBeInTheDocument();
    expect(within(editor()).getByTestId('land-fit')).toHaveTextContent(en('land.screen.fitsOne'));
    undo();
    expect(land()).toBeUndefined();
    expect(screen.getByTestId('viewport-undo')).toBeDisabled();
  });

  it('reads guntha', async () => {
    await open();
    part('Land');
    fireEvent.click(within(editor()).getByRole('radio', { name: 'Guntha' }));
    enter(field(/Land area/), '40');
    expect(land()?.areaSqm).toBeCloseTo(40 * 101.17, 1);
  });

  it('applies the two sides together, as one step, and never a half-typed pair', async () => {
    await open();
    part('Land');
    const length = field(/Length of the land/);
    const width = field(/Width of the land/);
    type(length, '100');
    fireEvent.keyDown(length, { key: 'Enter' });
    expect(land()).toBeUndefined();
    expect(editor()).toHaveTextContent(en('land.screen.bothSides'));
    // Tabbing from one side to the other applies nothing yet.
    fireEvent.blur(length, { relatedTarget: width });
    type(width, '50');
    expect(land()).toBeUndefined();
    fireEvent.blur(width);
    expect(land()).toEqual({ areaSqm: 5000, lengthM: 100, widthM: 50 });
    undo();
    expect(land()).toBeUndefined();
    expect(field(/Length of the land/)).toHaveValue('');
  });

  it('applies both sides on Enter', async () => {
    await open();
    part('Land');
    type(field(/Length of the land/), '80');
    type(field(/Width of the land/), '40');
    fireEvent.keyDown(field(/Width of the land/), { key: 'Enter' });
    expect(land()).toEqual({ areaSqm: 3200, lengthM: 80, widthM: 40 });
  });

  it('keeps ground for other uses, and says so when a smaller land cuts it', async () => {
    await open('/farm', { ...PUNE, land: { areaSqm: ACRE } });
    part('Land');
    enter(field(/kept for other uses/i), '0.5');
    expect(land()?.reservedSqm).toBeCloseTo(0.5 * ACRE, 1);
    enter(field(/Land area/), '0.25');
    expect(land()?.reservedSqm).toBeCloseTo(0.25 * ACRE, 1);
    expect(within(editor()).getByTestId('land-cut')).toHaveTextContent(/cut/);
    // Undo takes the note away with the cut.
    undo();
    expect(within(editor()).queryByTestId('land-cut')).toBeNull();
    fireEvent.click(screen.getByTestId('viewport-redo'));
    enter(field(/kept for other uses/i), '');
    expect(land()?.reservedSqm).toBeUndefined();
  });

  it('says kindly what is refused and changes nothing', async () => {
    await open();
    part('Land');
    enter(field(/kept for other uses/i), '1');
    expect(within(editor()).getByRole('alert')).toHaveTextContent(en('land.screen.areaFirst'));
    enter(field(/Land area/), '600');
    // Each refused field keeps its own words.
    const alerts = () => within(editor()).getAllByRole('alert').map((each) => each.textContent).join(' ');
    expect(alerts()).toMatch(/500 acres/);
    expect(alerts()).toContain(en('land.screen.areaFirst'));
    expect(land()).toBeUndefined();
    enter(field(/Land area/), 'abc');
    expect(alerts()).toContain(en('land.screen.notNumber'));
    expect(land()).toBeUndefined();
  });

  it('says how many sheds do not fit and what to do, with a square plot that would hold them', async () => {
    await open('/farm', { ...PUNE, shedCount: 4, land: { areaSqm: 400 } });
    part('Land');
    const fit = within(editor()).getByTestId('land-fit');
    expect(fit).toHaveTextContent(en('land.screen.unfit', { k: 4, n: 4 }));
    expect(fit).toHaveTextContent(en('land.screen.unfitDo'));
    expect(fit).toHaveTextContent(/square plot of/);
    // The farm itself says it too.
    expect(screen.getByTestId('farm-warnings')).toHaveTextContent(en('land.screen.unfit', { k: 4, n: 4 }));
  });

  it('removes the land with its own button, which Undo brings back', async () => {
    await open('/farm', { ...PUNE, land: { areaSqm: ACRE } });
    part('Land');
    fireEvent.click(within(editor()).getByRole('button', { name: en('land.screen.removeLand') }));
    expect(land()).toBeUndefined();
    undo();
    expect(land()).toEqual({ areaSqm: ACRE });
  });

  it('works without the server', async () => {
    calc.mockRejectedValue(new Error('offline'));
    await open('/farm', { ...PUNE, land: { areaSqm: ACRE } });
    part('Land');
    expect(within(editor()).getByTestId('land-fit')).toHaveTextContent(en('land.screen.fitsOne'));
    part('Space');
    expect(editor()).toHaveTextContent(en('land.view.space.now', { n: '1' }));
  });
});

describe('the Space part', () => {
  it('shows the space a bird now, the figure with its source, the ages for broilers and the weight at sale', async () => {
    await open();
    part('Space');
    const panel = editor();
    expect(panel).toHaveTextContent(en('land.view.space.now', { n: '1' }));
    expect(panel).toHaveTextContent('NABARD');
    expect(panel).toHaveTextContent(en('land.view.space.age', { by: 'TNAU', from: 19, to: 42, n: '1.1' }));
    expect(within(panel).getByRole('link', { name: /TNAU Agritech Portal, Broiler management/ })).toBeInTheDocument();
    expect(panel).toHaveTextContent(/kg of live bird on each square metre/);
    expect(within(panel).queryByRole('note')).toBeNull();
  });

  it('says for hens in cages that the figure is shed floor', async () => {
    await open('/farm', { ...PUNE, birdType: 'layer-cage', feedingSystem: 'trough' });
    part('Space');
    expect(editor()).toHaveTextContent(en('land.view.space.cage'));
  });

  it('marks an unofficial figure "verify"', async () => {
    await open('/farm', { ...PUNE, housingSystem: 'environment-controlled', sideWalls: 'closed-tunnel' });
    part('Space');
    expect(editor()).toHaveTextContent(/Verify/i);
  });

  it('allows tighter by hand with a warning, never offers it, and can go back', async () => {
    await open();
    part('Space');
    for (const button of within(editor()).getAllByRole('button')) expect(button.textContent).not.toMatch(/0\.\d+ sq ft/);
    const stepper = within(editor()).getByRole('spinbutton', { name: /Floor space/ });
    fireEvent.change(stepper, { target: { value: '0.7' } });
    fireEvent.blur(stepper);
    expect(middle.config!.stockingDensity).toBe(0.7);
    expect(within(editor()).getByRole('note')).toHaveTextContent(en('land.screen.tightMore'));
    fireEvent.click(within(editor()).getByRole('button', { name: en('land.screen.useUsual') }));
    expect(middle.config!.stockingDensity).toBeNull();
    expect(within(editor()).queryByRole('note')).toBeNull();
  });

  it('warns for every tight house, also one that is not open, on the farm and in the part', async () => {
    await open('/farm', TWO);
    const warnings = screen.getByTestId('farm-warnings');
    expect(warnings).toHaveTextContent(TWO.others![0].name!);
    expect(warnings).toHaveTextContent(en('land.screen.tightMore'));
    fireEvent.click(within(warnings).getByRole('button', { name: en('land.screen.tight') }));
    fireEvent.click(within(warnings).getByRole('button', { name: new RegExp(en('land.screen.seeSpace')) }));
    expect(editor()).toHaveAttribute('data-part', 'space');
    expect(within(editor()).getByRole('note')).toHaveTextContent(TWO.others![0].name!);
  });

  it('says the most birds the land holds for each kind, with what stops more and what is not counted', async () => {
    await open('/farm', { ...PUNE, land: { areaSqm: ACRE } });
    part('Space');
    const most = within(editor()).getByTestId('most-birds');
    expect(most).toHaveTextContent(en('options.bird.broiler'));
    expect(most).toHaveTextContent(en('options.bird.layerCage'));
    expect(most).toHaveTextContent(en('land.screen.stopped.land'));
    expect(most).toHaveTextContent(en('land.screen.notCounted'));
  });

  it('asks for the land when it is not known', async () => {
    await open();
    part('Space');
    fireEvent.click(within(editor()).getByRole('button', { name: en('land.screen.giveLand') }));
    expect(editor()).toHaveAttribute('data-part', 'land');
  });
});

describe('two houses of one bird', () => {
  const switcher = () => within(screen.getByTestId('shed-switch'));

  it('are listed by number, name and bird, open one another, and each keeps its own figures', async () => {
    await open('/farm', TWO);
    const [first, second] = switcher().getAllByRole('button').filter((button) => button.hasAttribute('aria-pressed'));
    expect(first).toHaveTextContent('House 1');
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(second).toHaveTextContent(TWO.others![0].name!);
    expect(second).toHaveTextContent('Broiler');
    fireEvent.click(second);
    expect(middle.config!.id).toBe('h2');
    expect(middle.config!.length).toBe(30);
    expect(screen.getByRole('spinbutton', { name: 'Length (m)' })).toHaveValue(30);
    // Looking is no step to undo.
    expect(screen.getByTestId('viewport-undo')).toBeDisabled();
    fireEvent.click(switcher().getByRole('button', { name: /House 1/ }));
    expect(middle.config!.length).toBe(20);
  });

  it('can be renamed, added to and removed, with the focus kept', async () => {
    await open('/farm', TWO);
    fireEvent.click(switcher().getByRole('button', { name: en('land.screen.addHouse') }));
    expect(editor()).toHaveAttribute('data-part', 'birds');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('group', { name: en('land.screen.addHouse') })));

    const panel = () => within(editor()).getByTestId('houses');
    const name = within(panel()).getByRole('textbox', { name: /Name of House 1/ });
    expect(name).toHaveAttribute('maxLength', '40');
    enter(name, '<b>East</b>');
    expect(middle.config!.name).toBe('<b>East</b>');
    expect(within(panel()).getAllByText('<b>East</b>', { exact: false }).length).toBeGreaterThan(0);

    fireEvent.click(within(panel()).getByRole('button', { name: `+ ${en('options.bird.broiler')}` }));
    expect(houses(middle.config!).map((house) => house.id)).toEqual(['h1', 'h2', 'h3']);
    expect(middle.config!.id).toBe('h3');
    expect(document.activeElement).toHaveAttribute('data-house', 'h3');
    expect(within(panel()).getByRole('textbox', { name: /Name of House 3/ })).toHaveValue('');

    fireEvent.click(within(panel()).getByRole('button', { name: /^Remove .*<b>East<\/b>/ }));
    expect(houses(middle.config!).map((house) => house.id)).toEqual(['h2', 'h3']);
    expect(document.activeElement).toHaveAttribute('data-house', 'h3');
    expect(within(panel()).getByRole('status')).toHaveTextContent(en('land.screen.removed'));
    undo();
    expect(houses(middle.config!).map((house) => house.name)).toEqual(['<b>East</b>', TWO.others![0].name, undefined]);
  });

  it('say what removing does to records, only when later sheds get new numbers', async () => {
    await open('/farm/chickens', TWO);
    expect(within(editor()).getByTestId('houses')).toHaveTextContent(en('land.screen.renumber'));
  });

  it('work with ids that are also names of object methods', async () => {
    await open('/farm', normalizeFarmConfig({ ...TWO, id: 'toString', others: [{ ...TWO.others![0], id: 'valueOf' }] }));
    fireEvent.click(switcher().getByRole('button', { name: new RegExp(TWO.others![0].name!) }));
    expect(middle.config!.id).toBe('valueOf');
  });

  it('are told apart on "Will it pay?"', async () => {
    saveDraft(TWO);
    renderFarm('/farm/pay');
    const table = await screen.findByTestId('whole-farm', {}, { timeout: 3000 });
    expect(table).toHaveTextContent('House 1');
    expect(table).toHaveTextContent(TWO.others![0].name!);
    const buttons = within(screen.getByTestId('shed-switch')).getAllByRole('button', { pressed: false });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(within(screen.getByTestId('shed-switch')).getByRole('button', { pressed: true })).toHaveTextContent(TWO.others![0].name!);
  });

  it('number the sheds of a bird through its houses for the farm manager', () => {
    const [first, second] = houses(TWO);
    expect(shedHouse(TWO, 'broiler', 1)?.id).toBe(first.id);
    expect(shedHouse(TWO, 'broiler', 2)?.id).toBe(second.id);
    expect(shedHouse(TWO, 'broiler', 3)?.id).toBe(second.id);
    expect(shedHouse(TWO, 'broiler', 9)?.id).toBe(second.id);
    expect(shedHouse(TWO, 'desi', 1)).toBeUndefined();
  });

  it('are called by name, else by number, with the bird', () => {
    expect(houseTitle(TWO, 'h1', en)).toBe('House 1: Broiler');
    expect(houseTitle(TWO, 'h2', en)).toBe(`${TWO.others![0].name}: Broiler`);
    expect(tightHouses(TWO).map((house) => house.id)).toEqual(['h2']);
  });
});

describe('limits, said kindly', () => {
  it('ten houses', async () => {
    const others = Array.from({ length: 9 }, (_, i) => ({ ...TWO.others![0], id: `h${i + 2}`, name: undefined }));
    await open('/farm/chickens', normalizeFarmConfig({ ...PUNE, others }));
    const panel = within(editor()).getByTestId('houses');
    expect(panel).toHaveTextContent(en('land.screen.housesFull', { max: 10 }));
    expect(within(panel).queryByRole('button', { name: `+ ${en('options.bird.broiler')}` })).toBeNull();
  });

  it('fifty sheds in a house', async () => {
    await open('/farm/sheds', { ...PUNE, shedCount: 50 });
    expect(editor()).toHaveTextContent(en('land.screen.shedsFull', { max: 50 }));
  });
});

describe('a farm with one house and no land', () => {
  it('has no house switch and no warnings, only the two new parts', async () => {
    await open();
    expect(screen.queryByTestId('shed-switch')).toBeNull();
    expect(screen.queryByTestId('farm-warnings')).toBeNull();
    const names = within(screen.getByRole('group', { name: 'Parts of the farm' })).getAllByRole('button').map((button) => button.textContent);
    expect(names).toHaveLength(14);
    expect(names.slice(9)).toEqual(['Land', 'Space', 'Water', 'Manure & waste', 'Place and climate']);
  });
});

describe('land from the setup questions', () => {
  it.each([
    [{ acres: 2 }, { areaSqm: 8093.72 }],
    [{ guntha: 10 }, { areaSqm: 1011.7 }],
    [{ areaSqm: 500 }, { areaSqm: 500 }],
    [{ areaSqm: 500, reservedSqm: 100 }, { areaSqm: 500, reservedSqm: 100 }],
  ])('%o is kept on the farm', (said, kept) => {
    const guest = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request: { ...request, land: said } as PlanRequest, loan: null });
    expect(guest.config.land).toEqual(kept);
  });

  it.each(['en', 'hi', 'mr'] as const)('says a square plot where the planner says land is short (%s)', (locale) => {
    const square = { en: /square plot/, hi: /चौकोर प्लॉट/, mr: /चौरस प्लॉट/ }[locale];
    for (const key of ['start.limit.landShort', 'start.limit.landTooSmall']) expect(messages[locale][key]).toMatch(square);
  });

  it('is not made up when none was given', () => {
    expect(guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null }).config.land).toBeUndefined();
  });

  it('works out the smallest square plot for the sheds as they are, with the ground kept in it', () => {
    const kept = { ...PUNE, shedCount: 3, length: 40, land: { areaSqm: 9000, reservedSqm: 900 } };
    const square = squarePlotSqm(kept)!;
    const fits = (areaSqm: number) => fitOnLand({ areaSqm, reservedSqm: 900 }, houseFootprints(kept)).fits;
    expect(fits(square)).toBe(true);
    expect(fits(square * 0.98)).toBe(false);
  });

  it('is told in the welcome note as a square plot, and the note follows the farm', async () => {
    saveGuestFarm(guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request: { ...request, land: { acres: 2 } } as PlanRequest, loan: null }));
    renderFarm('/start/farm');
    const note = await screen.findByRole('region', { name: 'This is your suggested farm' }, { timeout: 3000 });
    await waitFor(() => expect(note).toHaveTextContent(/a square plot of [\d,]+ sq ft/));
    expect(note).toHaveTextContent('The farm fits on your land.');
    const birds = () => houses(middle.config!)[0].birds.toLocaleString('en-IN');
    expect(note).toHaveTextContent(birds());
    const length = screen.getByRole('spinbutton', { name: 'Length (m)' });
    await act(async () => {
      fireEvent.change(length, { target: { value: '150' } });
      fireEvent.blur(length);
    });
    expect(note).toHaveTextContent(birds());
  });
});

describe('the words', () => {
  it('are in all three languages', () => {
    const keys = Object.keys(messages.en).filter((key) => key.startsWith('land.screen.'));
    expect(keys.length).toBeGreaterThan(20);
    for (const locale of ['hi', 'mr'] as const) for (const key of keys) expect(messages[locale][key], `${locale} ${key}`).toBeTruthy();
  });
});
