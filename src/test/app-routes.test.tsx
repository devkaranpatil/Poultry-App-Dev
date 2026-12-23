import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import SignupPage from '@/pages/auth/SignupPage';
import AccountPage from '@/pages/auth/AccountPage';
import { captureModelSnapshot, registerModelSnapshot } from '@/lib/modelSnapshot';
import { useAnimatedScale } from '@/hooks/useAnimations';
import { authMock, makeSession, supabaseModule } from './helpers/mockSupabase';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/ai.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/ai.service')>();
  return { ...actual, getAiStatus: vi.fn().mockResolvedValue({ enabled: false, model: null }) };
});
vi.mock('@/app/screens/farm/Farm3D', () => ({ default: () => <div data-testid="viewer" /> }));

const supa = vi.mocked(supabaseModule.supabase.auth);

function renderAppAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

function wrap(ui: React.ReactElement) {
  return render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}><I18nProvider>
        <AuthProvider>{ui}</AuthProvider>
      </I18nProvider></QueryClientProvider>
    </MemoryRouter>
  );
}

// The farm pages are lazy-loaded and large. Under a full parallel run their first import can take longer than a
// test's wait, so whichever test touched them first used to fail now and then. Load them once, up front.
beforeAll(async () => {
  await Promise.all([
    import('@/pages/farm/FarmLayout'),
    import('@/pages/farm/FarmWorkspace'),
    import('@/pages/farm/FarmStep'),
    import('@/pages/auth/LoginPage'),
  ]);
}, 60_000);

beforeEach(() => {
  vi.clearAllMocks();
  authMock.reset();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
});

describe('App routing', () => {
  it('sends signed-out visitors from an old workspace link to login', async () => {
    renderAppAt('/visualizer?step=cost');
    expect(await screen.findByRole('button', { name: 'Sign in' }, { timeout: 15_000 })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  }, 20_000);

  it('opens the demo farm on the farm pages without sign-in and leaves the visitor’s own draft alone', async () => {
    const ownDraft = JSON.stringify({ length: 30, width: 10, state: 'Kerala', district: 'Kollam' });
    window.localStorage.setItem('farm.draft.v2', ownDraft);
    renderAppAt('/demo');
    expect(await screen.findByText(/Demo farm near Nagpur/, {}, { timeout: 15_000 })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/demo');
    expect(screen.getByRole('link', { name: 'Nagpur, Maharashtra' })).toHaveAttribute('href', '/demo');
    expect(await screen.findByRole('group', { name: 'Parts of the farm' }, { timeout: 15_000 })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 400)); // past the 300 ms draft autosave
    expect(window.localStorage.getItem('farm.draft.v2')).toBe(ownDraft);
  }, 20_000);

  it('opens an old demo link on the screen it named', async () => {
    renderAppAt('/demo?step=cost');
    await waitFor(() => expect(window.location.pathname).toBe('/demo/money/cost'), { timeout: 15_000 });
  }, 20_000);

  it('opens an old workspace link on the same screen of the farm for a signed-in farmer', async () => {
    authMock.setSession(makeSession());
    renderAppAt('/visualizer?step=design');
    await waitFor(() => expect(window.location.pathname).toBe('/farm/sheds'), { timeout: 15_000 });
    expect(await screen.findByRole('heading', { level: 2, name: 'Size' }, { timeout: 15_000 })).toBeInTheDocument();
  }, 20_000);

  it('asks a signed-out visitor to log in before planning a farm, and says why', async () => {
    renderAppAt('/start');
    expect(await screen.findByText(/Log in to plan your farm/, {}, { timeout: 15_000 })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  }, 20_000);

  it('sends the old estimate page to the setup questions', async () => {
    authMock.setSession(makeSession());
    renderAppAt('/estimate');
    await waitFor(() => expect(window.location.pathname).toBe('/start'));
  });

  it('keeps signed-in users away from the login page', async () => {
    authMock.setSession(makeSession());
    renderAppAt('/login');
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'));
  });

  it('renders a 404 page for unknown routes', async () => {
    renderAppAt('/no-such-page');
    expect(await screen.findByText('404', {}, { timeout: 15_000 })).toBeInTheDocument();
  });

  it('renders the support page', async () => {
    renderAppAt('/support');
    expect(await screen.findByRole('heading', { level: 1 }, { timeout: 15_000 })).toBeInTheDocument();
  });
});

describe('SignupPage', () => {
  it('says plainly when the email already has an account', async () => {
    supa.signUp.mockResolvedValue({ data: { user: null, session: null }, error: { message: 'User already registered', code: 'user_already_exists', status: 422 } } as never);
    wrap(<SignupPage />);
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'asha@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-enough-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('An account with this email already exists. Log in instead.')).toBeInTheDocument();
  });
});

describe('AccountPage', () => {
  it('blocks unlinking Google when the account has no password', async () => {
    authMock.setSession(makeSession({ providers: ['google'] }));
    wrap(<AccountPage />);
    const unlink = await screen.findByRole('button', { name: /Unlink Google/i });
    expect(unlink).toBeDisabled();
    expect(unlink).toHaveAttribute('title', expect.stringMatching(/Set a password/));
  });

  it('shows the name and email once, under one Account heading, with a plain Logout (audit F18)', async () => {
    authMock.setSession(makeSession());
    wrap(<AccountPage />);
    expect(await screen.findAllByText('asha@example.test')).toHaveLength(1);
    expect(screen.getAllByText('Asha Patil')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { name: 'Account' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Logout' }).className).not.toMatch(/destructive/);
    expect(screen.getByText('Email verified')).not.toHaveClass('uppercase');
  });
});

describe('model snapshot registry', () => {
  it('returns the registered capture and null after unregistering', () => {
    expect(captureModelSnapshot()).toBeNull();
    const unregister = registerModelSnapshot(() => 'data:image/jpeg;base64,AA');
    expect(captureModelSnapshot()).toBe('data:image/jpeg;base64,AA');
    unregister();
    expect(captureModelSnapshot()).toBeNull();
  });

  it('swallows capture failures', () => {
    const unregister = registerModelSnapshot(() => {
      throw new Error('WebGL context lost');
    });
    expect(captureModelSnapshot()).toBeNull();
    unregister();
  });
});

describe('useAnimatedScale', () => {
  it('settles on the target and stops animating', async () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    const { result } = renderHook(() => useAnimatedScale(1, 0.2));
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(result.current).toBe(1);
    vi.useRealTimers();
  });
});
