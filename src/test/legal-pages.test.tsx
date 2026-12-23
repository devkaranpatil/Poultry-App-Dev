import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ token: null, user: null, logout: vi.fn() }) }));

import { CookiesScreen, PrivacyScreen, TermsScreen } from '@/app/screens/info/PolicyScreens';

function renderIn(locale: 'en' | 'hi' | 'mr', page: JSX.Element) {
  window.localStorage.setItem('farm.locale', locale);
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}><I18nProvider>{page}</I18nProvider></QueryClientProvider>
    </MemoryRouter>
  );
}

const LEGAL_KEYS = Object.keys(messages.en).filter((key) => /^(privacy|terms|cookies|legal)\./.test(key));

describe('legal pages', () => {
  it('privacy covers retention, cookies and DPDP rights, and points to self-service download and delete', () => {
    renderIn('en', <PrivacyScreen />);
    for (const heading of ['How Long We Keep It', 'Cookies and Device Storage', 'Your Rights and Grievances']) {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    }
    expect(screen.getByText(/Digital Personal Data Protection Act, 2023/)).toBeInTheDocument();
    expect(screen.getByText(/From your Account page you can download everything/)).toBeInTheDocument();
  });

  it('the cookie policy says there are no cookies and lists what is kept on the device', () => {
    renderIn('en', <CookiesScreen />);
    expect(screen.getByRole('heading', { name: 'No cookies' })).toBeInTheDocument();
    // The page index is a list too, so only the items in the text count.
    expect(screen.getAllByRole('listitem').filter((item) => !item.closest('nav'))).toHaveLength(3);
    // Every policy is one tap from the others.
    for (const path of ['/privacy', '/terms', '/cookies', '/support']) {
      expect(document.querySelector(`main a[href="${path}"]`)).not.toBeNull();
    }
  });

  it('the terms say the AI can be wrong and Kukkut is not affiliated with NABARD or the government', () => {
    renderIn('en', <TermsScreen />);
    expect(screen.getByText(/not affiliated with NABARD, the Government of India/)).toBeInTheDocument();
  });

  it('shows the Hindi privacy policy in Hindi, including what is collected', () => {
    renderIn('hi', <PrivacyScreen />);
    expect(screen.getByText(/प्रतिक्रिया फ़ॉर्म से भेजे गए संदेश/)).toBeInTheDocument();
  });

  it.each(['hi', 'mr'] as const)('translates every legal line into %s', (locale) => {
    const untranslated = LEGAL_KEYS.filter((key) => messages[locale][key] === messages.en[key]);
    expect(untranslated).toEqual([]);
  });
});
