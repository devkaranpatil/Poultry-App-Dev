import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { defaultPoultryAssumptions, type MeatAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG } from '@/types/farm';
import type { AdvisorReport } from '@/services/ai.service';
import type { Locale } from '@/i18n/messages';
import type { SectionId } from '@/types/plan';
import { useAiAssistant } from '@/hooks/useAiAssistant';
import { requestAdvisorReport, streamChat } from '@/services/ai.service';

vi.mock('@/services/ai.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/ai.service')>()),
  getAiStatus: vi.fn(async () => ({ enabled: true, model: 'stub' })),
  requestAdvisorReport: vi.fn(async () => ({ summary: 'stub' }) as unknown as AdvisorReport),
  streamChat: vi.fn(async () => undefined),
}));

describe('useAiAssistant', () => {
  it('marks the summary stale when the assumptions or language change, not only the design', async () => {
    const assumptions = defaultPoultryAssumptions(DEFAULT_CONFIG.birdType) as MeatAssumptions;
    const base = { token: 't', config: DEFAULT_CONFIG, assumptions, locale: 'en' as Locale };
    const { result, rerender } = renderHook((props: typeof base) => useAiAssistant(props), { initialProps: base });

    await act(() => result.current.generateAdvisor());
    await waitFor(() => expect(result.current.advisor).not.toBeNull());
    expect(result.current.advisorStale).toBe(false);

    rerender({ ...base, assumptions: { ...assumptions, saleInrPerKg: assumptions.saleInrPerKg + 5 } });
    expect(result.current.advisorStale).toBe(true);

    rerender(base);
    expect(result.current.advisorStale).toBe(false);

    rerender({ ...base, locale: 'hi' });
    expect(result.current.advisorStale).toBe(true);
  });

  it('sends the section with chat questions only, and a section change does not stale the summary', async () => {
    const assumptions = defaultPoultryAssumptions(DEFAULT_CONFIG.birdType) as MeatAssumptions;
    const base = { token: 't', config: DEFAULT_CONFIG, assumptions, locale: 'en' as Locale, section: 'water' as SectionId };
    const { result, rerender } = renderHook((props: typeof base) => useAiAssistant(props), { initialProps: base });

    await act(() => result.current.generateAdvisor());
    await waitFor(() => expect(result.current.advisor).not.toBeNull());
    expect(vi.mocked(requestAdvisorReport).mock.calls.at(-1)![1]).not.toHaveProperty('section');

    await act(() => result.current.sendChat('How much water?'));
    expect(vi.mocked(streamChat).mock.calls.at(-1)![1]).toMatchObject({ section: 'water' });

    rerender({ ...base, section: 'feed' });
    expect(result.current.advisorStale).toBe(false);
  });
});
