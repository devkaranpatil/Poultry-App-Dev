import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AskAiSection } from '@/components/farm/sections/AskAiSection';
import { farmSummary } from './helpers/farmSummary';

const state = vi.hoisted(() => ({ signedIn: true, calls: [] as Array<Record<string, unknown>> }));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: state.signedIn, token: state.signedIn ? 'tok' : null }),
}));
vi.mock('@/components/auth/AuthModal', () => ({ AuthModal: ({ open }: { open: boolean }) => (open ? <div role="dialog">sign in</div> : null) }));
vi.mock('@/hooks/useAiAssistant', () => ({
  useAiAssistant: (input: Record<string, unknown>) => {
    state.calls.push(input);
    return {
      status: { enabled: true, model: 'stub' },
      advisor: null, advisorStale: false, advisorLoading: false, advisorError: null, generateAdvisor: () => {},
      crops: null, cropsStale: false, cropsLoading: false, cropsError: null, generateCrops: () => {},
      messages: [], chatStreaming: false, chatError: null, sendChat: () => {}, stopChat: () => {}, resetChat: () => {},
    };
  },
}));

function renderAsk(assumptions?: Record<string, number>) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter>
      <I18nProvider>
        <AskAiSection plan={farmSummary()} sectionId="water" assumptions={assumptions} />
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  state.signedIn = true;
  state.calls.length = 0;
});

describe('Ask AI about this', () => {
  it('says answers take about a minute', () => {
    renderAsk();
    expect(screen.getByRole('button', { name: 'Ask AI about this' })).toBeInTheDocument();
    expect(screen.getByText('Answers take about a minute.')).toBeInTheDocument();
  });

  it('asks a signed-out farmer to sign in and opens no chat', () => {
    state.signedIn = false;
    renderAsk();
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI about this' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('sign in');
    expect(screen.queryByRole('region', { name: 'Ask about Water' })).toBeNull();
  });

  it('opens the chat for the section with three suggested questions, and passes the section and all sheds to the AI', () => {
    renderAsk();
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI about this' }));
    expect(screen.getByRole('region', { name: 'Ask about Water' })).toBeInTheDocument();
    expect(screen.getByText('How much water do my birds need in May?')).toBeInTheDocument();
    const call = state.calls.at(-1) as { section?: string; config?: { shedCount?: number } };
    expect(call.section).toBe('water');
    expect(call.config?.shedCount).toBe(2);
  });

  it("gives the AI the farm's own prices when it has them", () => {
    renderAsk({ feedInrPerKg: 41 });
    const call = state.calls.at(-1) as { assumptions?: Record<string, number> };
    expect(call.assumptions).toEqual({ feedInrPerKg: 41 });
  });

  it('sends no price overrides when none are given', () => {
    renderAsk();
    expect((state.calls.at(-1) as { assumptions?: unknown }).assumptions).toEqual({});
  });
});
