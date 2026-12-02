import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearGuestFarm, guestFarmFromPlan, saveGuestFarm } from '@/lib/guestFarm';
import { plan, request } from './fixtures/guestPlan';
import { currentPath, renderFarm } from './helpers/renderFarm';

const guest = () => guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });

afterEach(() => {
  clearGuestFarm();
  window.localStorage.clear();
});

describe('/start/farm, the visitor\'s own farm', () => {
  it('opens the guest farm on the farm screen, with no Saved setups', async () => {
    saveGuestFarm(guest());
    renderFarm('/start/farm');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Farm tabs' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Saved setups/i })).toBeNull();
  });

  it('keeps an old section address working', async () => {
    saveGuestFarm(guest());
    renderFarm('/start/farm/water');
    expect(await screen.findByRole('heading', { level: 1, name: 'Water' }, { timeout: 3000 })).toBeInTheDocument();
  });

  it('sends a visitor with an unreadable guest farm to the questions', async () => {
    window.localStorage.setItem('farm.guest.v1', '{oops');
    renderFarm('/start/farm/money/cost');
    await waitFor(() => expect(currentPath()).toBe('/start'));
  });

  it('sends a visitor with no guest farm to the questions', async () => {
    renderFarm('/start/farm');
    await waitFor(() => expect(currentPath()).toBe('/start'));
  });

  it('links the money tabs under the guest base', async () => {
    saveGuestFarm(guest());
    renderFarm('/start/farm/money/earnings');
    const tabs = await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
    expect(within(tabs).getByRole('link', { name: 'Earnings' })).toHaveAttribute('href', '/start/farm/money/earnings');
  });
});
