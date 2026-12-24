import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FarmBoard } from '@/components/start/FarmBoard';
import { I18nProvider } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';
import { EMPTY_ANSWERS } from '@/lib/startAnswers';

const show = (ui: React.ReactElement) => render(<MemoryRouter><I18nProvider>{ui}</I18nProvider></MemoryRouter>);
beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

describe('what the site says about the AI and farm data', () => {
  it.each([['en', messages.en], ['hi', hi], ['mr', mr]])('names who receives the question, as the privacy policy does (%s)', (_locale, words) => {
    for (const key of ['landing.faq4A', 'privacy.shareBody']) {
      expect(words[key]).toContain('Groq');
      expect(words[key]).toContain('NVIDIA');
    }
  });
  it('no longer claims that nothing leaves our server', () => {
    expect(Object.values(messages.en).filter((text) => /not sent to any outside|runs on our own server/i.test(text))).toEqual([]);
  });
});

describe('the farm board', () => {
  it('fills in with each answer, leaves out a wrong number, and goes back to a question', () => {
    const onGo = vi.fn();
    const answers = { ...EMPTY_ANSWERS, goal: 'eggs' as const, layerHousing: 'floor' as const, birds: '-5', budget: '500000', state: 'Maharashtra', district: 'Pune' };
    show(<FarmBoard answers={answers} step="goals" onGo={onGo} />);
    expect(screen.getByText('Eggs, On the floor')).toBeInTheDocument();
    expect(screen.getByText('₹5 lakh')).toBeInTheDocument();
    expect(screen.queryByText(/-5|5 birds/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Place: Pune, Maharashtra. Change' }));
    expect(onGo).toHaveBeenCalledWith('place');
    // The question being asked is not a way back to itself.
    expect(screen.queryByRole('button', { name: /Money to invest/ })).toBeNull();
  });
});
