import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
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

  it('hides the mic where the browser has no speech recognition', () => {
    renderChat(fakeAi([]));
    expect(screen.queryByRole('button', { name: 'Ask by voice' })).not.toBeInTheDocument();
  });

  it('puts the spoken question in the box for checking instead of sending it', () => {
    class FakeRecognition {
      static last: FakeRecognition;
      lang = '';
      interimResults = false;
      continuous = true;
      onresult: ((e: unknown) => void) | null = null;
      onerror = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        FakeRecognition.last = this;
      }
    }
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition;
    try {
      const onDraftChange = vi.fn();
      const ai = fakeAi([]);
      window.localStorage.setItem('farm.locale', 'en');
      render(
        <MemoryRouter>
          <I18nProvider>
            <AdvisorChat ai={ai} ready suggestions={[]} draft="" onDraftChange={onDraftChange} />
          </I18nProvider>
        </MemoryRouter>
      );
      fireEvent.click(screen.getByRole('button', { name: 'Ask by voice' }));
      expect(FakeRecognition.last.lang).toBe('en-IN');
      FakeRecognition.last.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'feed cost per bird' }], { isFinal: true })] });
      expect(onDraftChange).toHaveBeenCalledWith('feed cost per bird');
      expect(ai.sendChat).not.toHaveBeenCalled();
    } finally {
      delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
    }
  });

  it('shows nothing extra for an answer from an older server without details', () => {
    renderChat(fakeAi([question, { role: 'assistant', content: '1 sq ft.' }]));
    expect(screen.queryByText(/Answered by/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Helpful' })).not.toBeInTheDocument();
  });
});

describe('the sign-in notice', () => {
  it('sends the visitor back to the page they were on', () => {
    window.localStorage.setItem('farm.locale', 'en');
    function Login() {
      const s = useLocation().state as { from?: string } | null;
      return <p>from {s?.from}</p>;
    }
    render(
      <MemoryRouter initialEntries={['/start/farm/ask']}>
        <I18nProvider>
          <Routes>
            <Route path="/start/farm/ask" element={<AdvisorChat ai={undefined} ready suggestions={[]} draft="" onDraftChange={() => undefined} />} />
            <Route path="/login" element={<Login />} />
          </Routes>
        </I18nProvider>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('link', { name: 'Log in' }));
    expect(screen.getByText('from /start/farm/ask')).toBeInTheDocument();
  });
});
