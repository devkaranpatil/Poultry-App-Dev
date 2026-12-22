import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AdvisorAnswer } from '@/components/advisor/AdvisorAnswer';
import { I18nProvider } from '@/context/I18nContext';
import type { ChatMessage } from '@/services/ai.service';

function renderAnswer(message: Partial<ChatMessage>) {
  window.localStorage.setItem('farm.locale', 'en');
  const onVote = vi.fn();
  render(
    <I18nProvider>
      <AdvisorAnswer message={{ role: 'assistant', content: '1 sq ft.', ...message }} pending={false} onVote={onVote} />
    </I18nProvider>
  );
  return onVote;
}

describe('advisor answer', () => {
  it('says which model answered and lets the user rate a saved answer', () => {
    const onVote = renderAnswer({ provider: 'primary', cached: false, cacheId: 'c-1' });
    expect(screen.getByText('Answered by Qwen (hosted)')).toBeInTheDocument();
    expect(screen.queryByText(/Slow mode/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Not helpful' }));
    expect(onVote).toHaveBeenCalledWith('down');
  });

  it('warns that the server model is slow when it answered', () => {
    renderAnswer({ provider: 'local', cacheId: 'c-2' });
    expect(screen.getByText(/Slow mode/)).toBeInTheDocument();
    expect(screen.getByText('Answered by Kukkut’s own model')).toBeInTheDocument();
  });

  it('labels a cached answer as saved and locks the buttons after a vote', () => {
    renderAnswer({ provider: 'primary', cached: true, cacheId: 'c-3', vote: 'up' });
    expect(screen.getByText('Answered by a saved answer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Helpful' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Helpful' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Thanks\./)).toBeInTheDocument();
  });

  it('links the sources and warns about figures they do not support', () => {
    renderAnswer({ sources: [{ n: 1, title: 'NABARD unit costs', publisher: 'NABARD', url: 'https://www.nabard.org/', cited: true }] as ChatMessage['sources'], unverified: ['₹99'] });
    expect(screen.getByRole('link', { name: 'NABARD unit costs', hidden: true })).toHaveAttribute('href', 'https://www.nabard.org/');
    expect(screen.getByRole('note')).toHaveTextContent('₹99');
  });

  it('shows nothing extra for an answer from an older server without details', () => {
    renderAnswer({});
    expect(screen.queryByText(/Answered by/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Helpful' })).not.toBeInTheDocument();
  });
});
