import { AuthClient } from "@supabase/auth-js";

const url = String(import.meta.env.VITE_SUPABASE_URL || "").trim();
const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();

export const isSupabaseConfigured = Boolean(url && key);

const baseUrl = (url || "http://localhost:54321").replace(/\/+$/, "");
const publishableKey = key || "missing-publishable-key";

// The app only signs people in with Supabase; its data goes through the Kukkut API. So this is Supabase's auth
// client on its own, built the way @supabase/supabase-js builds it, without the database, storage, realtime and
// functions clients that made up most of the home page's JavaScript.
// PKCE keeps OAuth and password-recovery codes useless to anyone who only sees the redirect URL.
// The placeholders only let the app load (and show a clear error on sign-in) when the env is missing.
const server = {
  url: `${baseUrl}/auth/v1`,
  headers: { Authorization: `Bearer ${publishableKey}`, apikey: publishableKey },
};
export const supabase = {
  auth: new AuthClient({
    ...server,
    flowType: "pkce",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: "farm.auth.session",
  }),
};

/** A sign-in of its own, which the app never notices and the browser doesn't keep. */
export const separateAuthClient = () =>
  new AuthClient({ ...server, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "farm.auth.reset" });

// The recovery event fires while the client exchanges the emailed ?code=, which can happen before
// React has subscribed. Listening here, at module load, makes sure it is never missed.
let recoveryDetected = false;
supabase.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") recoveryDetected = true;
  if (event === "SIGNED_OUT") recoveryDetected = false;
});

export function wasRecoveryDetected() {
  return recoveryDetected;
}
