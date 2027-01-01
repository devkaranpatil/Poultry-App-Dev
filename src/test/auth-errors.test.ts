import { beforeEach, describe, expect, it, vi } from 'vitest';

const reportError = vi.fn();
vi.mock('@/lib/monitoring', () => ({ reportError: (...args: unknown[]) => reportError(...args) }));

import { AuthFailure, authErrorKey, toAuthFailure } from '@/lib/authErrors';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';

describe('auth error messages (audit F16)', () => {
  beforeEach(() => reportError.mockClear());

  it.each([
    ['invalid_credentials', 'auth.error.badCredentials'],
    ['email_not_confirmed', 'auth.error.emailNotConfirmed'],
    ['otp_expired', 'auth.error.codeInvalid'],
    ['user_already_exists', 'auth.error.emailTaken'],
    ['email_exists', 'auth.error.emailTaken'],
    ['weak_password', 'auth.error.weakPassword'],
    ['same_password', 'auth.error.samePassword'],
    ['over_request_rate_limit', 'auth.error.rateLimited'],
    ['over_email_send_rate_limit', 'auth.error.rateLimited'],
    ['email_address_invalid', 'form.emailInvalid'],
    ['session_expired', 'auth.error.sessionExpired'],
    ['session_not_found', 'auth.error.sessionExpired'],
    ['identity_already_exists', 'auth.error.googleTaken'],
    ['single_identity_not_deletable', 'auth.error.lastSignInMethod'],
    ['signup_disabled', 'auth.error.signupClosed'],
  ])('maps %s to %s', (code, key) => {
    const failure = toAuthFailure({ message: 'raw provider text', code, status: 400 });
    expect(authErrorKey(failure, 'errors.unableLogin')).toBe(key);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('treats a dropped connection as a network problem', () => {
    const failure = toAuthFailure({ message: 'Failed to fetch', name: 'AuthRetryableFetchError', status: 0 });
    expect(authErrorKey(failure, 'errors.unableLogin')).toBe('auth.error.network');
    expect(reportError).not.toHaveBeenCalled();
  });

  it('keeps the raw provider text on the error for Sentry, not on screen', () => {
    const failure = toAuthFailure({ message: 'Invalid login credentials', code: 'invalid_credentials' });
    expect(failure).toBeInstanceOf(AuthFailure);
    expect(failure.message).toBe('Invalid login credentials');
  });

  it('falls back to the translated page message and reports an unknown provider failure', () => {
    const failure = toAuthFailure({ message: 'Something odd', code: 'unexpected_failure', status: 500 });
    expect(authErrorKey(failure, 'errors.unableCreate')).toBe('errors.unableCreate');
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it('falls back and reports an error that did not come from the provider', () => {
    expect(authErrorKey(new Error('boom'), 'errors.sendCode')).toBe('errors.sendCode');
    expect(authErrorKey('not an error', 'errors.sendCode')).toBe('errors.sendCode');
    expect(reportError).toHaveBeenCalledTimes(2);
  });

  it('has every message in English, Hindi and Marathi', () => {
    const keys = [
      'auth.error.badCredentials', 'auth.error.emailNotConfirmed', 'auth.error.emailTaken', 'auth.error.weakPassword',
      'auth.error.samePassword', 'auth.error.rateLimited', 'auth.error.sessionExpired', 'auth.error.googleTaken',
      'auth.error.lastSignInMethod', 'auth.error.signupClosed', 'auth.error.network',
    ];
    for (const [locale, table] of [['en', messages.en], ['hi', hi], ['mr', mr]] as const) {
      for (const key of keys) expect(table[key], `${locale} ${key}`).toBeTruthy();
    }
  });
});
