import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { createClient } from "@supabase/supabase-js";

const extra = (Constants.expoConfig?.extra ?? {}) as { supabaseUrl: string; supabaseKey: string };
export const SUPABASE_URL = extra.supabaseUrl;

// Any promise that may never answer gets a time limit, so the app can never sit frozen.
export function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

// Session kept in the phone's secure store, never in plain storage.
// The phone's key store can stall (e.g. while the fingerprint window is open); never wait on it forever.
const key = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, "_");
const secureStorage = {
  getItem: (k: string) => within(SecureStore.getItemAsync(key(k)).catch(() => null), 6000, null),
  setItem: (k: string, v: string) => within(SecureStore.setItemAsync(key(k), v).catch(() => undefined), 6000, undefined),
  removeItem: (k: string) => within(SecureStore.deleteItemAsync(key(k)).catch(() => undefined), 6000, undefined),
};

// One sign-in step at a time, but a step that hangs gives way after 15 s instead of blocking every later request.
let chain: Promise<unknown> = Promise.resolve();
async function softLock<R>(_name: string, _wait: number, fn: () => Promise<R>): Promise<R> {
  const before = chain;
  let done!: () => void;
  chain = new Promise<void>((r) => { done = r; });
  await within(before.catch(() => undefined), 15000, undefined);
  try { return await fn(); } finally { done(); }
}

export const supabase = createClient(extra.supabaseUrl, extra.supabaseKey, {
  auth: { storage: secureStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, lock: softLock },
});

export type AuthAnswer =
  | { ok: true; name?: string; role?: "owner" | "staff"; setup_token?: string;
      session?: { access_token: string; refresh_token: string } }
  | { ok: false; why: string; tries_left?: number; minutes?: number };

// The only way to sign in: our server checks the PIN, the app never does.
export async function pinAuth(body: Record<string, string>): Promise<AuthAnswer> {
  try {
    const ctl = new AbortController();
    const stop = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(`${extra.supabaseUrl}/functions/v1/pin-auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: extra.supabaseKey },
      body: JSON.stringify(body),
      signal: ctl.signal,
    }).finally(() => clearTimeout(stop));
    const a = (await r.json()) as AuthAnswer;
    if (a.ok && a.session) {
      const set = await within(
        supabase.auth.setSession({ access_token: a.session.access_token, refresh_token: a.session.refresh_token }).then((x) => !x.error),
        15000, false);
      if (!set) return { ok: false, why: "network" };
    }
    return a;
  } catch {
    return { ok: false, why: "network" };
  }
}

// Remembered person on this phone (no PIN is ever stored).
export type LastUser = { packs?: string[]; mobile: string; name: string; role: "owner" | "staff"; shop?: string; finger?: boolean };
export const lastUser = {
  get: async (): Promise<LastUser | null> => {
    const v = await SecureStore.getItemAsync("last_user");
    return v ? (JSON.parse(v) as LastUser) : null;
  },
  set: (u: LastUser) => SecureStore.setItemAsync("last_user", JSON.stringify(u)),
  clear: () => SecureStore.deleteItemAsync("last_user"),
};
