import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AdvisorChat } from '@/components/advisor/AdvisorChat';
import { I18nProvider } from '@/context/I18nContext';
import type { AiAssistant } from '@/hooks/useAiAssistant';
import type { ChatMessage } from '@/services/ai.service';

function fakeAi(messages: ChatMessage[], overrides: Partial<AiAssistant> = {}): AiAssistant {
  return {
    status: { enabled: true, model: 'stub' },
    advisor: null,
    advisorStale: false,
    advisorLoading: false,
    advisorError: null,
    generateAdvisor: vi.fn(),
    messages,
    chatStreaming: false,
    chatError: null,
    sendChat: vi.fn(),
    rateAnswer: vi.fn(),
    stopChat: vi.fn(),
    resetChat: vi.fn(),
    ...overrides,
  } as AiAssistant;
}

function renderChat(ai: AiAssistant) {
  window.localStorage.setItem('farm.locale', 'en');
  render(
    <MemoryRouter>
      <I18nProvider>
        <AdvisorChat ai={ai} ready suggestions={[]} draft="" onDraftChange={() => undefined} />
      </I18nProvider>
    </MemoryRouter>
  );
}

const question: ChatMessage = { role: 'user', content: 'How much space per bird?' };

describe('advisor answer footer', () => {
  it('says which model answered and lets the user rate a saved answer', () => {
    const ai = fakeAi([question, { role: 'assistant', content: '1 sq ft.', provider: 'primary', cached: false, cacheId: 'c-1' }]);
    renderChat(ai);
    expect(screen.getByText('Answered by Qwen (hosted)')).toBeInTheDocument();
    expect(screen.queryByText(/Slow mode/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Not helpful' }));
    expect(ai.rateAnswer).toHaveBeenCalledWith(1, 'down');
  });

  it('warns that the server model is slow when it answered', () => {
    renderChat(fakeAi([question, { role: 'assistant', content: '1 sq ft.', provider: 'local', cacheId: 'c-2' }]));
    expect(screen.getByText(/Slow mode/)).toBeInTheDocument();
    expect(screen.getByText('Answered by Kukkut’s own model')).toBeInTheDocument();
  });

  it('labels a cached answer as saved and locks the buttons after a vote', () => {
    renderChat(fakeAi([question, { role: 'assistant', content: '1 sq ft.', provider: 'primary', cached: true, cacheId: 'c-3', vote: 'up' }]));
    expect(screen.getByText('Answered by a saved answer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Helpful' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Helpful' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Thanks\./)).toBeInTheDocument();
  });

  it('shows nothing extra for an answer from an older server without details', () => {
    renderChat(fakeAi([question, { role: 'assistant', content: '1 sq ft.' }]));
    expect(screen.queryByText(/Answered by/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Helpful' })).not.toBeInTheDocument();
  });
});
