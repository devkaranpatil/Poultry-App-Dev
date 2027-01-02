import type { User } from "@supabase/auth-js";
import { AuthFailure, toAuthFailure } from "@/lib/authErrors";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  avatarUrl: string | null;
  createdAt: string;
  lastLoginAt: string | null;
}

export const GOOGLE_CALLBACK_PATH = "/oauth/google/callback";
const POST_AUTH_REDIRECT_KEY = "farm.auth.redirect";

export function toAuthUser(user: User): AuthUser {
  const identities = user.identities ?? [];
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const email = user.email ?? "";
  return {
    id: user.id,
    name: String(meta.full_name || meta.name || email.split("@")[0] || ""),
    email,
    emailVerified: Boolean(user.email_confirmed_at),
    hasPassword: identities.some((identity) => identity.provider === "email"),
    googleLinked: identities.some((identity) => identity.provider === "google"),
    avatarUrl: (meta.avatar_url as string) || (meta.picture as string) || null,
    createdAt: user.created_at,
    lastLoginAt: user.last_sign_in_at ?? null,
  };
}

// Supabase's auth client is loaded the first time it is used, so it is not part of the home page's first download.
async function authClient() {
  const { supabase } = await import("@/lib/supabase");
  return supabase.auth;
}

async function configuredAuthClient() {
  const { isSupabaseConfigured, supabase } = await import("@/lib/supabase");
  if (!isSupabaseConfigured) {
    throw new Error("Sign-in is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.");
  }
  return supabase.auth;
}

export async function signup(input: { name: string; email: string; password: string }) {
  const client = await configuredAuthClient();
  const { data, error } = await client.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      data: { full_name: input.name.trim() },
      emailRedirectTo: `${window.location.origin}/login`,
    },
  });
  if (error) throw toAuthFailure(error);
  // Supabase hides whether an address is already registered by returning a user with no identities.
  if (data.user && (data.user.identities ?? []).length === 0) throw new AuthFailure("Email already registered", "auth.error.emailTaken", "user_already_exists");
  return { session: data.session, needsConfirmation: !data.session };
}

export async function login(input: { email: string; password: string }) {
  const client = await configuredAuthClient();
  const { data, error } = await client.signInWithPassword({ email: input.email.trim(), password: input.password });
  if (error) throw toAuthFailure(error);
  return data.session;
}

export async function logout() {
  const client = await authClient();
  // "local" ends this browser's session only, not the user's sessions on other devices.
  await client.signOut({ scope: "local" });
}

export async function requestPasswordReset(email: string) {
  const client = await configuredAuthClient();
  const { error } = await client.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw toAuthFailure(error);
}

/** Confirms a new account with the code from the email. Supabase signs the person in, and the app hears of it. */
export async function confirmEmailCode(email: string, code: string) {
  const client = await configuredAuthClient();
  const { error } = await client.verifyOtp({ email: email.trim(), token: code, type: "email" });
  if (error) throw toAuthFailure(error);
}

export async function resendConfirmation(email: string) {
  const client = await configuredAuthClient();
  const { error } = await client.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/login` } });
  if (error) throw toAuthFailure(error);
}

/**
 * Emails a code that signs an existing account in; `confirmEmailCode` takes it. Sign-up asks for a name, so this never
 * makes an account, and an unknown address gets the same answer so it cannot be used to find accounts.
 */
export async function requestSignInCode(email: string) {
  const client = await configuredAuthClient();
  const { error } = await client.signInWithOtp({
    email: email.trim(),
    options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}${GOOGLE_CALLBACK_PATH}` },
  });
  if (error && error.code !== "otp_disabled") throw toAuthFailure(error);
}

/**
 * Sets a new password with the code from the email and signs out every device. It uses a sign-in of its own, because
 * the app would leave the page as soon as the code signed it in. A code works once, so the same reset goes on from
 * there if the password is refused.
 */
export function startPasswordReset(email: string) {
  let verified: Awaited<ReturnType<typeof separateAuthClient>> | null = null;
  return async (code: string, password: string) => {
    if (!verified) {
      const client = await separateAuthClient();
      const { error } = await client.verifyOtp({ email: email.trim(), token: code, type: "recovery" });
      if (error) throw toAuthFailure(error);
      verified = client;
    }
    const { error } = await verified.updateUser({ password });
    if (error) throw toAuthFailure(error);
    await verified.signOut({ scope: "global" });
  };
}

async function separateAuthClient() {
  return (await import("@/lib/supabase")).separateAuthClient();
}

export async function updatePassword(password: string) {
  const client = await authClient();
  const { error } = await client.updateUser({ password });
  if (error) throw toAuthFailure(error);
}

/** Redirect targets are remembered across the round trip to the sign-in provider. */
export function rememberPostAuthRedirect(path: string) {
  try {
    window.sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, path);
  } catch {
    /* private mode: fall back to the default page */
  }
}

export function consumePostAuthRedirect() {
  try {
    const value = window.sessionStorage.getItem(POST_AUTH_REDIRECT_KEY);
    window.sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
    return value;
  } catch {
    return null;
  }
}

export type SocialProvider = "google" | "facebook";

/** True only when Supabase says it is switched off. If that can't be read, the person is let through. */
async function isSwitchedOff(provider: SocialProvider): Promise<boolean> {
  const url = String(import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url || !key) return false;
  try {
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    const { external } = (await response.json()) as { external?: Record<string, boolean> };
    return external?.[provider] === false;
  } catch {
    return false;
  }
}

/**
 * Every provider returns to the same page; its address is already allowed in Supabase. One that is switched off
 * would open a page of raw error text, so that is said in the app instead.
 */
export async function signInWithProvider(provider: SocialProvider) {
  const client = await configuredAuthClient();
  if (await isSwitchedOff(provider)) throw new AuthFailure(`${provider} is switched off`, "auth.error.providerOff", "provider_disabled");
  const { error } = await client.signInWithOAuth({
    provider,
    options: { redirectTo: `${window.location.origin}${GOOGLE_CALLBACK_PATH}` },
  });
  if (error) throw toAuthFailure(error);
}

export async function linkGoogleAccount() {
  const client = await configuredAuthClient();
  const { error } = await client.linkIdentity({
    provider: "google",
    options: { redirectTo: `${window.location.origin}${GOOGLE_CALLBACK_PATH}` },
  });
  if (error) throw toAuthFailure(error);
}

export async function unlinkGoogleAccount() {
  const client = await authClient();
  const { data, error } = await client.getUserIdentities();
  if (error) throw toAuthFailure(error);
  const google = data.identities.find((identity) => identity.provider === "google");
  if (!google) return;
  const result = await client.unlinkIdentity(google);
  if (result.error) throw toAuthFailure(result.error);
}
