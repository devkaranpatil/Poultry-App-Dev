import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CountText, InkText, Rise, RiseText } from '@/app/motion/Reveal';

/** A browser that welcomes motion, or not, and says when something comes into view. */
function browser(reduced: boolean) {
  let reach: () => void = () => undefined;
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduce'), addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
        reach = () => callback([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {}
    }
  );
  return () => act(() => reach());
}

afterEach(() => vi.unstubAllGlobals());

describe('text motion on the public pages', () => {
  it('keeps a heading readable as one plain sentence, in Hindi too', () => {
    browser(false);
    render(<RiseText text="शेड बनाने से पहले जानिए" />);
    expect(screen.getByRole('heading', { name: 'शेड बनाने से पहले जानिए' })).toBeInTheDocument();
  });

  it('holds the words back until they are reached, then shows them', () => {
    const reach = browser(false);
    render(<RiseText text="Seven parts" />);
    const heading = screen.getByRole('heading');
    expect(heading).toHaveAttribute('data-shown', 'false');
    reach();
    expect(heading).toHaveAttribute('data-shown', 'true');
  });

  it('shows everything at once to someone who asked for less motion', () => {
    browser(true);
    render(
      <>
        <RiseText text="Seven parts" />
        <Rise>
          <p>A picture</p>
        </Rise>
        <InkText text="Pick your district" />
        <CountText text="28 states" />
      </>
    );
    expect(screen.getByRole('heading')).toHaveAttribute('data-shown', 'true');
    expect(screen.getByText('A picture').parentElement).toHaveAttribute('data-shown', 'true');
    expect(screen.getByText('Pick')).toHaveStyle({ opacity: '1' });
    expect(screen.getAllByText('28 states')).toHaveLength(2);
  });

  it('gives a screen reader the real number while the shown one counts up', () => {
    browser(false);
    render(<CountText text="28 states, 717 districts" />);
    expect(screen.getByText('28 states, 717 districts')).toHaveClass('sr-only');
    expect(screen.getByText('0 states, 0 districts')).toHaveAttribute('aria-hidden', 'true');
  });
});
