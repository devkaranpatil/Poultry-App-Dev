import { act, renderHook, waitFor } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider, useFarm } from '@/context/FarmWorkspaceContext';
import { buildShareUrl, loadDraft, saveDraft } from '@/lib/configPersistence';
import { toast } from '@/components/ui/sonner';
import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import * as calculationService from '@/services/calculation.service';
import { sampleResult } from './helpers/poultryResult';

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

const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

function routedWrapper(entry: string | { pathname: string; state?: unknown } = '/') {
  return function Routed({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={[entry]}>
        <I18nProvider>
          <AuthProvider>
            <FarmWorkspaceProvider>{children}</FarmWorkspaceProvider>
          </AuthProvider>
        </I18nProvider>
      </MemoryRouter>
    );
  };
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <I18nProvider>
        <AuthProvider>
          <FarmWorkspaceProvider>{children}</FarmWorkspaceProvider>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  calc.mockResolvedValue(sampleResult());
});

// A share test puts its link in the address; a failing assertion must not leave it there for the next test.
afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('farm workspace state', () => {
  it('starts from the draft and calculates it once complete', async () => {
    saveDraft(PUNE);
    const { result } = renderHook(() => useFarm(), { wrapper });
    expect(result.current.initialSource).toBe('draft');
    expect(result.current.config.district).toBe('Pune');
    await waitFor(() => expect(result.current.activeResult).not.toBeNull(), { timeout: 3000 });
    expect(calc).toHaveBeenCalledTimes(1);
  });

  it('prefers a hand-off over the draft, with its prices', () => {
    saveDraft(PUNE);
    saveEstimateHandoff({ ...PUNE, district: 'Nashik', shedCount: 3 }, { feedInrPerKg: 41 });
    const { result } = renderHook(() => useFarm(), { wrapper });
    expect(result.current.initialSource).toBe('estimate');
    expect(result.current.config).toMatchObject({ district: 'Nashik', shedCount: 3 });
    expect(result.current.assumptions.feedInrPerKg).toBe(41);
  });

  it('starts with no bank loan when the hand-off says the farmer chose none', () => {
    saveEstimateHandoff(PUNE, {}, Date.now(), 0);
    const { result } = renderHook(() => useFarm(), { wrapper });
    expect(result.current.loanTerms.loanSharePct).toBe(0);
    expect(result.current.loanTerms.interestPct).toBeGreaterThan(0);
  });

  it('lists what is missing for an empty farm and does not calculate', () => {
    const { result } = renderHook(() => useFarm(), { wrapper });
    expect(result.current.initialSource).toBe('empty');
    expect(result.current.isVisualizerReady).toBe(false);
    expect(result.current.missingItems.length).toBeGreaterThan(0);
    expect(calc).not.toHaveBeenCalled();
  });

  it('patches the config and recalculates', async () => {
    saveDraft(PUNE);
    const { result } = renderHook(() => useFarm(), { wrapper });
    await waitFor(() => expect(calc).toHaveBeenCalledTimes(1), { timeout: 3000 });
    act(() => result.current.patchConfig({ shedCount: 2 }));
    expect(result.current.config.shedCount).toBe(2);
    await waitFor(() => expect(calc).toHaveBeenCalledTimes(2), { timeout: 3000 });
  });

  it('throws outside the provider', () => {
    expect(() => renderHook(() => useFarm())).toThrow();
  });

  it('says what is wrong when the ridge is no higher than the eaves', () => {
    saveDraft(PUNE);
    const { result } = renderHook(() => useFarm(), { wrapper });
    expect(result.current.missingItems).toEqual([]);
    act(() => result.current.takeDesign({ config: { ...PUNE, eavesHeight: 3.5, ridgeHeight: 3.5 }, assumptions: result.current.assumptions }));
    expect(result.current.isVisualizerReady).toBe(false);
    expect(result.current.missingItems).toEqual(['Ridge (m)']);
  });

  it('skips the draft-restored toast for a farm that was just opened', () => {
    saveDraft(PUNE);
    renderHook(() => useFarm(), { wrapper: routedWrapper({ pathname: '/farm', state: { opened: true } }) });
    expect(vi.mocked(toast)).not.toHaveBeenCalled();
  });

  it('still tells the farmer a draft was restored otherwise', () => {
    saveDraft(PUNE);
    renderHook(() => useFarm(), { wrapper: routedWrapper('/farm') });
    expect(vi.mocked(toast)).toHaveBeenCalledTimes(1);
  });

  it('keeps a shared farm on /farm and clears the share param there', async () => {
    const shared = normalizeFarmConfig({ ...PUNE, district: 'Satara' });
    const url = new URL(buildShareUrl(shared));
    window.history.replaceState(null, '', `/farm${url.search}`);
    const { result } = renderHook(() => ({ farm: useFarm(), location: useLocation() }), {
      wrapper: routedWrapper(`/farm${url.search}`),
    });
    expect(result.current.farm.initialSource).toBe('shared');
    expect(result.current.farm.config.district).toBe('Satara');
    // The param is cleared on the next tick, after any move a child page makes first.
    await waitFor(() => expect(result.current.location.search).toBe(''));
    expect(result.current.location.pathname).toBe('/farm');
  });

  it('lets a child page move on while the share link is being cleared', async () => {
    const setup = new URL(buildShareUrl(PUNE)).search;
    // The workspace reads the share param from the browser's address, as it does in the app.
    window.history.replaceState(null, '', `/farm${setup}`);
    function MoveOn() {
      const navigate = useNavigate();
      useEffect(() => {
        navigate('/farm/money/cost', { replace: true });
      }, [navigate]);
      return null;
    }
    const { result } = renderHook(() => ({ farm: useFarm(), location: useLocation() }), {
      wrapper: ({ children }) => (
        <MemoryRouter initialEntries={[`/farm${setup}`]}>
          <I18nProvider>
            <AuthProvider>
              <FarmWorkspaceProvider>
                <MoveOn />
                {children}
              </FarmWorkspaceProvider>
            </AuthProvider>
          </I18nProvider>
        </MemoryRouter>
      ),
    });
    await waitFor(() => expect(result.current.location.pathname).toBe('/farm/money/cost'));
    expect(result.current.farm.config.district).toBe('Pune');
  });
});

describe('one undo for the whole farm', () => {
  const open = () => {
    saveDraft(PUNE);
    return renderHook(() => useFarm(), { wrapper }).result;
  };

  it('takes back a setting, a price and a loan term, newest first', () => {
    const farm = open();
    const { assumptions, loanTerms } = farm.current;
    act(() => farm.current.patchConfig({ roofType: 'monitor' }));
    act(() => farm.current.setAssumptions({ ...farm.current.assumptions, feedInrPerKg: 41 }));
    act(() => farm.current.setLoanTerms({ ...farm.current.loanTerms, interestPct: 9 }));
    act(() => void farm.current.history.undo());
    expect(farm.current.loanTerms).toEqual(loanTerms);
    expect(farm.current.assumptions.feedInrPerKg).toBe(41);
    act(() => void farm.current.history.undo());
    expect(farm.current.assumptions).toEqual(assumptions);
    act(() => void farm.current.history.undo());
    expect(farm.current.config.roofType).toBe('gable');
    expect(farm.current.history.canUndo).toBe(false);
    act(() => void farm.current.history.redo());
    expect(farm.current.config.roofType).toBe('monitor');
  });

  it('brings the farmer\'s own prices back when another bird is taken back', () => {
    const farm = open();
    act(() => farm.current.setAssumptions({ ...farm.current.assumptions, feedInrPerKg: 41 }));
    act(() => farm.current.patchConfig({ birdType: 'layer-cage' }));
    expect(farm.current.assumptions).toHaveProperty('eggInr');
    expect(farm.current.loanTerms.moratoriumMonths).toBe(12);
    act(() => void farm.current.history.undo());
    expect(farm.current.config.birdType).toBe('broiler');
    expect(farm.current.assumptions.feedInrPerKg).toBe(41);
    expect(farm.current.loanTerms.moratoriumMonths).toBe(0);
  });

  it('keeps both of two changes made at the same moment', () => {
    const farm = open();
    act(() => {
      farm.current.setAssumptions({ ...farm.current.assumptions, feedInrPerKg: 41 });
      farm.current.setLoanTerms({ ...farm.current.loanTerms, interestPct: 9 });
      farm.current.patchConfig({ width: 9 });
    });
    expect(farm.current).toMatchObject({ config: { width: 9 }, assumptions: { feedInrPerKg: 41 }, loanTerms: { interestPct: 9 } });
  });

  it('takes back a whole design in one step, and leaves an offered farm out', () => {
    const farm = open();
    const { config, assumptions } = farm.current;
    act(() => farm.current.setPreview({ ...PUNE, length: 40 }));
    expect(farm.current.modelConfig.length).toBe(40);
    expect(farm.current.history.canUndo).toBe(false);
    act(() => farm.current.setPreview(null));
    act(() => farm.current.takeDesign({ config: { ...PUNE, length: 20, roofType: 'monitor' }, assumptions: { ...assumptions, feedInrPerKg: 33 } }));
    act(() => void farm.current.history.undo());
    expect(farm.current.config).toEqual(config);
    expect(farm.current.assumptions).toEqual(assumptions);
  });

  it('counts one drag as one step', () => {
    const farm = open();
    act(() => farm.current.history.beginGroup());
    for (const length of [15, 16, 17]) act(() => farm.current.patchConfig({ length }));
    act(() => farm.current.history.endGroup());
    act(() => void farm.current.history.undo());
    expect(farm.current.config.length).toBe(14);
    expect(farm.current.history.canUndo).toBe(false);
  });

  it('does several actions as one step, and leaves the farm alone when one is refused', () => {
    const farm = open();
    const { config } = farm.current;
    act(() => void farm.current.act([{ action: 'length', to: 20 }, { action: 'roof', to: 'monitor' }, { action: 'feedInrPerKg', to: 41 }]));
    expect(farm.current).toMatchObject({ config: { length: 20, roofType: 'monitor' }, assumptions: { feedInrPerKg: 41 } });
    act(() => void farm.current.history.undo());
    expect(farm.current.config).toEqual(config);
    expect(farm.current.history.canUndo).toBe(false);

    let answer: ReturnType<typeof farm.current.act> | undefined;
    act(() => {
      answer = farm.current.act([{ action: 'length', to: 20 }, { action: 'width', to: 90 }]);
    });
    expect(answer).toMatchObject({ ok: false, refusal: { reason: 'outside-limits' } });
    expect(farm.current.config).toEqual(config);
  });

  it.each([[3.5, 3.5], [2.1, 2.1], [2.1, 2.15]])('puts a flat roof (%s/%s) back exactly when a drag is cancelled', (eavesHeight, ridgeHeight) => {
    saveDraft({ ...PUNE, eavesHeight, ridgeHeight });
    const farm = renderHook(() => useFarm(), { wrapper }).result;
    const { config } = farm.current;
    expect(config).toMatchObject({ eavesHeight, ridgeHeight });
    for (const patch of [{ ridgeHeight: 5 }, { eavesHeight: 1.6 }]) {
      act(() => farm.current.history.beginGroup());
      act(() => farm.current.editModel(patch));
      expect(farm.current.config).not.toEqual(config);
      act(() => void farm.current.history.cancelGroup());
      act(() => farm.current.history.endGroup());
      expect(farm.current.config).toEqual(config);
      expect(farm.current.history.canUndo).toBe(false);
    }
  });
});

describe('saving the draft when the farm closes', () => {
  it('saves a change made just before leaving the farm', () => {
    saveDraft(PUNE);
    const { result, unmount } = renderHook(() => useFarm(), { wrapper });
    act(() => result.current.patchConfig({ length: 33 }));
    unmount(); // inside the 300 ms autosave window
    expect(loadDraft()?.length).toBe(33);
  });

  it('never writes the visitor’s draft from the demo, even on leaving', () => {
    saveDraft({ ...PUNE, length: 21 });
    function demoWrapper({ children }: { children: ReactNode }) {
      return (
        <MemoryRouter>
          <I18nProvider>
            <AuthProvider>
              <FarmWorkspaceProvider base="/demo">{children}</FarmWorkspaceProvider>
            </AuthProvider>
          </I18nProvider>
        </MemoryRouter>
      );
    }
    const { result, unmount } = renderHook(() => useFarm(), { wrapper: demoWrapper });
    act(() => result.current.patchConfig({ length: 33 }));
    unmount();
    expect(loadDraft()?.length).toBe(21);
  });
});
