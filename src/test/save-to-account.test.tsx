import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearGuestFarm, guestFarmFromPlan, loadGuestFarm, saveGuestFarm, type GuestFarm } from '@/lib/guestFarm';
import * as handoff from '@/lib/estimateHandoff';
import { takeEstimateHandoff } from '@/lib/estimateHandoff';
import { saveDraft } from '@/lib/configPersistence';
import { plan, request } from './fixtures/guestPlan';
import { PUNE, renderFarm } from './helpers/renderFarm';
import { currentPath } from './helpers/locationPath';
import { authMock } from './helpers/mockSupabase';

vi.mock('@/lib/estimateHandoff', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/estimateHandoff')>();
  return { ...actual, saveEstimateHandoff: vi.fn(actual.saveEstimateHandoff) };
});

const TERMS = { loanSharePct: 0, interestPct: 9.5, tenureYears: 6, moratoriumMonths: 3, frequency: 'monthly' } as const;

const guest = (over: Partial<GuestFarm> = {}) => ({ ...guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: 'no' }), ...over });

afterEach(() => {
  vi.mocked(handoff.saveEstimateHandoff).mockClear();
  authMock.reset();
  clearGuestFarm();
  window.localStorage.clear();
});

describe('Save to my account', () => {
  it('signed in: hands the farm with its prices and loan terms to /farm and clears the guest farm', async () => {
    saveGuestFarm(guest({ assumptions: { saleInrPerKg: 111 }, loanTerms: { ...TERMS } }));
    renderFarm('/start/farm/sheds', { signedIn: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Save to my account' }, { timeout: 3000 }));
    expect(vi.mocked(handoff.saveEstimateHandoff)).toHaveBeenCalledTimes(1);
    const [config, overrides, , share, terms] = vi.mocked(handoff.saveEstimateHandoff).mock.calls[0];
    expect(config.district).toBe('Pune');
    expect(overrides).toMatchObject({ saleInrPerKg: 111 });
    expect(share).toBe(0);
    expect(terms).toEqual(TERMS);
    await waitFor(() => expect(currentPath()).toBe('/farm'));
    expect(loadGuestFarm()).toBeNull();
    expect(await screen.findByRole('link', { name: 'Pune, Maharashtra' }, { timeout: 3000 })).toBeInTheDocument();
  });

  it('signed out: opens the sign-in box, keeps the guest farm, and leaves the hand-off for /farm', async () => {
    saveGuestFarm(guest());
    renderFarm('/start/farm/sheds', { signedIn: false });
    fireEvent.click(await screen.findByRole('button', { name: 'Save to my account' }, { timeout: 3000 }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(loadGuestFarm()).not.toBeNull();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(loadGuestFarm()).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Save to my account' })).toBeInTheDocument();
    expect(takeEstimateHandoff()).toMatchObject({ config: { district: 'Pune' }, loanTerms: { loanSharePct: 0 } });
  });

  it('writes an edit made just before Save, so the hand-off names the edited farm and /farm takes it', async () => {
    saveGuestFarm(guest());
    renderFarm('/start/farm/sheds', { signedIn: false });
    const field = await screen.findByRole('spinbutton', { name: 'Number of sheds' }, { timeout: 3000 });
    fireEvent.change(field, { target: { value: '3' } });
    fireEvent.blur(field);
    // Well inside the 300 ms the page waits before writing the farm.
    fireEvent.click(screen.getByRole('button', { name: 'Save to my account' }));
    const stored = loadGuestFarm();
    expect(stored?.config.shedCount).toBe(3);
    const call = vi.mocked(handoff.saveEstimateHandoff).mock.calls[0];
    expect(call[0].shedCount).toBe(3);
    expect(call[5]).toBe(stored?.updatedAt);
    // The flushed write's timer is gone: nothing writes the farm again afterwards.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(loadGuestFarm()?.updatedAt).toBe(stored?.updatedAt);
  });

  it('shows Save to my account only on the guest farm', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/sheds');
    await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
    expect(screen.queryByRole('button', { name: 'Save to my account' })).toBeNull();
  });
});
