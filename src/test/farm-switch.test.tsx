import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDraft } from '@/lib/configPersistence';
import { guestFarmFromPlan, loadGuestFarm, saveGuestFarm } from '@/lib/guestFarm';
import { clearOpenFarm, saveOpenFarm } from '@/lib/openFarm';
import * as service from '@/services/configuration.service';
import { plan, request } from './fixtures/guestPlan';
import { PUNE, calc, middle, renderFarm } from './helpers/renderFarm';
import { currentPath } from './helpers/locationPath';
import { sampleResult } from './helpers/poultryResult';
// After renderFarm, which replaces part of it: imported earlier, the page would use another copy.
import * as calculationService from '@/services/calculation.service';

vi.mock('@/services/configuration.service', async (importOriginal) => ({ ...(await importOriginal<typeof service>()), addFarm: vi.fn(), saveFarmDesign: vi.fn(), listConfigurations: vi.fn(), deleteConfiguration: vi.fn() }));
const say = vi.spyOn(calculationService, 'sayToFarm');
const put = vi.mocked(service.saveFarmDesign);
const list = vi.mocked(service.listConfigurations);

const saved = (id: string, name: string, district: string, updatedAt = 'v1') => ({ id, name, configType: 'poultry' as const, config: { ...PUNE, district }, description: '', updatedAt });
const HERE = saved('here', 'Broiler farm, Pune', 'Pune');
const NAGPUR = saved('n1', 'Broiler farm, Nagpur', 'Nagpur');
const NAGPUR2 = saved('n2', 'Broiler farm, Nagpur 2', 'Nagpur');

const box = () => within(screen.getByTestId('voice-bar'));
const line = () => box().getByTestId('guide-line').textContent;
const at = currentPath;
const type = async (text: string) => {
  if (!box().queryByRole('textbox')) fireEvent.click(box().getByRole('button', { name: 'Talk to Asha' }));
  fireEvent.change(box().getByRole('textbox'), { target: { value: text } });
  await act(async () => void fireEvent.click(box().getByRole('button', { name: 'Send' })));
};
const tap = (name: string) => act(async () => void fireEvent.click(box().getByRole('button', { name })));
/** The farmer's own farm, saved in the account and open. */
const openMine = async () => {
  saveDraft(PUNE);
  saveOpenFarm({ id: 'here', owner: 'u1', onServer: true, updatedAt: 'v1', dirty: false, name: HERE.name, config: PUNE, assumptions: {}, loanTerms: null });
  renderFarm('/farm', { signedIn: true });
  await screen.findByTestId('voice-bar');
  await screen.findByTestId('viewer');
};
const change = () => act(() => middle.edit!({ length: 30 }));

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  clearOpenFarm();
  window.localStorage.setItem('farm.assistant.voice', 'off');
  calc.mockResolvedValue(sampleResult());
  put.mockImplementation(async (_token, id) => ({ ...HERE, id, updatedAt: 'v2' }));
  list.mockResolvedValue([HERE, NAGPUR]);
});
afterEach(() => {
  expect(service.deleteConfiguration).not.toHaveBeenCalled();
  window.localStorage.clear();
  clearOpenFarm();
});

describe('start another farm', () => {
  it('saves this one first, then opens the questions', async () => {
    await openMine();
    change();
    let arrive = () => {};
    put.mockImplementationOnce(() => new Promise((resolve) => (arrive = () => resolve({ ...HERE, updatedAt: 'v2' }))));
    await type('start another farm');
    expect(put.mock.calls[0][2].config.length).toBe(30);
    expect(at()).toBe('/farm');
    await act(async () => arrive());
    expect(at()).toBe('/start');
  });

  it('is also an answer to "what is wrong with it?"', async () => {
    await openMine();
    say.mockResolvedValueOnce({ kind: 'ask', question: { id: 'what-wrong', choices: ['cost', 'income', 'size', 'bird'].map((id) => ({ id, actions: [] })) } });
    await type("I don't like this farm");
    expect(line()).toBe('What is wrong with it?');
    change();
    await type('start another farm');
    expect(put.mock.calls[0][2].config.length).toBe(30);
    expect(at()).toBe('/start');
  });

  it.each([
    ['the save fails', 0, 'I could not save your farm yet.'],
    ['it was changed elsewhere too', 409, 'This farm was also changed on another device'],
  ])('stays when %s, and says so', async (_, status, text) => {
    await openMine();
    change();
    put.mockRejectedValue(new service.ConfigurationError('no', status));
    await type('plan a new farm');
    expect(at()).toBe('/farm');
    expect(line()).toContain(text);
    expect(line()).toContain('So I stay on this farm for now.');
    expect(middle.config!.length).toBe(30);
  });

  it('what she said stays when the figures, and with them her introduction, come later', async () => {
    let figures = () => {};
    calc.mockImplementation(() => new Promise((resolve) => (figures = () => resolve(sampleResult()))));
    await openMine();
    change();
    put.mockRejectedValue(new service.ConfigurationError('no', 0));
    await waitFor(() => expect(calc).toHaveBeenCalled());
    await type('start another farm');
    expect(line()).toContain('I could not save your farm yet.');
    await act(async () => figures());
    await screen.findByTestId('money-year');
    expect(line()).toContain('I could not save your farm yet.');
  });

  it('a newer order takes its place, and the farm is not left later on', async () => {
    await openMine();
    change();
    let arrive = () => {};
    put.mockImplementationOnce(() => new Promise((resolve) => (arrive = () => resolve({ ...HERE, updatedAt: 'v2' }))));
    await type('start another farm');
    await type('save my farm');
    await act(async () => arrive());
    expect(at()).toBe('/farm');
  });

  it('needs an account: the demo offers to sign up, and "no" stays', async () => {
    renderFarm('/demo');
    await screen.findByTestId('voice-bar');
    await type('start another farm');
    expect(line()).toBe('Planning and saving your own farms needs an account. Would you like to sign up?');
    await type('no');
    expect(at()).toBe('/demo');
    await type('start another farm');
    await type('yes');
    expect(at()).toBe('/signup');
  });

  it('leaves a farm kept on the device where it is', async () => {
    saveGuestFarm(guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: 'no' }));
    renderFarm('/start/farm');
    await screen.findByTestId('voice-bar');
    await type('नया फार्म बनाओ');
    expect(line()).toContain('This farm stays on this device.');
    await tap('Sign up to plan your own');
    expect(at()).toBe('/signup');
    expect(loadGuestFarm()).not.toBeNull();
  });
});

describe('open a saved farm', () => {
  it('opens the one whose name fits, after saving this one', async () => {
    await openMine();
    change();
    await type('open my Nagpur farm');
    await waitFor(() => expect(at()).toBe('/farm/open/n1'));
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('asks when several fit, and takes a tap or the rest of the name', async () => {
    list.mockResolvedValue([HERE, NAGPUR, NAGPUR2]);
    await openMine();
    await type('open my Nagpur farm');
    expect(line()).toBe('Which farm shall I open?');
    expect(box().queryByRole('button', { name: HERE.name })).toBeNull();
    await type('nagpur 2');
    expect(at()).toBe('/farm/open/n2');
  });

  it('opens by a tap', async () => {
    await openMine();
    await type('open my farms');
    await tap(NAGPUR.name);
    expect(at()).toBe('/farm/open/n1');
  });

  it('names the farms there are when none fits, and keeps this one on "no"', async () => {
    await openMine();
    await type('open my Satara farm');
    expect(line()).toBe('I found no farm called “satara”. Is it one of these?');
    await type('no');
    expect(line()).toContain('your farm stays as it is');
    expect(at()).toBe('/farm');
  });

  it('says so when it is this farm, the only farm, or there is none', async () => {
    await openMine();
    await type('open my Pune farm');
    expect(line()).toBe('“Broiler farm, Pune” is already open.');
    list.mockResolvedValue([HERE]);
    await type('open my farms');
    expect(line()).toBe('This is your only saved farm.');
  });

  it('asks when the name fits this farm and another', async () => {
    list.mockResolvedValue([HERE, saved('p2', 'Layer farm, Pune', 'Pune')]);
    await openMine();
    await type('open my Pune farm');
    expect(line()).toBe('Which farm shall I open?');
    expect(at()).toBe('/farm');
  });

  it('says so when the farms cannot be read', async () => {
    list.mockRejectedValue(new Error('offline'));
    await openMine();
    await type('open my Nagpur farm');
    expect(line()).toBe('Could not open your farm, try again.');
    expect(at()).toBe('/farm');
  });

  it('stays when this farm cannot be saved', async () => {
    await openMine();
    change();
    put.mockRejectedValue(new service.ConfigurationError('down'));
    await type('open my Nagpur farm');
    expect(at()).toBe('/farm');
    expect(line()).toContain('So I stay on this farm for now.');
  });
});

describe('open a part of the shed', () => {
  const part = () => screen.getByTestId('part-editor').getAttribute('data-part');
  it('opens the part itself, also from another part and from a money page', async () => {
    await openMine();
    await type('show me the roof');
    expect(part()).toBe('roof');
    await type('show me the side walls');
    expect(part()).toBe('sideWalls');
    expect(at()).toBe('/farm/sheds');
    await type('show me the cost');
    expect(at()).toBe('/farm/money/cost');
    await type('दरवाज़ा दिखाओ');
    expect(part()).toBe('entry');
    // A tap after that is not taken back by what was asked before.
    fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: 'Frame' }));
    expect(part()).toBe('frame');
    expect(put).not.toHaveBeenCalled();
  });

  it('opens the Land and the Space parts by name', async () => {
    await openMine();
    await type('ज़मीन दिखाओ');
    expect(part()).toBe('land');
    await type('show space for birds');
    expect(part()).toBe('space');
    expect(put).not.toHaveBeenCalled();
  });
});
