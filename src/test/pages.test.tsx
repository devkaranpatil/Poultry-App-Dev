import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import LoginPage from '@/pages/auth/LoginPage';
import HomeScreen from '@/app/screens/home/HomeScreen';
import { buildShareUrl, saveDraft } from '@/lib/configPersistence';
import { authMock, makeSession, supabaseModule } from './helpers/mockSupabase';
import * as calculationService from '@/services/calculation.service';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});
vi.mock('@/services/ai.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/ai.service')>();
  return { ...actual, getAiStatus: vi.fn().mockResolvedValue({ enabled: false, model: null }) };
});
// WebGL is unavailable in jsdom; the 3D viewer is covered by the Playwright suite.
vi.mock('@/components/farm/MiddlePanel', () => ({ MiddlePanel: () => <div data-testid="viewer" /> }));

const supa = vi.mocked(supabaseModule.supabase.auth);
const calc = vi.mocked(calculationService);
function wrap(ui: React.ReactElement, path = '/') {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={new QueryClient()}><I18nProvider>
        <AuthProvider>{ui}</AuthProvider>
      </I18nProvider></QueryClientProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  authMock.reset();
  window.localStorage.clear();
});

describe('AuthContext', () => {
  function Probe() {
    const { user: current, isAuthenticated, isLoading, login, logout } = useAuth();
    if (isLoading) return <p>loading</p>;
    return (
      <div>
        <p>{isAuthenticated ? `in:${current?.name}` : 'out'}</p>
        <button type="button" onClick={() => void login('asha@example.test', 'pw')}>login</button>
        <button type="button" onClick={logout}>logout</button>
      </div>
    );
  }

  it('logs in and logs out', async () => {
    supa.signInWithPassword.mockResolvedValue({ data: { session: makeSession() }, error: null } as never);
    wrap(<Probe />);
    const loginButton = await screen.findByRole('button', { name: 'login' });
    await act(async () => fireEvent.click(loginButton));
    expect(await screen.findByText('in:Asha Patil')).toBeInTheDocument();
    expect(supa.signInWithPassword).toHaveBeenCalledWith({ email: 'asha@example.test', password: 'pw' });

    fireEvent.click(screen.getByRole('button', { name: 'logout' }));
    expect(screen.getByText('out')).toBeInTheDocument();
    // The auth client loads on first use, so sign-out reaches it one tick later.
    await waitFor(() => expect(supa.signOut).toHaveBeenCalledWith({ scope: 'local' }));
  });

  it('restores a stored session and stays signed out without one', async () => {
    authMock.setSession(makeSession());
    const { unmount } = wrap(<Probe />);
    expect(await screen.findByText('in:Asha Patil')).toBeInTheDocument();
    unmount();

    authMock.setSession(null);
    wrap(<Probe />);
    expect(await screen.findByText('out')).toBeInTheDocument();
  });

  it('follows sign-in and sign-out that happen elsewhere (another tab, token refresh)', async () => {
    wrap(<Probe />);
    expect(await screen.findByText('out')).toBeInTheDocument();
    await act(async () => authMock.setSession(makeSession({ name: 'Ravi' })));
    expect(await screen.findByText('in:Ravi')).toBeInTheDocument();
    await act(async () => authMock.setSession(null));
    expect(await screen.findByText('out')).toBeInTheDocument();
  });
});

describe('LoginPage', () => {
  it('shows a plain, translated message when the password is wrong', async () => {
    supa.signInWithPassword.mockResolvedValue({ data: { session: null }, error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 } } as never);
    wrap(<LoginPage />, '/login');
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'asha@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Wrong email or password. Check both and try again.')).toBeInTheDocument();
  });

  it('goes to the workspace after a successful login', async () => {
    supa.signInWithPassword.mockResolvedValue({ data: { session: makeSession() }, error: null } as never);
    wrap(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<p>workspace</p>} />
      </Routes>,
      '/login'
    );
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'asha@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'right-pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('workspace')).toBeInTheDocument();
  });
});

const home = <HomeScreen startPath="/start" farmPath="/demo" />;

describe('home page', () => {
  it('renders the key sections, leads to the setup questions and links every policy', async () => {
    calc.calculateFarm.mockResolvedValue(sampleResult());
    wrap(home);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Know what a poultry shed will cost');
    for (const id of ['questions', 'how-it-works', 'bank', 'birds', 'ai', 'faq']) {
      expect(document.getElementById(id)).not.toBeNull();
    }
    // Every "Plan my farm" link goes to the setup questions.
    const hrefs = screen.getAllByRole('link', { name: 'Plan my farm' }).map((link) => link.getAttribute('href'));
    expect(hrefs[0]).toBe('/start');
    expect(hrefs.filter((href) => href === '/start').length).toBeGreaterThanOrEqual(2);
    for (const href of hrefs) expect(href).toBe('/start');
    expect(screen.getByRole('link', { name: /Sign up/i })).toHaveAttribute('href', '/signup');
    const footer = screen.getByRole('contentinfo');
    for (const path of ['/privacy', '/terms', '/cookies', '/support', '/poultry-farm-cost/']) {
      expect(footer.querySelector(`a[href="${path}"]`)).not.toBeNull();
    }
  });

  it('shows the example from the calculator, labelled with its assumptions, and a loss as a loss', async () => {
    const result = sampleResult();
    calc.calculateFarm.mockResolvedValue({ ...result, returns: { ...result.returns, annualProfit: -193935, paybackYears: null } });
    wrap(home);
    const card = await screen.findByTestId('example-estimate');
    await waitFor(() => expect(card).toHaveTextContent('-₹1,93,935'));
    expect(card).toHaveTextContent('Does not pay back');
    expect(card).toHaveTextContent('not a quote');
    expect(calc.calculateFarm.mock.calls[0][0]).toMatchObject({ state: 'Maharashtra', district: 'Pune' });
  });

  it('hides the numbers when the calculator is unreachable', async () => {
    calc.calculateFarm.mockRejectedValue(new Error('offline'));
    wrap(home);
    expect(await screen.findByText(/example could not be loaded/i)).toBeInTheDocument();
  });
});


describe('share links', () => {
  it('builds share links to the farm', () => {
    const url = buildShareUrl(SAMPLE_CONFIG, 'https://kukkut.pages.dev');
    expect(url).toMatch(/^https:\/\/kukkut\.pages\.dev\/farm\?setup=[A-Za-z0-9_-]+$/);
  });
});
