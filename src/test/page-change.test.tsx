import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MainMenu } from '@/app/shell/MainMenu';
import { destinationOf, pageGroup } from '@/app/motion/pageChanges';
import { AuthProvider } from '@/context/AuthContext';
import { I18nProvider } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';

describe('what counts as another page', () => {
  it.each([
    ['/demo', '/demo/money/cost'],
    ['/farm/sheds', '/farm/ask'],
    ['/login', '/signup'],
    ['/privacy', '/terms'],
    ['/start', '/start/result'],
  ])('%s to %s changes at once', (from, to) => expect(pageGroup(from)).toBe(pageGroup(to)));

  it.each([
    ['/', '/start'],
    ['/start/result', '/start/farm'],
    ['/start/farm', '/farm'],
    ['/farm', '/dashboard'],
    ['/login', '/start'],
  ])('%s to %s drops the panel', (from, to) => expect(pageGroup(from)).not.toBe(pageGroup(to)));

  it('names every destination in words the app has', () => {
    for (const path of ['/', '/start', '/start/farm', '/farm', '/demo', '/dashboard', '/account', '/login', '/signup', '/privacy', '/terms', '/cookies', '/support', '/no-such-page']) {
      expect(messages.en, path).toHaveProperty([destinationOf(path).label]);
    }
  });
});

describe('the menu', () => {
  beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

  it('offers log in, sign up, the pages, language and theme to a visitor, and closes', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}><I18nProvider>
          <AuthProvider>
            <MainMenu />
          </AuthProvider>
        </I18nProvider></QueryClientProvider>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const menu = within(await screen.findByRole('dialog', { name: 'Menu' }));
    expect(menu.getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login');
    expect(menu.getByRole('link', { name: 'Sign Up' })).toHaveAttribute('href', '/signup');
    expect(menu.getByRole('link', { name: 'Plan my farm' })).toHaveAttribute('href', '/start');
    expect(menu.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
    expect(menu.getByRole('radio', { name: 'English' })).toBeChecked();
    fireEvent.click(menu.getByRole('radio', { name: 'हिन्दी' }));
    expect(await menu.findByRole('link', { name: 'मेरा फार्म बनाएँ' })).toBeInTheDocument();
    fireEvent.click(menu.getByRole('button', { name: 'बंद करें' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
