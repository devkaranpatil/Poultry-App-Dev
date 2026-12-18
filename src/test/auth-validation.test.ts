import { describe, expect, it } from 'vitest';
import { validateAuthFields } from '@/lib/authValidation';

describe('validateAuthFields (audit F15)', () => {
  it('asks for every missing field on sign-up', () => {
    expect(validateAuthFields({}, { name: true, email: true, password: 'new' })).toEqual({
      name: 'form.required',
      email: 'form.required',
      password: 'form.required',
    });
  });

  it('explains a malformed email, a one-letter name and a short new password', () => {
    expect(validateAuthFields({ name: 'A', email: 'farmer@', password: 'short' }, { name: true, email: true, password: 'new' })).toEqual({
      name: 'form.nameShort',
      email: 'form.emailInvalid',
      password: 'errors.passMin',
    });
  });

  it('does not hold an existing password to the new-password length on sign-in', () => {
    expect(validateAuthFields({ email: 'farmer@example.test', password: 'short' }, { email: true, password: 'existing' })).toEqual({});
  });
});
