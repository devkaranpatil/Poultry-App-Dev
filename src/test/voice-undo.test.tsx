import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoiceGuide, type GuideFarm } from '@/components/assistant/useVoiceGuide';
import { AuthProvider } from '@/context/AuthContext';
import { I18nProvider } from '@/context/I18nContext';
import type { AiAssistant } from '@/hooks/useAiAssistant';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import * as calculationService from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, bargainFarm: vi.fn() };
});

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const farm: GuideFarm = { key: 'farm1', config, assumptions: defaultPoultryAssumptions('broiler') };
const figures = { birds: 1000, capitalCostInr: 600000, financedCostInr: 700000, subsidyInr: 0, netInvestmentInr: 700000, annualProfitInr: -200000, paybackYears: null, breakEvenPrice: 118, product: 'meat' as const };
const ai = { messages: [], chatStreaming: false, chatError: null, sendChat: vi.fn(), stopChat: vi.fn(), rateAnswer: vi.fn() } as unknown as AiAssistant;
const wrapper = ({ children }: { children: ReactNode }) => (
  <I18nProvider>
    <AuthProvider>{children}</AuthProvider>
  </I18nProvider>
);

const guideWith = (canUndo: boolean, now: GuideFarm = farm) => {
  const onTake = vi.fn();
  const undo = vi.fn(() => canUndo);
  const { result, rerender } = renderHook((props: { farm: GuideFarm }) => useVoiceGuide({ farm: props.farm, onTake, history: { canUndo, undo }, ai, canAskAdvisor: false }), {
    wrapper,
    initialProps: { farm: now },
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
    const { result, undo, onTake } = guideWith(true);
    await act(() => result.current.send('undo'));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(onTake).not.toHaveBeenCalled();
    expect(result.current.said).toBe('Your farm is back as it was.');
    expect(calculationService.bargainFarm).not.toHaveBeenCalled();
  });

  it('offers its Undo button only after its own change, and uses the farm\'s undo for it', async () => {
    const { result, undo, onTake } = guideWith(true);
    expect(result.current.undo).toBeNull();
    await act(() => result.current.send('fewer birds'));
    act(() => result.current.take());
    expect(onTake).toHaveBeenCalledTimes(1);
    act(() => result.current.undo!());
    expect(undo).toHaveBeenCalledTimes(1);
    expect(onTake).toHaveBeenCalledTimes(1);
    expect(result.current.undo).toBeNull();
  });

  it('drops an offer worked out from prices that have changed since', async () => {
    const { result, rerender } = guideWith(false);
    await act(() => result.current.send('fewer birds'));
    expect(result.current.shown).not.toBeNull();
    rerender({ farm: { ...farm, assumptions: { ...defaultPoultryAssumptions('broiler'), feedInrPerKg: 41 } } });
    expect(result.current.shown).toBeNull();
  });
});
