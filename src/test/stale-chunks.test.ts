import { describe, expect, it, vi } from 'vitest';
import { shouldReloadForStaleChunk } from '@/lib/staleChunks';

describe('reloading after a deploy removed the old lazy pages', () => {
  it('reloads the first time', () => {
    expect(shouldReloadForStaleChunk(1_000_000, null, true)).toBe(true);
  });

  it('does not reload again within a minute, so it never loops', () => {
    expect(shouldReloadForStaleChunk(1_030_000, 1_000_000, true)).toBe(false);
    expect(shouldReloadForStaleChunk(1_061_000, 1_000_000, true)).toBe(true);
  });

  it('does not reload while offline', () => {
    expect(shouldReloadForStaleChunk(1_000_000, null, false)).toBe(false);
  });
});

describe('while the page reloads onto a new deploy', () => {
  it('marks the reload, so the error boundary and Sentry stay quiet', async () => {
    vi.resetModules();
    const reload = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
    window.sessionStorage.clear();
    const { handleStaleChunks, isReloadingForStaleChunk } = await import('@/lib/staleChunks');
    handleStaleChunks();
    expect(isReloadingForStaleChunk()).toBe(false);

    const event = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(event);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(isReloadingForStaleChunk()).toBe(true);

    const { ErrorBoundary } = await import('@/components/ErrorBoundary');
    const React = await import('react');
    const { render } = await import('@testing-library/react');
    const Broken = () => {
      throw new TypeError("Cannot read properties of undefined (reading 'default')");
    };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(
      React.createElement(ErrorBoundary, { fallback: () => 'Something went wrong', children: React.createElement(Broken) }),
    );
    spy.mockRestore();
    expect(container.textContent).toBe('');
  });
});
