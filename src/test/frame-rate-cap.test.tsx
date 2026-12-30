// On software WebGL the scene asks for its own frames. A slow frame must be followed by a rest, or the page never gets a turn.
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invalidate = vi.fn();
vi.mock('@react-three/fiber', () => ({
  useThree: (pick: (state: { invalidate: () => void }) => unknown) => pick({ invalidate }),
}));

import { FrameRateCap } from '@/components/farm/scene/canvasHelpers';

/** How long the browser takes to give the next turn, as if a frame of that cost were being drawn. */
let turn = 0;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'Date'] });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => window.setTimeout(() => callback(performance.now()), turn));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id));
  invalidate.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('FrameRateCap', () => {
  it('keeps to its rate when frames are quick', () => {
    turn = 5;
    render(<FrameRateCap fps={10} />);
    vi.advanceTimersByTime(2050);
    expect(invalidate).toHaveBeenCalledTimes(20);
  });

  it('rests as long as a slow frame took', () => {
    turn = 500; // A second for the two turns: with the rest, a frame every two seconds.
    render(<FrameRateCap fps={10} />);
    vi.advanceTimersByTime(10_050);
    expect(invalidate).toHaveBeenCalledTimes(5);
  });

  it('asks for nothing once it is gone', () => {
    turn = 5;
    const { unmount } = render(<FrameRateCap fps={10} />);
    vi.advanceTimersByTime(105);
    unmount();
    invalidate.mockClear();
    vi.advanceTimersByTime(2000);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
