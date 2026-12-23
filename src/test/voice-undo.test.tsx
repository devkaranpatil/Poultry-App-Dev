import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoiceGuide, type GuideFarm } from '@/components/assistant/useVoiceGuide';
import { AuthProvider } from '@/context/AuthContext';
import { I18nProvider } from '@/context/I18nContext';
import type { AiAssistant } from '@/hooks/useAiAssistant';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import * as calculationService from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, bargainFarm: vi.fn() };
});

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const state: FarmState = { config, assumptions: defaultPoultryAssumptions('broiler'), loanTerms: poultryLoanTerms('broiler') };
const farm: GuideFarm = { key: 'farm1', ...state };
const figures = { birds: 1000, capitalCostInr: 600000, financedCostInr: 700000, subsidyInr: 0, netInvestmentInr: 700000, annualProfitInr: -200000, paybackYears: null, breakEvenPrice: 118, product: 'meat' as const };
const ai = { messages: [], chatStreaming: false, chatError: null, sendChat: vi.fn(), stopChat: vi.fn(), rateAnswer: vi.fn() } as unknown as AiAssistant;
const wrapper = ({ children }: { children: ReactNode }) => (
  <I18nProvider>
    <AuthProvider>{children}</AuthProvider>
  </I18nProvider>
);

/** `back` is the farm that undo would return to. */
const guideWith = (back: FarmState | null) => {
  const onTake = vi.fn();
  const undo = vi.fn(() => back !== null);
  const { result, rerender } = renderHook((props: { farm: GuideFarm; back: FarmState | null }) => useVoiceGuide({ farm: props.farm, onTake, history: { canUndo: props.back !== null, back: props.back, undo }, ai, canAskAdvisor: false }), {
    wrapper,
    initialProps: { farm, back },
  });
  return { result, rerender, onTake, undo };
};

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  window.localStorage.setItem('farm.assistant.voice', 'off');
  vi.mocked(calculationService.bargainFarm).mockResolvedValue({
    kind: 'answer',
    note: null,
    now: figures,
    proposals: [{ kind: 'smaller', changes: [], config: { ...config, length: 10 }, assumptions: defaultPoultryAssumptions('broiler'), figures: { ...figures, birds: 753 }, land: null }],
  });
});

describe('the guide on the farm screen', () => {
  it('takes back the last change by any hand when told to undo', async () => {
    const { result, undo, onTake } = guideWith(state);
    await act(() => result.current.send('undo'));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(onTake).not.toHaveBeenCalled();
    expect(result.current.said).toBe('Your farm is back as it was.');
    expect(calculationService.bargainFarm).not.toHaveBeenCalled();
  });

  it('offers its Undo button only after its own change, and uses the farm\'s undo for it', async () => {
    const { result, undo, onTake } = guideWith(state);
    expect(result.current.undo).toBeNull();
    await act(() => result.current.send('fewer birds'));
    act(() => result.current.take());
    expect(onTake).toHaveBeenCalledTimes(1);
    act(() => result.current.undo!());
    expect(undo).toHaveBeenCalledTimes(1);
    expect(onTake).toHaveBeenCalledTimes(1);
    expect(result.current.undo).toBeNull();
  });

  it('hides that button once its change is no longer the last one', async () => {
    const { result, rerender } = guideWith(state);
    await act(() => result.current.send('fewer birds'));
    act(() => result.current.take());
    expect(result.current.undo).not.toBeNull();
    // Taken back in the 3D view: what is left to undo is the farmer's own, older loan change.
    rerender({ farm, back: { ...state, loanTerms: { ...state.loanTerms, interestPct: 9 } } });
    expect(result.current.undo).toBeNull();
    await act(() => result.current.send('undo'));
    expect(result.current.said).toBe('Your farm is back as it was.');
  });

  it('drops an offer worked out from prices that have changed since', async () => {
    const { result, rerender } = guideWith(null);
    await act(() => result.current.send('fewer birds'));
    expect(result.current.shown).not.toBeNull();
    rerender({ back: null, farm: { ...farm, assumptions: { ...defaultPoultryAssumptions('broiler'), feedInrPerKg: 41 } } });
    expect(result.current.shown).toBeNull();
  });
});
