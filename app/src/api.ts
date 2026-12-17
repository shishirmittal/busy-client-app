import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { createClient } from "@supabase/supabase-js";

const extra = (Constants.expoConfig?.extra ?? {}) as { supabaseUrl: string; supabaseKey: string };
export const SUPABASE_URL = extra.supabaseUrl;

// Session kept in the phone's secure store, never in plain storage.
const secureStorage = {
  getItem: (k: string) => SecureStore.getItemAsync(k.replace(/[^A-Za-z0-9._-]/g, "_")),
  setItem: (k: string, v: string) => SecureStore.setItemAsync(k.replace(/[^A-Za-z0-9._-]/g, "_"), v),
  removeItem: (k: string) => SecureStore.deleteItemAsync(k.replace(/[^A-Za-z0-9._-]/g, "_")),
};
export const supabase = createClient(extra.supabaseUrl, extra.supabaseKey, {
  auth: { storage: secureStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

export type AuthAnswer =
  | { ok: true; name?: string; role?: "owner" | "staff"; setup_token?: string;
      session?: { access_token: string; refresh_token: string } }
  | { ok: false; why: string; tries_left?: number; minutes?: number };

// The only way to sign in: our server checks the PIN, the app never does.
export async function pinAuth(body: Record<string, string>): Promise<AuthAnswer> {
  try {
    const r = await fetch(`${extra.supabaseUrl}/functions/v1/pin-auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: extra.supabaseKey },
      body: JSON.stringify(body),
    });
    const a = (await r.json()) as AuthAnswer;
    if (a.ok && a.session) {
      await supabase.auth.setSession({ access_token: a.session.access_token, refresh_token: a.session.refresh_token });
    }
    return a;
  } catch {
    return { ok: false, why: "network" };
  }
}

// Remembered person on this phone (no PIN is ever stored).
export type LastUser = { mobile: string; name: string; role: "owner" | "staff"; shop?: string; finger?: boolean };
export const lastUser = {
  get: async (): Promise<LastUser | null> => {
    const v = await SecureStore.getItemAsync("last_user");
    return v ? (JSON.parse(v) as LastUser) : null;
  },
  set: (u: LastUser) => SecureStore.setItemAsync("last_user", JSON.stringify(u)),
  clear: () => SecureStore.deleteItemAsync("last_user"),
};
