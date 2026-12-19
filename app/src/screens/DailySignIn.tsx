// L1 · Daily sign-in: remembered person, PIN dots, own keypad (no phone keyboard), fingerprint.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import { pinAuth, supabase, within, type LastUser } from "../api";
import { whyText } from "../messages";
import { t } from "../strings";
import { c, font, type Lang } from "../theme";
import { ErrorLine, Label, TopRow } from "../ui";

export function DailySignIn(p: { user: LastUser; lang: Lang; onLang: () => void; onDone: (role: "owner" | "staff", name: string) => void; onNotYou: () => void }) {
  const s = t(p.lang);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const h = new Date().getHours();
  const greet = h < 12 ? s.greetMorning : h < 17 ? s.greetAfternoon : s.greetEvening;
  const initials = p.user.name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  const typed = useRef(false); // once the PIN is being typed, a late fingerprint answer is ignored
  async function send(full: string) {
    setBusy(true); setErr(null);
    const a = await pinAuth({ action: "signin", mobile: p.user.mobile, pin: full });
    setBusy(false); setPin("");
    if (a.ok) p.onDone(a.role ?? p.user.role, a.name ?? p.user.name);
    else setErr(whyText(a, s));
  }
  function press(k: string) {
    if (busy) return;
    if (!typed.current) { typed.current = true; void LocalAuthentication.cancelAuthenticate().catch(() => undefined); }
    if (k === "del") { setPin(pin.slice(0, -1)); return; }
    const next = (pin + k).slice(0, 4);
    setPin(next);
    if (next.length === 4) void send(next);
  }
  async function finger() {
    // Fingerprint opens the session already kept on this phone. If there is none
    // (first use, "Not you?", or it ran out), the PIN is needed once.
    typed.current = false;
    const cur = await within(supabase.auth.getSession().then((x) => x.data.session), 10000, null);
    if (typed.current) return;
    if (!cur) { setErr(s.needPinOnce); return; }
    const ok = await LocalAuthentication.authenticateAsync({ promptMessage: s.fingerprint }).catch(() => ({ success: false }));
    if (!ok.success || typed.current) return;
    setBusy(true);
    const fresh = await within(supabase.auth.refreshSession().then((x) => x.data.session), 15000, null);
    setBusy(false);
    if (typed.current) return;
    if (fresh) p.onDone(p.user.role, p.user.name); else setErr(s.needPinOnce);
  }
  async function forgot() {
    await pinAuth({ action: "forgot", mobile: p.user.mobile });
    setNote(s.forgotSent);
  }
  useEffect(() => { if (p.user.finger) void finger(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const Key = ({ k, label }: { k: string; label?: string }) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? k} onPress={() => press(k)}
      style={({ pressed }) => ({ flex: 1, height: 56, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: pressed ? c.onTeal : c.onTealKey, alignItems: "center", justifyContent: "center" })}>
      <Text style={{ color: c.white, fontSize: 22, fontFamily: font("en", 700) }}>{k === "del" ? "⌫" : k}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.teal, padding: 20 }}>
      <TopRow title={p.user.shop ?? s.appName} lang={p.lang} onToggle={p.onLang} />
      <View style={{ alignItems: "center", marginTop: 44 }}>
        <View style={{ width: 64, height: 64, borderRadius: 999, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: c.white, fontSize: 22, fontFamily: font("en", 800) }}>{initials}</Text>
        </View>
        <View style={{ marginTop: 14 }}><Label lang={p.lang}>{greet}</Label></View>
        <Text style={{ color: c.white, fontSize: 24, marginTop: 4, fontFamily: font(p.lang, 900) }}>{p.user.name}</Text>
        <Text style={{ color: c.tealTint, fontSize: 13, marginTop: 4, fontFamily: font(p.lang) }}>
          {p.user.role === "owner" ? s.owner : s.staff} · <Text onPress={p.onNotYou} style={{ color: c.tealPale, textDecorationLine: "underline" }}>{s.notYou}</Text>
        </Text>
        <Text style={{ color: c.tealPale, fontSize: 14, marginTop: 28, fontFamily: font(p.lang, 700) }}>{s.enterPin}</Text>
        <View accessibilityLabel={`${pin.length} of 4`} style={{ flexDirection: "row", gap: 16, marginTop: 14 }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: i < pin.length ? c.orange : "transparent", borderWidth: i < pin.length ? 0 : 2, borderColor: c.onTealBorder }} />
          ))}
        </View>
      </View>
      <ErrorLine text={err} lang={p.lang} />
      {note ? <Text style={{ color: c.tealPale, textAlign: "center", marginTop: 12, fontFamily: font(p.lang) }}>{note}</Text> : null}
      <View style={{ flex: 1 }} />
      {[["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"]].map((r) => (
        <View key={r[0]} style={{ flexDirection: "row", gap: 10, marginBottom: 10 }}>{r.map((k) => <Key key={k} k={k} />)}</View>
      ))}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pressable onPress={finger} accessibilityRole="button" style={{ flex: 1, height: 56, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: c.tealPale, fontSize: 13, fontFamily: font(p.lang, 700) }}>{s.fingerprint}</Text>
        </Pressable>
        <Key k="0" />
        <Key k="del" label="Delete" />
      </View>
      <Text onPress={forgot} accessibilityRole="button" style={{ color: c.orangeOnTeal, textAlign: "center", marginTop: 16, fontSize: 12, textDecorationLine: "underline", fontFamily: font(p.lang, 700) }}>{s.forgot}</Text>
    </View>
  );
}
