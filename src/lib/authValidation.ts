/**
 * Checks the sign-in, sign-up and reset forms in the app itself instead of the browser's own bubbles, which speak
 * the browser's language rather than the farmer's and look different on every phone (audit F15). Each error is a
 * message key, translated where it is shown.
 */
export type AuthField = 'name' | 'email' | 'password';
export type AuthFieldErrors = Partial<Record<AuthField, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const MIN_NAME = 2;

export function validateAuthFields(
  values: Partial<Record<AuthField, string>>,
  rules: { name?: boolean; email?: boolean; password?: 'existing' | 'new' }
): AuthFieldErrors {
  const errors: AuthFieldErrors = {};
  if (rules.name) {
    const name = (values.name ?? '').trim();
    if (!name) errors.name = 'form.required';
    else if (name.length < MIN_NAME) errors.name = 'form.nameShort';
  }
  if (rules.email) {
    const email = (values.email ?? '').trim();
    if (!email) errors.email = 'form.required';
    else if (!EMAIL.test(email)) errors.email = 'form.emailInvalid';
  }
  if (rules.password) {
    const password = values.password ?? '';
    if (!password) errors.password = 'form.required';
    else if (rules.password === 'new' && password.length < MIN_PASSWORD) errors.password = 'errors.passMin';
  }
  return errors;
}

/** The fields in page order, so focus goes to the first one that needs fixing. */
export const AUTH_FIELD_ORDER: AuthField[] = ['name', 'email', 'password'];
