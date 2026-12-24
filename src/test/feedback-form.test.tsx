import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';

const auth = vi.hoisted(() => ({ value: { token: null as string | null, user: null as { email: string } | null } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth.value }));

const sendFeedback = vi.fn();
vi.mock('@/services/feedback.service', () => ({ sendFeedback: (...a: unknown[]) => sendFeedback(...a) }));

import { SupportScreen } from '@/app/screens/info/SupportScreen';

function renderForm() {
  window.localStorage.setItem('farm.locale', 'en');
  render(
    <MemoryRouter initialEntries={['/support']}>
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider>
          <SupportScreen />
        </I18nProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.value = { token: null, user: null };
});

describe('the feedback form on the support page', () => {
  it('sends a visitor’s message with the reply address and the page, then thanks them', async () => {
    sendFeedback.mockResolvedValue(undefined);
    renderForm();
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'An idea' }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: '  Please add quail.  ' } });
    fireEvent.change(screen.getByLabelText('Email for a reply (optional)'), { target: { value: 'v@example.test' } });
    fireEvent.click(send);
    expect(await screen.findByText('Thank you. Your message has reached us.')).toBeInTheDocument();
    expect(sendFeedback).toHaveBeenCalledWith(
      { kind: 'idea', message: 'Please add quail.', page: '/support', contact: 'v@example.test' },
      null
    );
  });

  it('sends a signed-in person’s message with their token and no reply field', async () => {
    auth.value = { token: 'tok', user: { email: 'grower@example.test' } };
    sendFeedback.mockResolvedValue(undefined);
    renderForm();
    expect(screen.queryByLabelText('Email for a reply (optional)')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'EMI looks wrong.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Thank you. Your message has reached us.');
    expect(sendFeedback).toHaveBeenCalledWith({ kind: 'problem', message: 'EMI looks wrong.', page: '/support' }, 'tok');
  });

  it('keeps the message and shows the server’s reason when sending fails', async () => {
    sendFeedback.mockRejectedValue(new Error('Please wait a few minutes before sending more.'));
    renderForm();
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please wait a few minutes before sending more.');
    expect(screen.getByLabelText('Your message')).toHaveValue('Hello');
  });
});
