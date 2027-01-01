import { reportError } from '@/lib/monitoring';

/**
 * Turns a sign-in provider failure into a message key the page translates, instead of showing the provider's own
 * English text ("Invalid login credentials") to a farmer reading Hindi or Marathi (audit F16). The raw text stays on
 * the error for Sentry.
 */
export class AuthFailure extends Error {
  readonly key: string | null;
  readonly code: string | undefined;

  constructor(message: string, key: string | null, code?: string) {
    super(message);
    this.name = 'AuthFailure';
    this.key = key;
    this.code = code;
  }
}

const KEY_BY_CODE: Record<string, string> = {
  invalid_credentials: 'auth.error.badCredentials',
  email_not_confirmed: 'auth.error.emailNotConfirmed',
  user_already_exists: 'auth.error.emailTaken',
  otp_expired: 'auth.error.codeInvalid',
  email_exists: 'auth.error.emailTaken',
  weak_password: 'auth.error.weakPassword',
  same_password: 'auth.error.samePassword',
  over_request_rate_limit: 'auth.error.rateLimited',
  over_email_send_rate_limit: 'auth.error.rateLimited',
  email_address_invalid: 'form.emailInvalid',
  session_expired: 'auth.error.sessionExpired',
  session_not_found: 'auth.error.sessionExpired',
  refresh_token_not_found: 'auth.error.sessionExpired',
  reauthentication_needed: 'auth.error.sessionExpired',
  identity_already_exists: 'auth.error.googleTaken',
  single_identity_not_deletable: 'auth.error.lastSignInMethod',
  signup_disabled: 'auth.error.signupClosed',
  request_timeout: 'auth.error.network',
};

interface ProviderError {
  message: string;
  code?: string;
  status?: number;
  name?: string;
}

export function toAuthFailure(error: ProviderError): AuthFailure {
  // The client raises AuthRetryableFetchError (status 0) when the request never reached the server.
  const network = error.name === 'AuthRetryableFetchError' || error.status === 0;
  const key = network ? 'auth.error.network' : (error.code && KEY_BY_CODE[error.code]) || null;
  return new AuthFailure(error.message, key, error.code);
}

/** The message key to show for a failed sign-in action; unknown failures get the page's own message and go to Sentry. */
export function authErrorKey(error: unknown, fallbackKey: string): string {
  if (error instanceof AuthFailure && error.key) return error.key;
  reportError(error, { area: 'auth', code: error instanceof AuthFailure ? error.code : undefined });
  return fallbackKey;
}
