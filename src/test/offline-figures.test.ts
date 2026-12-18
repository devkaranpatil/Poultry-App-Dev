import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CALC_ERROR, useFarmCalculations } from '@/hooks/useFarmCalculations';
import { loadResult, saveResult } from '@/lib/savedResults';
import * as calculation from '@/services/calculation.service';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});

const result = sampleResult(SAMPLE_CONFIG, { saleInrPerKg: 110 });

describe('figures with no signal', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.mocked(calculation.calculateFarm).mockReset();
  });

  it('keeps the server’s figures and shows them, marked as saved, when the network is unreachable', async () => {
    vi.mocked(calculation.calculateFarm).mockResolvedValueOnce(result);
    const online = renderHook(() => useFarmCalculations());
    await act(async () => {
      await online.result.current.calculate(SAMPLE_CONFIG, { saleInrPerKg: 110 });
    });
    expect(online.result.current.savedAt).toBeNull();

    // A fresh page (no in-memory cache) with no connection.
    vi.mocked(calculation.calculateFarm).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const offline = renderHook(() => useFarmCalculations());
    await act(async () => {
      await offline.result.current.calculate(SAMPLE_CONFIG, { saleInrPerKg: 110 });
    });
    expect(offline.result.current.result?.returns.annualProfit).toBe(result.returns.annualProfit);
    expect(offline.result.current.savedAt).toEqual(expect.any(Number));
    expect(offline.result.current.error).toBeNull();
  });

  it('never shows saved figures for another design, or when the server itself refuses', async () => {
    saveResult('{"other":true}', result);
    vi.mocked(calculation.calculateFarm).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const hook = renderHook(() => useFarmCalculations());
    await act(async () => {
      await hook.result.current.calculate(SAMPLE_CONFIG, {});
    });
    expect(hook.result.current.result).toBeNull();
    // The farmer sees a translated "can't reach the server", never the browser's own text (audit F07).
    expect(hook.result.current.error).toBe(CALC_ERROR.offline);

    const key = JSON.stringify({ config: SAMPLE_CONFIG, assumptions: {} });
    saveResult(key, result);
    vi.mocked(calculation.calculateFarm).mockRejectedValueOnce(new calculation.RequestError('Validation failed', 400));
    await act(async () => {
      await hook.result.current.calculate(SAMPLE_CONFIG, {});
    });
    expect(hook.result.current.result).toBeNull();
    expect(hook.result.current.savedAt).toBeNull();
  });

  it('keeps only the latest few designs', () => {
    for (let i = 0; i < 8; i += 1) saveResult(`k${i}`, result, i);
    expect(loadResult('k7')?.savedAt).toBe(7);
    expect(loadResult('k3')).not.toBeNull();
    expect(loadResult('k2')).toBeNull();
  });
});
