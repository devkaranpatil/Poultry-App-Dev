import { act, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { I18nProvider } from '@/context/I18nContext';
import { NO_UNDO } from '@/hooks/useFarmHistory';
import { DEFAULT_CONFIG } from '@/types/farm';

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
});

/** A G transform of the whole shed, as far as the pointer and typing go. */
async function grab(cancelled: boolean) {
  const history = { ...NO_UNDO, beginGroup: vi.fn(), endGroup: vi.fn(), cancelGroup: vi.fn(() => cancelled) };
  const onConfigChange = vi.fn();
  const view = renderHook(({ config }) => useSceneController({ config, isReady: true, onConfigChange, history, selectedPart: 'size', onSelectedPartChange: vi.fn() }), {
    wrapper: I18nProvider,
    initialProps: { config: DEFAULT_CONFIG },
  });
  await waitFor(() => expect(view.result.current.editing).toBe(true), { timeout: 3000 });
  view.result.current.projectorRef.current = { centre: () => ({ x: 0, y: 0 }), metresPerPixel: () => 0.05 };
  for (const key of ['g', 'y', '6']) act(() => void fireEvent.keyDown(window, { key }));
  expect(onConfigChange).toHaveBeenLastCalledWith({ length: 20 });
  view.rerender({ config: { ...DEFAULT_CONFIG, length: 20 } });
  onConfigChange.mockClear();
  return { ...view, history, onConfigChange };
}

describe('a G or S transform and the farm\'s undo', () => {
  it('is put back by the farm\'s history on Escape, not by another change', async () => {
    const { history, onConfigChange } = await grab(true);
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(history.cancelGroup).toHaveBeenCalledTimes(1);
    expect(onConfigChange).not.toHaveBeenCalled();
    expect(history.endGroup).toHaveBeenCalledTimes(1);
  });

  it('puts the size back itself where there is no history', async () => {
    const { onConfigChange } = await grab(false);
    act(() => void fireEvent.keyDown(window, { key: 'Escape' }));
    expect(onConfigChange).toHaveBeenCalledWith({ length: 14 });
  });

  it('closes its step when the view goes away in the middle', async () => {
    const { history, unmount } = await grab(true);
    expect(history.endGroup).not.toHaveBeenCalled();
    unmount();
    expect(history.endGroup).toHaveBeenCalledTimes(1);
  });
});
