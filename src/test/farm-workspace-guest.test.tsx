import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider, useFarm } from '@/context/FarmWorkspaceContext';
import { loadDraft, saveDraft } from '@/lib/configPersistence';
import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { clearGuestFarm, guestFarmFromPlan, loadGuestFarm, saveGuestFarm, type GuestFarm } from '@/lib/guestFarm';
import { normalizeFarmConfig } from '@/types/farm';
import * as calculationService from '@/services/calculation.service';
import { sampleResult } from './helpers/poultryResult';
import { plan, request } from './fixtures/guestPlan';

vi.mock('@/components/ui/sonner', () => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
  return { toast };
});
vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});
const calc = vi.mocked(calculationService.calculateFarm);

function renderWorkspace(path: string) {
  function wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={[path]}>
        <I18nProvider>
          <AuthProvider>
            <FarmWorkspaceProvider base={path.startsWith('/start') ? '/start/farm' : '/farm'}>{children}</FarmWorkspaceProvider>
          </AuthProvider>
        </I18nProvider>
      </MemoryRouter>
    );
  }
  return renderHook(() => useFarm(), { wrapper });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  clearGuestFarm();
  window.localStorage.setItem('farm.locale', 'en');
  calc.mockResolvedValue(sampleResult());
});
afterEach(() => {
  window.localStorage.clear();
  clearGuestFarm();
});

const guest = (over: Partial<GuestFarm> = {}) => ({ ...guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null }), ...over });
const wait300 = () => act(() => new Promise((r) => setTimeout(r, 350)));

describe('the farm workspace on the guest farm', () => {
  it('opens the guest farm with its prices and loan share, and never touches the signed-in draft', async () => {
    saveDraft(normalizeFarmConfig({ district: 'Nashik', state: 'Maharashtra', length: 40, width: 10, eavesHeight: 2.5, ridgeHeight: 3.5 }));
    saveGuestFarm(guest({ assumptions: { saleInrPerKg: 111 }, loanSharePct: 0 }));
    const { result } = renderWorkspace('/start/farm');
    expect(result.current.initialSource).toBe('guest');
    expect(result.current.config.district).toBe('Pune');
    expect((result.current.assumptions as unknown as Record<string, number>).saleInrPerKg).toBe(111);
    expect(result.current.loanTerms.loanSharePct).toBe(0);
    act(() => result.current.patchConfig({ length: 36 }));
    await wait300();
    expect(loadDraft()?.district).toBe('Nashik');
    expect(loadGuestFarm()).toMatchObject({ edited: true, config: { length: 36 } });
  });

  it('does not mark the farm edited just by opening it', async () => {
    saveGuestFarm(guest());
    renderWorkspace('/start/farm');
    await wait300();
    expect(loadGuestFarm()?.edited).toBe(false);
  });

  it('saves a waiting edit when the page is hidden (a reload does not unmount React)', () => {
    saveGuestFarm(guest());
    const { result } = renderWorkspace('/start/farm');
    act(() => result.current.patchConfig({ width: 9 }));
    window.dispatchEvent(new Event('pagehide'));
    expect(loadGuestFarm()?.config.width).toBe(9);
  });

  it('keeps loan term edits', async () => {
    saveGuestFarm(guest());
    const { result } = renderWorkspace('/start/farm');
    act(() => result.current.setLoanTerms({ ...result.current.loanTerms, interestPct: 8 }));
    await wait300();
    expect(loadGuestFarm()?.loanTerms?.interestPct).toBe(8);
  });

  it('dismisses the welcome note for good', () => {
    saveGuestFarm(guest());
    const { result } = renderWorkspace('/start/farm');
    expect(result.current.welcome?.birds).toBe(1000);
    act(() => result.current.dismissWelcome());
    expect(result.current.welcome).toBeNull();
    expect(loadGuestFarm()?.welcome).toBeNull();
  });

  it('has no welcome note on /farm', () => {
    saveGuestFarm(guest());
    const { result } = renderWorkspace('/farm');
    expect(result.current.welcome).toBeNull();
  });

  it('clears the guest farm when /farm takes a hand-off, and opens with its loan terms', () => {
    saveGuestFarm(guest());
    const terms = { loanSharePct: 0, interestPct: 8, tenureYears: 6, moratoriumMonths: 3, frequency: 'monthly' as const };
    saveEstimateHandoff(normalizeFarmConfig({ district: 'Pune', state: 'Maharashtra' }), {}, Date.now(), 0, terms);
    const { result } = renderWorkspace('/farm');
    expect(loadGuestFarm()).toBeNull();
    expect(result.current.loanTerms).toEqual(terms);
  });

  it('leaves a stale hand-off alone: the guest farm edited after tapping Save stays, and /farm opens without it', () => {
    const terms = { loanSharePct: 0, interestPct: 8, tenureYears: 6, moratoriumMonths: 3, frequency: 'monthly' as const };
    saveEstimateHandoff(normalizeFarmConfig({ district: 'Satara', state: 'Maharashtra' }), {}, Date.now() - 5000, 0, terms);
    saveGuestFarm(guest({ assumptions: { saleInrPerKg: 123 } }));
    const { result } = renderWorkspace('/farm');
    expect(result.current.config.district).not.toBe('Satara');
    expect(result.current.initialSource).not.toBe('estimate');
    expect(loadGuestFarm()).toMatchObject({ assumptions: { saleInrPerKg: 123 } });
  });

  it('judges a hand-off by the guest farm stamp it names, not the clock', () => {
    const real = Date.now();
    const now = vi.spyOn(Date, 'now');
    // The clock ran a minute ahead when the farm was last edited, then was corrected before Save.
    now.mockReturnValue(real + 60_000);
    saveGuestFarm(guest());
    now.mockRestore();
    const stamp = loadGuestFarm()?.updatedAt;
    // Older than the guest farm by the clock, but naming its stamp: it is the farm as it is, so it is taken.
    saveEstimateHandoff(normalizeFarmConfig({ district: 'Satara', state: 'Maharashtra' }), {}, real, undefined, undefined, stamp);
    const { result } = renderWorkspace('/farm');
    expect(result.current.initialSource).toBe('estimate');
    expect(loadGuestFarm()).toBeNull();
  });

  it('leaves a hand-off alone when the guest farm was edited after Save, even after the clock went back', () => {
    const real = Date.now();
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(real);
    saveGuestFarm(guest());
    const stamp = loadGuestFarm()?.updatedAt;
    saveEstimateHandoff(normalizeFarmConfig({ district: 'Satara', state: 'Maharashtra' }), {}, real, undefined, undefined, stamp);
    // The clock goes back a minute, then the farmer edits: by time the edit looks older than the hand-off.
    now.mockReturnValue(real - 60_000);
    saveGuestFarm(guest({ assumptions: { saleInrPerKg: 123 } }));
    now.mockRestore();
    const { result } = renderWorkspace('/farm');
    expect(result.current.initialSource).not.toBe('estimate');
    expect(loadGuestFarm()).toMatchObject({ assumptions: { saleInrPerKg: 123 } });
  });

  it('takes a hand-off over a stored guest farm that has no updatedAt (older data)', () => {
    const { updatedAt: _u, ...older } = guest();
    window.localStorage.setItem('farm.guest.v1', JSON.stringify({ v: 1, farm: older }));
    saveEstimateHandoff(normalizeFarmConfig({ district: 'Satara', state: 'Maharashtra' }), {}, Date.now() - 5000);
    const { result } = renderWorkspace('/farm');
    expect(result.current.initialSource).toBe('estimate');
    expect(loadGuestFarm()).toBeNull();
  });

  it('writes the signed-in draft on pagehide too', () => {
    const { result } = renderWorkspace('/farm');
    act(() => result.current.patchConfig({ district: 'Satara' }));
    window.dispatchEvent(new Event('pagehide'));
    expect(loadDraft()?.district).toBe('Satara');
  });
});
