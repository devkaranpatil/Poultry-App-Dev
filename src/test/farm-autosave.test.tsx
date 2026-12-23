import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDraft, saveDraft } from '@/lib/configPersistence';
import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { clearOpenFarm, loadOpenFarm, saveOpenFarm, type OpenFarm } from '@/lib/openFarm';
import { pushLeftover, sendLeftover } from '@/lib/farmSync';
import { guestFarmFromPlan, loadGuestFarm, saveGuestFarm } from '@/lib/guestFarm';
import * as service from '@/services/configuration.service';
import { useFarmWorkspace } from '@/hooks/useFarmWorkspace';
import { AuthProvider } from '@/context/AuthContext';
import { I18nProvider } from '@/context/I18nContext';
import { plan, request } from './fixtures/guestPlan';
import { PUNE, calc, renderFarm } from './helpers/renderFarm';
import { sampleResult } from './helpers/poultryResult';

vi.mock('@/services/configuration.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/configuration.service')>();
  return { ...actual, addFarm: vi.fn(), saveFarmDesign: vi.fn() };
});
const add = vi.mocked(service.addFarm);
const put = vi.mocked(service.saveFarmDesign);

const ID = '2f1c5f7e-8a7b-4c1d-9e2f-3a4b5c6d7e8f';
const stored = (id: string, updatedAt: string) => ({ id, name: 'Saved', configType: 'poultry' as const, config: PUNE, description: '', updatedAt });
const record = (over: Partial<OpenFarm> = {}): OpenFarm => ({ id: ID, owner: 'u1', onServer: true, updatedAt: 'v1', dirty: false, name: 'North', config: PUNE, assumptions: {}, loanTerms: null, ...over });

const open = (farm: OpenFarm) => {
  saveDraft(farm.config);
  saveOpenFarm(farm);
};
const sheds = () => screen.findByRole('spinbutton', { name: 'Number of sheds' }, { timeout: 3000 });
const setSheds = async (value: string) => {
  const field = await sheds();
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const status = (text: string) => waitFor(() => expect(screen.getByTestId('save-status')).toHaveTextContent(text), { timeout: 4000 });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  clearOpenFarm();
  calc.mockResolvedValue(sampleResult());
  add.mockImplementation(async (_token, farm) => stored(farm.id, 'v1'));
  put.mockImplementation(async (_token, id) => stored(id, 'v2'));
});
afterEach(() => {
  window.localStorage.clear();
  clearOpenFarm();
});

describe('a farm saves itself to the account', () => {
  it('adds a farm chosen from the questions at once, with its own prices, and leaves the farm kept on the device', async () => {
    const guest = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: 'no' });
    saveGuestFarm(guest);
    saveEstimateHandoff(PUNE, { feedInrPerKg: 41 }, Date.now(), 0, undefined, undefined, guest.welcome!);
    renderFarm('/farm/sheds', { signedIn: true });
    await status('Saved');
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][1]).toMatchObject({ name: 'Broiler farm, Pune', config: { district: 'Pune' }, assumptions: { feedInrPerKg: 41 }, loanTerms: { loanSharePct: 0 } });
    expect(Object.keys(add.mock.calls[0][1].assumptions!)).toEqual(['feedInrPerKg']);
    // An open part comes first; the note is there once it is closed.
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('region', { name: 'This is your suggested farm' })).toBeInTheDocument();
    expect(loadGuestFarm()).not.toBeNull();
    expect(loadOpenFarm()).toMatchObject({ onServer: true, dirty: false, owner: 'u1' });
  });

  it('keeps the farm handed over when part of the page is still loading as it opens', async () => {
    saveEstimateHandoff(PUNE, {}, Date.now());
    let loaded = false;
    let finish = () => {};
    const loading = new Promise<void>((resolve) => { finish = () => { loaded = true; resolve(); }; });
    const Part = () => {
      if (!loaded) throw loading;
      return null;
    };
    const Page = () => {
      const farm = useFarmWorkspace({ base: '/farm' });
      return <><p>{farm.config.district || 'blank'}</p><Part /></>;
    };
    render(<I18nProvider><AuthProvider><MemoryRouter><Suspense fallback="loading"><Page /></Suspense></MemoryRouter></AuthProvider></I18nProvider>);
    await act(async () => finish());
    expect(await screen.findByText('Pune')).toBeInTheDocument();
    expect(window.localStorage.getItem('farm.estimateHandoff.v1')).toBeNull();
  });

  it('saves a change to an opened farm by its id, from the version it started with', async () => {
    open(record({ assumptions: { feedInrPerKg: 39 } }));
    renderFarm('/farm/sheds', { signedIn: true });
    await sheds();
    await status('Saved');
    expect(put).not.toHaveBeenCalled();
    await setSheds('3');
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1), { timeout: 4000 });
    expect(put.mock.calls[0]).toEqual(['tok', ID, expect.objectContaining({ config: expect.objectContaining({ shedCount: 3 }), assumptions: { feedInrPerKg: 39 } }), 'v1']);
    await setSheds('4');
    await waitFor(() => expect(put).toHaveBeenCalledTimes(2), { timeout: 4000 });
    expect(put.mock.calls[1][3]).toBe('v2');
    expect(add).not.toHaveBeenCalled();
  });

  it('sends a change still waiting when the farm is left', async () => {
    open(record());
    const view = renderFarm('/farm/sheds', { signedIn: true });
    await setSheds('5');
    view.unmount();
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(put.mock.calls[0][2].config.shedCount).toBe(5);
  });

  it('does not save an untouched or unfinished farm, the sample farm, or anything signed out', async () => {
    const empty = renderFarm('/farm/sheds', { signedIn: true });
    await screen.findByRole('group', { name: 'Parts of the farm' }, { timeout: 3000 });
    empty.unmount();
    const demo = renderFarm('/demo/sheds', { signedIn: true });
    await setSheds('3');
    demo.unmount();
    open(record());
    const out = renderFarm('/farm/sheds');
    await setSheds('3');
    out.unmount();
    await act(() => new Promise((resolve) => setTimeout(resolve, 1500)));
    expect(add).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('says when a save failed, and tries again when the connection is back', async () => {
    put.mockRejectedValueOnce(new service.ConfigurationError('down'));
    open(record());
    renderFarm('/farm/sheds', { signedIn: true });
    await setSheds('3');
    await status('Not saved, trying again');
    expect(loadOpenFarm()).toMatchObject({ dirty: true, config: { shedCount: 3 } });
    fireEvent(window, new Event('online'));
    await status('Saved');
    expect(loadOpenFarm()?.dirty).toBe(false);
  });

  it('stops when the farm was changed on another device, and keeps both if the farmer says so', async () => {
    put.mockRejectedValueOnce(new service.ConfigurationError('changed', 409));
    open(record());
    renderFarm('/farm/sheds', { signedIn: true });
    await setSheds('3');
    expect(await screen.findByText(/changed on another device/, {}, { timeout: 4000 })).toBeInTheDocument();
    await setSheds('4');
    await act(() => new Promise((resolve) => setTimeout(resolve, 1500)));
    expect(put).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Keep both' }));
    await status('Saved');
    expect(add.mock.calls[0][1]).toMatchObject({ name: 'North', config: { shedCount: 4 } });
    expect(add.mock.calls[0][1].id).not.toBe(ID);
  });

  it('keeps a farm deleted elsewhere while it is being worked on, as a new farm', async () => {
    put.mockRejectedValueOnce(new service.ConfigurationError('gone', 404));
    open(record());
    renderFarm('/farm/sheds', { signedIn: true });
    await setSheds('3');
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1), { timeout: 4000 });
    await waitFor(() => expect(loadOpenFarm()?.id).not.toBe(ID));
    expect(add.mock.calls[0][1].name).toBe('North');
  });

  it("never shows or saves another person's farm left on this device", async () => {
    open(record({ owner: 'someone-else', dirty: true }));
    renderFarm('/farm/sheds', { signedIn: true });
    await screen.findByRole('group', { name: 'Parts of the farm' }, { timeout: 3000 });
    expect(screen.queryByText('Pune, Maharashtra')).toBeNull();
    expect(loadDraft()).toBeNull();
    await act(() => new Promise((resolve) => setTimeout(resolve, 1500)));
    expect(add).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('sends what an earlier visit could not save before another farm takes its place', async () => {
    open(record({ dirty: true }));
    put.mockRejectedValueOnce(new service.ConfigurationError('down'));
    expect(await pushLeftover('tok', 'u1')).toBe(false);
    expect(loadOpenFarm()?.dirty).toBe(true);
    expect(await pushLeftover('tok', 'u1')).toBe(true);
    expect(loadOpenFarm()).toMatchObject({ dirty: false, updatedAt: 'v2' });
    expect(await pushLeftover('tok', 'u1')).toBe(true);
    expect(put).toHaveBeenCalledTimes(2);
  });

  it('keeps both when the farmer leaves a farm that was also changed elsewhere, so another can be opened', async () => {
    open(record({ dirty: true }));
    put.mockRejectedValueOnce(new service.ConfigurationError('changed', 409));
    expect(await pushLeftover('tok', 'u1')).toBe(true);
    expect(add.mock.calls[0][1]).toMatchObject({ name: 'North' });
    expect(add.mock.calls[0][1].id).not.toBe(ID);
    expect(loadOpenFarm()?.dirty).toBe(false);
  });

  it('keeps trying to send a left farm while a new one is already open', async () => {
    vi.useFakeTimers();
    try {
      open(record({ dirty: true }));
      put.mockRejectedValueOnce(new service.ConfigurationError('down'));
      sendLeftover('tok', 'u1');
      clearOpenFarm();
      await vi.advanceTimersByTimeAsync(16_000);
      expect(put).toHaveBeenCalledTimes(2);
      expect(put.mock.calls[1][1]).toBe(ID);
    } finally {
      vi.useRealTimers();
    }
  });
});
