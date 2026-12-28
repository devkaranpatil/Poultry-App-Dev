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

const press = (name: string | RegExp) => fireEvent.click(within(editor()).getByRole('button', { name }));
const offers = () => within(editor()).queryAllByRole('button', { name: /^(Use|Keep) / });
const alerts = () => within(editor()).queryAllByRole('alert').map((each) => each.textContent).join(' ');
const sides = (length: string, width: string) => {
  type(field(/Length of the land/), length);
  enter(field(/Width of the land/), width);
};
const AREA = /Land area/;
const KEPT = /kept for other uses/;

describe('2 and 3. only the farmer applies a figure', () => {
  it('offers a refused area in the unit where it is good, and applies it in one step when pressed', async () => {
    await open(withLand({ areaSqm: 4046.86 }));
    part('Land');
    enter(field(AREA), '600');
    unit('Hectares');
    expect(alerts()).toMatch(/500 acres/);
    unit('Guntha');
    expect(land()).toEqual({ areaSqm: 4046.86 });
    expect(field(AREA)).toHaveValue('600');
    expect(within(editor()).queryByRole('alert')).toBeNull();
    const offer = within(editor()).getByRole('button', { name: 'Use 600 guntha' });
    expect(offer).toHaveClass('min-h-12');
    expect(offer.closest('[aria-live="polite"]')).not.toBeNull();
    fireEvent.focus(field(AREA));
    fireEvent.blur(field(AREA));
    expect(land()).toEqual({ areaSqm: 4046.86 });
    fireEvent.click(offer);
    expect(land()?.areaSqm).toBeCloseTo(600 * 101.17, 1);
    expect(offers()).toHaveLength(0);
    expect(field(AREA)).toHaveFocus();
    undo();
    expect(land()).toEqual({ areaSqm: 4046.86 });
    expect(screen.getByTestId('viewport-undo')).toBeDisabled();
  });

  it('keeps "abc" as typed through the units, and applies nothing', async () => {
    await open(withLand({ areaSqm: 4046.86 }));
    part('Land');
    enter(field(AREA), 'abc');
    for (const name of ['Guntha', 'Acres']) {
      unit(name);
      expect(field(AREA)).toHaveValue('abc');
      expect(alerts()).toContain(en('land.screen.notNumber'));
    }
    expect(land()).toEqual({ areaSqm: 4046.86 });
  });

  it('leaves the kept ground alone while units change under a refused figure', async () => {
    await open(withLand({ areaSqm: 4046.86, reservedSqm: 809.37 }));
    part('Land');
    enter(field(KEPT), '5');
    unit('Hectares');
    unit('Acres');
    expect(field(KEPT)).toHaveValue('5');
    expect(land()?.reservedSqm).toBe(809.37);
  });

  it('applies nothing while the arrow keys go past the units', async () => {
    await open();
    part('Land');
    enter(field(AREA), '10000');
    for (const name of ['Guntha', 'Hectares', 'Square feet']) unit(name);
    expect(land()).toBeUndefined();
    expect(field(AREA)).toHaveValue('10000');
    expect(within(editor()).getByRole('button', { name: 'Use 10,000 sq ft' })).toBeInTheDocument();
  });

  it('keeps the sides when a refused area was left before them', async () => {
    await open(withLand({ areaSqm: 5000 }));
    part('Land');
    enter(field(AREA), '600');
    sides('100', '50');
    expect(field(AREA)).toHaveValue('1.24');
    unit('Guntha');
    expect(offers()).toHaveLength(0);
    expect(land()).toEqual({ areaSqm: 5000, lengthM: 100, widthM: 50 });
  });

  it('offers to keep the ground once there is an area, and says it for one acre or less', async () => {
    await open();
    part('Land');
    enter(field(KEPT), '0.5');
    enter(field(AREA), '2');
    expect(land()).toEqual({ areaSqm: 8093.72 });
    expect(field(KEPT)).toHaveValue('0.5');
    press('Keep 0.5 acre for other uses');
    expect(land()?.reservedSqm).toBeCloseTo(0.5 * 4046.86, 1);
    undo();
    expect(land()).toEqual({ areaSqm: 8093.72 });
  });

  it('offers the kept ground when the land grows', async () => {
    await open(withLand({ areaSqm: 4046.86 }));
    part('Land');
    enter(field(KEPT), '5');
    enter(field(AREA), '10');
    expect(land()?.reservedSqm).toBeUndefined();
    press('Keep 5 acres for other uses');
    expect(land()?.reservedSqm).toBeCloseTo(5 * 4046.86, 1);
  });

  it('drops refused sides when an area is accepted', async () => {
    await open();
    part('Land');
    type(field(/Length of the land/), '100');
    fireEvent.keyDown(field(/Length of the land/), { key: 'Enter' });
    expect(alerts()).toContain(en('land.screen.bothSides'));
    enter(field(AREA), '2');
    expect(field(/Length of the land/)).toHaveValue('');
    expect(within(editor()).queryByRole('alert')).toBeNull();
  });

  it('drops a refused figure when the farmer types again, when the farm figure changes and when the land goes', async () => {
    await open(withLand({ areaSqm: 4046.86 }));
    part('Land');
    enter(field(AREA), '2');
    enter(field(AREA), '9999');
    type(field(AREA), '3');
    expect(within(editor()).queryByRole('alert')).toBeNull();
    enter(field(AREA), '9999');
    undo();
    expect(field(AREA)).toHaveValue('1');
    expect(within(editor()).queryByRole('alert')).toBeNull();
    enter(field(KEPT), '5');
    enter(field(AREA), '9999');
    press(en('land.screen.removeLand'));
    expect(field(AREA)).toHaveValue('');
    expect(field(KEPT)).toHaveValue('');
    expect(within(editor()).queryByRole('alert')).toBeNull();
    expect(offers()).toHaveLength(0);
  });

  it('has the offer in all three languages', () => {
    for (const locale of ['hi', 'mr'] as const) {
      expect(messages[locale]['land.screen.use']).toMatch(/\{n\}.*\{unit\}/);
      expect(messages[locale]['land.screen.keep']).toMatch(/\{n\}.*\{unit\}/);
    }
  });
});

describe('too small, and what is a number', () => {
  it('says an area is too small, not too large', async () => {
    await open();
    part('Land');
    unit('Square feet');
    enter(field(AREA), '१.५');
    expect(alerts()).toBe(en('land.screen.areaSmall', { sqm: '1', sqft: '11' }));
  });

  it('takes digits with one point only', () => {
    for (const text of ['0x10', '1e3', '-5', '1.2.3', 'Infinity', '+2', '.']) expect(parseAmount(text, { max: 1e9 }), text).toEqual({ error: 'positive' });
    for (const [text, value] of [['.5', 0.5], ['5.', 5], ['1,00,000', 100000], [' २.५ ', 2.5]] as const) expect(parseAmount(text, { max: 1e9 }), text).toEqual({ value });
  });
});

/** The same numbers every run. */
const random = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
const SQM = { Acres: 4046.86, Guntha: 101.17, Hectares: 10_000, 'Square feet': 0.09290304 } as const;
type UnitName = keyof typeof SQM;
const TEXTS = ['', '0', '0.5', '1', '2', '5', '40', '100', '600', '10000', '१.५', 'abc', '1,000'];
const FIELDS = { area: AREA, kept: KEPT, length: /Length of the land/, width: /Width of the land/ } as const;
const numberOf = (text: string) => {
  const plain = text.replace(/[,\s]/g, '').replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 2406));
  return /^(\d+(\.\d*)?|\.\d+)$/.test(plain) ? Number(plain) : NaN;
};
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 0.02;

describe('long mixed chains', () => {
  it.each([11, 23, 47, 89, 131, 977])('never change the land but by what was finished or pressed (seed %i)', async (seed) => {
    const next = random(seed);
    const of = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)];
    await open();
    part('Land');
    let shownIn: UnitName = 'Acres';
    const before: string[] = [];
    const chain: string[] = [];
    const key = () => JSON.stringify(land() ?? null);

    for (let step = 0; step < 40; step += 1) {
      const was = land();
      const old = key();
      const what = of(['area', 'area', 'kept', 'kept', 'sides', 'unit', 'unit', 'remove', 'undo', 'press'] as const);
      // What this step alone may make of the land; null when it may change nothing.
      let allowed: ((now: NonNullable<ReturnType<typeof land>>) => boolean) | 'gone' | 'back' | null = null;
      let said = what as string;

      const area = (value: number) => (now: NonNullable<ReturnType<typeof land>>) =>
        near(now.areaSqm, value * SQM[shownIn]) && now.lengthM === undefined && now.widthM === undefined && (now.reservedSqm ?? 0) === Math.min(was?.reservedSqm ?? 0, now.areaSqm);
      const kept = (value: number) => (now: NonNullable<ReturnType<typeof land>>) =>
        now.areaSqm === was?.areaSqm && now.lengthM === was?.lengthM && (value === 0 ? now.reservedSqm === undefined : near(now.reservedSqm, value * SQM[shownIn]));

      if (what === 'area' || what === 'kept') {
        const text = of(TEXTS);
        said = `${what} "${text}"`;
        enter(field(FIELDS[what]), text);
        const value = numberOf(text);
        if (what === 'area' && value > 0) allowed = area(value);
        if (what === 'kept') allowed = text === '' ? kept(0) : value >= 0 ? kept(value) : null;
      } else if (what === 'sides') {
        const [length, width] = [of(TEXTS), of(TEXTS)];
        said = `sides "${length}" x "${width}"`;
        fireEvent.focus(field(FIELDS.length));
        fireEvent.change(field(FIELDS.length), { target: { value: length } });
        fireEvent.change(field(FIELDS.width), { target: { value: width } });
        fireEvent.keyDown(field(FIELDS.width), { key: 'Enter' });
        // A side that was not changed keeps what the field had.
        const [l, w] = [numberOf((field(FIELDS.length).value || length)), numberOf((field(FIELDS.width).value || width))];
        allowed = (now) =>
          (now.lengthM === undefined && now.widthM === undefined && now.areaSqm === was?.areaSqm) || (now.lengthM === l && now.widthM === w && near(now.areaSqm, l * w));
      } else if (what === 'unit') {
        shownIn = of(Object.keys(SQM) as UnitName[]);
        said = `unit ${shownIn}`;
        unit(shownIn);
      } else if (what === 'remove') {
        const button = within(editor()).queryByRole('button', { name: en('land.screen.removeLand') });
        if (!button) continue;
        fireEvent.click(button);
        allowed = 'gone';
      } else if (what === 'undo') {
        const button = screen.getByTestId('viewport-undo') as HTMLButtonElement;
        if (button.disabled) continue;
        fireEvent.click(button);
        allowed = 'back';
      } else {
        const list = offers();
        if (list.length === 0) continue;
        const button = of(list);
        said = button.textContent!;
        const value = numberOf(/^(?:Use|Keep) ([\d,.]+) /.exec(said)![1]);
        allowed = said.startsWith('Use') ? area(value) : kept(value);
        fireEvent.click(button);
        expect(key(), `${chain.join(' > ')} > ${said}: a pressed button applies`).not.toBe(old);
      }
      chain.push(said);
      const story = `seed ${seed}: ${chain.join(' > ')}: ${old} -> ${key()}`;

      if (allowed === 'back') expect(key(), story).toBe(before.pop());
      else if (key() !== old) {
        before.push(old);
        if (allowed === 'gone') expect(land(), story).toBeUndefined();
        else {
          expect(allowed, story).not.toBeNull();
          expect(typeof allowed === 'function' && allowed(land()!), story).toBe(true);
        }
      }

      // A field with a figure the farm does not have says so.
      const now = land();
      const has = (sqm?: number) => (sqm === undefined ? '' : String(Math.round((sqm / SQM[shownIn]) * 100) / 100));
      const farm = { area: has(now?.areaSqm), kept: has(now?.reservedSqm), length: String(now?.lengthM ?? ''), width: String(now?.widthM ?? '') };
      for (const name of Object.keys(FIELDS) as (keyof typeof FIELDS)[]) {
        const input = field(FIELDS[name]);
        const same = input.value === farm[name] || (input.value !== '' && numberOf(input.value) === Number(farm[name] || NaN)) || (name === 'kept' && input.value === '0' && farm.kept === '');
        if (same) continue;
        const describedBy = input.getAttribute('aria-describedby');
        expect(describedBy && document.getElementById(describedBy)?.textContent, `${story}: ${name} shows "${input.value}", farm has "${farm[name]}"`).toBeTruthy();
      }
    }
  }, 60_000);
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

describe('figures with words or a comma for a point', () => {
  it.each(['2 acre', '1,5', '१,५', '2..5'])('refuses “%s” as area and says what to type', async (typed) => {
    await open();
    part('Land');
    enter(field(/Land area/), typed);
    expect(within(editor()).getByRole('alert')).toHaveTextContent(en('land.screen.numberOnly'));
    expect(land()).toBeUndefined();
  });

  it.each([
    ['20,000', 20_000],
    ['1,00,000', 100_000],
    ['२०,०००', 20_000],
  ])('still reads commas in thousands: %s', async (typed, sqft) => {
    await open();
    part('Land');
    unit(en('start.land.sqft'));
    enter(field(/Land area/), typed);
    expect(land()!.areaSqm).toBeCloseTo(sqft * 0.09290304, 0);
  });
});

describe('what was said about a house', () => {
  it('goes when another house is opened', async () => {
    await open(TWO);
    part('Birds');
    fireEvent.click(within(screen.getByTestId('houses')).getByRole('button', { name: /\+ Broiler/ }));
    expect(screen.getByTestId('houses')).toHaveTextContent(/House 3 is added and open/);
    await act(async () => void middle.act!([{ action: 'openHouse', to: 'h1' }]));
    expect(screen.getByTestId('houses')).not.toHaveTextContent(/is added/);
  });
});
