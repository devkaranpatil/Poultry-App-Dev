import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider, useFarm } from '@/context/FarmWorkspaceContext';
import { saveDraft } from '@/lib/configPersistence';
import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import * as calculationService from '@/services/calculation.service';
import { sampleResult } from './helpers/poultryResult';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});
const calc = vi.mocked(calculationService.calculateFarm);

const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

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
});
