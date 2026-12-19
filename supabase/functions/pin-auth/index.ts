// pin-auth — the only door for signing in. All PIN checks happen in the database (pin_* functions).
// Actions: signin {mobile, pin} · first {mobile, pin} · set {token, pin} · forgot {mobile}
// On success it returns a normal Supabase session whose token carries client_id and user_id.
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const mobileOk = (m: unknown) => typeof m === "string" && /^[6-9][0-9]{9}$/.test(m);
const pinOk = (p: unknown) => typeof p === "string" && /^[0-9]{4}$/.test(p);

function randomPassword() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// Make the login behind a person (first time) and hand back a NEW session.
// No password is changed on later sign-ins: a password change would sign the person out on their
// other devices (phone and Busy Link would knock each other out). A one-time sign-in link is used instead.
async function sessionFor(userId: string, clientId: string) {
  const { data: u, error } = await admin.from("users").select("auth_user_id").eq("id", userId).single();
  if (error) throw error;
  const email = `u-${userId}@users.invalid`;
  const meta = { app_metadata: { client_id: clientId, user_id: userId } };
  let authId = u.auth_user_id as string | null;
  if (!authId) {
    const made = await admin.auth.admin.createUser({ email, password: randomPassword(), email_confirm: true, ...meta });
    if (made.error) throw made.error;
    authId = made.data.user.id;
    await admin.from("users").update({ auth_user_id: authId }).eq("id", userId);
  } else {
    const upd = await admin.auth.admin.updateUserById(authId, meta);
    if (upd.error) throw upd.error;
  }
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;
  const pub = createClient(URL, ANON, { auth: { persistSession: false } });
  let s = await pub.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "email" });
  if (s.error) s = await pub.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" });
  if (s.error || !s.data.session) throw s.error ?? new Error("no_session");
  return s.data.session;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, why: "post_only" }, 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ ok: false, why: "bad_request" }, 400); }

  try {
    switch (b.action) {
      case "signin": {
        if (!mobileOk(b.mobile) || !pinOk(b.pin)) return json({ ok: false, why: "bad_request" }, 400);
        const { data, error } = await admin.rpc("pin_signin", { p_mobile: b.mobile, p_pin: b.pin });
        if (error) throw error;
        if (!data.ok) return json(data);
        const session = await sessionFor(data.user_id, data.client_id);
        return json({ ok: true, name: data.name, role: data.role, session });
      }
      case "first": {
        if (!mobileOk(b.mobile) || !pinOk(b.pin)) return json({ ok: false, why: "bad_request" }, 400);
        const { data, error } = await admin.rpc("pin_first", { p_mobile: b.mobile, p_pin: b.pin });
        if (error) throw error;
        return json(data);
      }
      case "set": {
        if (typeof b.token !== "string" || !pinOk(b.pin)) return json({ ok: false, why: "bad_request" }, 400);
        const { data, error } = await admin.rpc("pin_set", { p_token: b.token, p_pin: b.pin });
        if (error) throw error;
        if (!data.ok) return json(data);
        const session = await sessionFor(data.user_id, data.client_id);
        return json({ ok: true, name: data.name, role: data.role, session });
      }
      case "forgot": {
        if (!mobileOk(b.mobile)) return json({ ok: false, why: "bad_request" }, 400);
        await admin.rpc("pin_forgot", { p_mobile: b.mobile });
        return json({ ok: true });
      }
      default:
        return json({ ok: false, why: "bad_request" }, 400);
    }
  } catch (e) {
    console.error("pin-auth", e);
    return json({ ok: false, why: "server" }, 500);
  }
});
