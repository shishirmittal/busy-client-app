// L2 · First sign-in on a phone: mobile + starting PIN (or own PIN if they already have one).
import React, { useRef, useState } from "react";
import { KeyboardAvoidingView, Text, TextInput, View } from "react-native";
import { pinAuth } from "../api";
import { whyText } from "../messages";
import { t } from "../strings";
import { c, font, type Lang } from "../theme";
import { ErrorLine, Label, MainButton, TopRow } from "../ui";
import { Field } from "./Field";

export function FirstSignIn(p: { lang: Lang; onLang: () => void; onSetup: (token: string, name: string, mobile: string) => void; onSignedIn: (mobile: string, name: string, role: "owner" | "staff") => void }) {
  const s = t(p.lang);
  const [mobile, setMobile] = useState("");
  const [pin, setPin] = useState("");
  const [own, setOwn] = useState(false);
  const [focus, setFocus] = useState<"m" | "p" | null>("m");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pinRef = useRef<TextInput>(null);

  async function go() {
    const m = mobile.replace(/\D/g, "").slice(-10);
    if (!/^[6-9][0-9]{9}$/.test(m)) { setErr(s.badMobile); return; }
    if (!/^[0-9]{4}$/.test(pin)) { pinRef.current?.focus(); return; }
    setBusy(true); setErr(null);
    const a = await pinAuth({ action: own ? "signin" : "first", mobile: m, pin });
    setBusy(false);
    if (!a.ok) { setErr(whyText(a, s)); setPin(""); return; }
    if (own) p.onSignedIn(m, a.name ?? "", a.role ?? "staff");
    else p.onSetup(a.setup_token ?? "", a.name ?? "", m);
  }
  return (
    <KeyboardAvoidingView behavior="height" style={{ flex: 1, backgroundColor: c.teal, padding: 20 }}>
      <TopRow title={s.appName} lang={p.lang} onToggle={p.onLang} />
      <View style={{ marginTop: 36 }}>
        <Label lang={p.lang}>{s.step1}</Label>
        <Text style={{ color: c.white, fontSize: 24, marginTop: 6, fontFamily: font(p.lang, 900) }}>{s.signIn}</Text>
        <Text style={{ color: c.tealPale, fontSize: 14, marginTop: 6, lineHeight: 20, fontFamily: font(p.lang) }}>{s.step1Help}</Text>
      </View>
      <Field label={s.mobile} lang={p.lang} focused={focus === "m"} value={mobile} onChangeText={setMobile}
        keyboardType="phone-pad" maxLength={14} autoFocus returnKeyType="next" blurOnSubmit={false}
        onFocus={() => setFocus("m")} onSubmitEditing={() => pinRef.current?.focus()} />
      <Field ref={pinRef} label={own ? s.newPin.replace("New ", "") : s.startingPin} hint={own ? undefined : s.startingPinHint} lang={p.lang}
        focused={focus === "p"} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 4))}
        keyboardType="number-pad" secureTextEntry maxLength={4} returnKeyType="go" onFocus={() => setFocus("p")} onSubmitEditing={go} />
      <ErrorLine text={err} lang={p.lang} />
      <Text onPress={() => { setOwn(!own); setErr(null); }} accessibilityRole="button"
        style={{ color: c.orangeOnTeal, marginTop: 16, fontSize: 13, textDecorationLine: "underline", fontFamily: font(p.lang, 700) }}>
        {own ? s.firstTimeInstead : s.ownPinInstead}
      </Text>
      <View style={{ flex: 1 }} />
      <MainButton text={s.next} onPress={go} lang={p.lang} busy={busy} />
      <Text style={{ color: c.tealTint, textAlign: "center", marginTop: 14, fontSize: 12, fontFamily: font(p.lang) }}>{s.noPin}</Text>
    </KeyboardAvoidingView>
  );
}
