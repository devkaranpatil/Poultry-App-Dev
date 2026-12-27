import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
// First of the app's own, because it mocks the service the others use.
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';
import { translate } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';
import { saveDraft } from '@/lib/configPersistence';
import * as farmLand from '@/lib/farmLand';
import { clearGuestFarm, GUEST_FARM_KEY, guestFarmFromPlan, loadGuestFarm, saveGuestFarm } from '@/lib/guestFarm';
import { houses } from '@/lib/shedGroups';
import { parseAmount } from '@/lib/startAnswers';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { PlanRequest } from '@/types/plan';
import { plan, request } from './fixtures/guestPlan';
import { sampleResult } from './helpers/poultryResult';

vi.mock('@/lib/farmLand', async (original) => {
  const real = await original<typeof import('@/lib/farmLand')>();
  return { ...real, squarePlotSqm: vi.fn(real.squarePlotSqm) };
});
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('sonner', async (original) => ({ ...(await original<typeof import('sonner')>()), toast }));

const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);

/** Two houses of broilers, the second one tight. */
const TWO: FarmConfig = normalizeFarmConfig({
  ...PUNE,
  length: 20,
  width: 7,
  others: [{ ...PUNE, id: 'h2', length: 30, width: 7, stockingDensity: 0.7, shedCount: 2, prices: {} } as never],
});
const withLand = (land: FarmConfig['land'], config: FarmConfig = PUNE) => normalizeFarmConfig({ ...config, land });
const SIDED = withLand({ areaSqm: 5000, lengthM: 100, widthM: 50, reservedSqm: 1000 });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  clearGuestFarm();
  middle.broken = false;
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
});

const open = async (config: FarmConfig = PUNE, path = '/farm') => {
  saveDraft(config);
  renderFarm(path);
  await screen.findByTestId('viewer', {}, { timeout: 3000 });
};
const part = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name }));
const editor = () => screen.getByTestId('part-editor');
const field = (name: RegExp) => within(editor()).getByRole('textbox', { name }) as HTMLInputElement;
const type = (input: HTMLElement, value: string) => {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
};
const enter = (input: HTMLElement, value: string) => {
  type(input, value);
  fireEvent.blur(input);
};
const unit = (name: string) => fireEvent.click(within(editor()).getByRole('radio', { name }));
const land = () => middle.config!.land;
const undo = () => fireEvent.click(screen.getByTestId('viewport-undo'));

describe('1. a figure put back or typed again changes nothing', () => {
  it('keeps the sides when the area is emptied and left, then left again and the part closed', async () => {
    await open(SIDED);
    part('Land');
    const area = field(/Land area/);
    enter(area, '');
    expect(area).toHaveValue('1.24');
    fireEvent.blur(area);
    fireEvent.click(screen.getByRole('button', { name: en('farm3d.close') }));
    expect(land()).toEqual(SIDED.land);
  });

  it('keeps the sides and the kept ground when the figure shown is typed again', async () => {
    await open(SIDED);
    part('Land');
    enter(field(/Land area/), '1.24');
    enter(field(/kept for other uses/), '0.25');
    enter(field(/Land area/), '1.240');
    expect(land()).toEqual(SIDED.land);
    expect(screen.getByTestId('viewport-undo')).toBeDisabled();
  });
});

describe('2. a field never shows a figure the farm does not have without saying so', () => {
  it('tries the kept ground again once there is an area', async () => {
    await open();
    part('Land');
    enter(field(/kept for other uses/), '0.5');
    expect(within(editor()).getByRole('alert')).toHaveTextContent(en('land.screen.areaFirst'));
    enter(field(/Land area/), '2');
    expect(land()?.reservedSqm).toBeCloseTo(0.5 * 4046.86, 1);
    expect(field(/kept for other uses/)).toHaveValue('0.5');
    expect(within(editor()).queryByRole('alert')).toBeNull();
  });

  it('tries too much kept ground again when the land grows', async () => {
    await open(withLand({ areaSqm: 4046.86 }));
    part('Land');
    enter(field(/kept for other uses/), '5');
    expect(within(editor()).getByRole('alert')).toHaveTextContent(en('land.screen.tooMuchKept'));
    enter(field(/Land area/), '10');
    expect(land()?.reservedSqm).toBeCloseTo(5 * 4046.86, 1);
    expect(within(editor()).queryByRole('alert')).toBeNull();
  });

  it('keeps the message of one side when an area is accepted', async () => {
    await open();
    part('Land');
    type(field(/Length of the land/), '100');
    fireEvent.keyDown(field(/Length of the land/), { key: 'Enter' });
    enter(field(/Land area/), '2');
    expect(field(/Length of the land/)).toHaveValue('100');
    expect(within(editor()).getByRole('alert')).toHaveTextContent(en('land.screen.bothSides'));
  });

  it('drops a message when its field goes back to what the farm has', async () => {
    await open(withLand({ areaSqm: 4046.86 }));
    part('Land');
    enter(field(/Land area/), '2');
    enter(field(/Land area/), '9999');
    expect(within(editor()).getByRole('alert')).toBeInTheDocument();
    undo();
    expect(field(/Land area/)).toHaveValue('1');
    expect(within(editor()).queryByRole('alert')).toBeNull();
  });
});

describe('3. a figure refused in one unit is tried again in another', () => {
  it('takes 600 as guntha after refusing 600 acres', async () => {
    await open();
    part('Land');
    enter(field(/Land area/), '600');
    expect(land()).toBeUndefined();
    unit('Guntha');
    expect(land()?.areaSqm).toBeCloseTo(600 * 101.17, 1);
    expect(field(/Land area/)).toHaveValue('600');
    expect(within(editor()).queryByRole('alert')).toBeNull();
  });

  it('also over land that was there before', async () => {
    await open(withLand({ areaSqm: 4046.86 }));
    part('Land');
    enter(field(/Land area/), '600');
    unit('Guntha');
    expect(land()?.areaSqm).toBeCloseTo(600 * 101.17, 1);
  });
});

const setup = () => guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request: { ...request, land: { acres: 2 } } as PlanRequest, loan: null });
const note = () => screen.findByRole('region', { name: 'This is your suggested farm' }, { timeout: 3000 });
const removeLand = () => {
  part('Land');
  fireEvent.click(within(editor()).getByRole('button', { name: en('land.screen.removeLand') }));
  fireEvent.click(screen.getByRole('button', { name: en('farm3d.close') }));
};

describe('4. the welcome note after the land is removed', () => {
  it('says nothing about land', async () => {
    saveGuestFarm(setup());
    renderFarm('/start/farm');
    expect(await note()).toHaveTextContent('The farm fits on your land.');
    removeLand();
    const after = await note();
    expect(after).not.toHaveTextContent('Your land');
    expect(after).not.toHaveTextContent('The farm fits on your land.');
  });

  it('gives a farm stored before the land was kept its land once, so that removing it holds', async () => {
    const old = setup();
    delete old.config.land;
    delete (old.welcome!.land as { kept?: boolean }).kept;
    window.localStorage.setItem(GUEST_FARM_KEY, JSON.stringify({ v: 1, farm: old }));
    expect(loadGuestFarm()?.config.land).toEqual({ areaSqm: old.welcome!.land!.availableSqm });
    renderFarm('/start/farm');
    expect(await note()).toHaveTextContent('The farm fits on your land.');
    removeLand();
    expect(await note()).not.toHaveTextContent('Your land');
    await waitFor(() => expect(loadGuestFarm()?.config.land).toBeUndefined());
  });
});

describe('5. a half-typed house name stays with its house', () => {
  it('names the house it was typed for when another opens without a blur', async () => {
    await open(TWO);
    part('Birds');
    const input = screen.getByRole('textbox', { name: 'Name of House 1' });
    input.focus();
    fireEvent.change(input, { target: { value: 'East' } });
    const other = within(screen.getByTestId('shed-switch')).getAllByRole('button')[1];
    await act(async () => other.click());
    expect(houses(middle.config!).map((house) => [house.id, house.name, house.open])).toEqual([
      ['h1', 'East', false],
      ['h2', undefined, true],
    ]);
  });
});

describe('6. warnings take one line until asked', () => {
  const both = withLand({ areaSqm: 300 }, TWO);
  it('says both in a short line, tells screen readers all of it, and opens to the buttons', async () => {
    await open(both);
    const warnings = screen.getByTestId('farm-warnings');
    const toggle = within(warnings).getByRole('button');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent(en('land.screen.shortUnfit'));
    expect(toggle).toHaveTextContent(en('land.screen.tight'));
    expect(toggle).toHaveClass('min-h-11');
    expect(within(warnings).getByRole('status')).toHaveTextContent(en('land.screen.tightMore'));
    expect(within(warnings).getByRole('status')).toHaveTextContent(/Sheds that do not fit/);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(warnings).getByRole('button', { name: /See space/ })).toBeInTheDocument();
    fireEvent.click(within(warnings).getByRole('button', { name: /See land/ }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(editor()).toHaveAttribute('data-part', 'land');
  });
});

describe('7 to 9. what the parts say', () => {
  it('does not say where the sheds stand when not all of them fit', async () => {
    await open(withLand({ areaSqm: 300 }, TWO));
    part('Space');
    expect(editor()).not.toHaveTextContent(/Your sheds stand on/);
    expect(editor()).toHaveTextContent(en('land.screen.usedUnfit', { total: '300' }));
  });

  it.each([
    ['removed', () => fireEvent.click(within(screen.getByTestId('houses')).getAllByRole('button', { name: /^Remove / })[1]), /The house is removed/],
    ['added', () => fireEvent.click(within(screen.getByTestId('houses')).getByRole('button', { name: /\+ Broiler/ })), /is added/],
  ])('stops saying a house was %s once that is undone', async (_, change, words) => {
    await open(TWO);
    part('Birds');
    change();
    expect(screen.getByTestId('houses')).toHaveTextContent(words);
    undo();
    expect(screen.getByTestId('houses')).not.toHaveTextContent(words);
  });

  it('gives ten houses of one name ten names for their remove buttons', async () => {
    const east = (id: string) => ({ ...PUNE, id, name: 'East', prices: {} }) as never;
    await open(normalizeFarmConfig({ ...PUNE, name: 'East', others: Array.from({ length: 9 }, (_, i) => east(`h${i + 2}`)) }));
    part('Birds');
    const names = within(screen.getByTestId('houses')).getAllByRole('button', { name: /^Remove / }).map((button) => button.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(10);
    expect(names[1]).toBe('Remove 2. East: Broiler');
  });
});

describe('11. Devanagari digits', () => {
  it('are read by the one number reader', () => {
    expect(parseAmount('२,०००', { max: 1e9 })).toEqual({ value: 2000 });
    expect(parseAmount('१.५', { max: 100 })).toEqual({ value: 1.5 });
  });

  it('are taken in the land fields', async () => {
    await open();
    part('Land');
    enter(field(/Land area/), '२');
    expect(land()?.areaSqm).toBeCloseTo(2 * 4046.86, 1);
    enter(field(/kept for other uses/), '०.५');
    expect(land()?.reservedSqm).toBeCloseTo(0.5 * 4046.86, 1);
    enter(field(/Length of the land/), '१००');
    type(field(/Width of the land/), '५०');
    fireEvent.keyDown(field(/Width of the land/), { key: 'Enter' });
    expect(land()).toMatchObject({ lengthM: 100, widthM: 50 });
  });
});

describe('12. the square plot of the welcome note', () => {
  it('is worked out after the note is drawn, and again only when the sheds or the kept ground change', async () => {
    saveGuestFarm(setup());
    const square = vi.mocked(farmLand.squarePlotSqm);
    const real = (await vi.importActual<typeof import('@/lib/farmLand')>('@/lib/farmLand')).squarePlotSqm;
    const drawnAtCall: boolean[] = [];
    square.mockImplementation((config) => {
      drawnAtCall.push(document.querySelector('[data-testid="welcome-body"]') !== null);
      return real(config);
    });
    renderFarm('/start/farm');
    const shown = await note();
    await waitFor(() => expect(shown).toHaveTextContent(/a square plot of [\d,]+ sq ft/));
    expect(drawnAtCall[0]).toBe(true);
    const worked = square.mock.calls.length;
    // A taller wall moves no shed and keeps no ground.
    await act(async () => middle.edit!({ eavesHeight: 3.5 }));
    await act(async () => new Promise((done) => setTimeout(done, 20)));
    expect(middle.config!.eavesHeight).toBe(3.5);
    expect(square.mock.calls.length).toBe(worked);
    await act(async () => middle.edit!({ length: 40 }));
    await waitFor(() => expect(square.mock.calls.length).toBe(worked + 1));
  });
});

describe('13. the share link says what it holds', () => {
  it('land and house names, in all three languages', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
    await open();
    fireEvent.click(screen.getByRole('button', { name: en('app.share') }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(en('app.linkCopied'), expect.objectContaining({ description: en('app.shareHint') })));
    expect(messages.en['app.shareHint']).toMatch(/land.*house names/i);
    expect(messages.hi['app.shareHint']).toMatch(/ज़मीन.*नाम/);
    expect(messages.mr['app.shareHint']).toMatch(/जमीन.*नावे/);
  });
});
