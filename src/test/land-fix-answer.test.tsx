/** H2: a long answer beside an offered farm scrolls with the card under it, and says there is more. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { VoiceGuide } from '@/components/assistant/useVoiceGuide';
import { VoiceBar } from '@/components/guide/VoiceBar';
import { I18nProvider, translate } from '@/context/I18nContext';

const LONG = 'You have too little land for these sheds. '.repeat(20).trim();
const figures = { birds: 500, financedCostInr: 1, annualProfitInr: 1, paybackYears: null };
const guide = {
  said: LONG,
  aloud: LONG,
  heard: 'not enough land',
  busy: false,
  answering: false,
  answer: null,
  question: null,
  undo: null,
  offer: { now: figures, farms: [{}], at: 0 },
  shown: { kind: 'land-fits', figures, changes: [], land: { fits: true } },
  voice: { supported: false, speaking: null, speak: () => false, stop: () => {} },
  send: vi.fn(),
  tell: vi.fn(),
  take: vi.fn(),
  keep: vi.fn(),
  next: vi.fn(),
  onListening: () => {},
  closeAnswer: () => {},
} as unknown as VoiceGuide;

const size = (scroll: number, client: number) => {
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => scroll });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => client });
};
afterEach(() => {
  delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
  delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
});
const show = () => render(<VoiceBar guide={guide} story={null} storyKey="x" examples={[]} />, { wrapper: I18nProvider });

describe('a long answer beside an offered farm', () => {
  it('is not held to two lines: the answer and the card scroll together', () => {
    show();
    const line = screen.getByTestId('guide-line');
    expect(line.className).not.toMatch(/max-h|overflow/);
    expect(line.parentElement).toContainElement(screen.getByTestId('proposal'));
  });

  it('says there is more below, and a press goes down to it', () => {
    size(600, 200);
    show();
    const scroller = screen.getByTestId('guide-scroll');
    const scrollBy = vi.fn();
    scroller.scrollBy = scrollBy;
    fireEvent.click(screen.getByRole('button', { name: translate('en', 'guide.more') }));
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 160 }));
  });

  it('says nothing of more at the end, or when all is in sight', () => {
    size(600, 200);
    show();
    const scroller = screen.getByTestId('guide-scroll');
    scroller.scrollTop = 400;
    act(() => void fireEvent.scroll(scroller));
    expect(screen.queryByRole('button', { name: translate('en', 'guide.more') })).toBeNull();
  });

  it('hands the keyboard to the answer when the button goes', () => {
    size(600, 200);
    show();
    const scroller = screen.getByTestId('guide-scroll');
    screen.getByRole('button', { name: translate('en', 'guide.more') }).focus();
    scroller.scrollTop = 400;
    act(() => void fireEvent.scroll(scroller));
    expect(document.activeElement).toBe(scroller);
  });
});
