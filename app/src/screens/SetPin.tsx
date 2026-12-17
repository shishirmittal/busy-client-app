// L3 · Set your own PIN (after the starting PIN).
import React, { useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, Text, TextInput, View } from "react-native";
import { pinAuth } from "../api";
import { whyText } from "../messages";
import { t } from "../strings";
import { c, font, type Lang } from "../theme";
import { ErrorLine, Label, MainButton, TopRow } from "../ui";
import { Field } from "./Field";

export function SetPin(p: { token: string; name: string; lang: Lang; onLang: () => void; onDone: (role: "owner" | "staff", finger: boolean) => void; onRestart: () => void }) {
  const s = t(p.lang);
  const [a1, setA1] = useState("");
  const [a2, setA2] = useState("");
  const [finger, setFinger] = useState(true);
  const [focus, setFocus] = useState<1 | 2>(1);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const r2 = useRef<TextInput>(null);
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 4);

  async function save() {
    if (a1.length !== 4) return;
    if (a1 !== a2) { setErr(s.mismatch); setA2(""); r2.current?.focus(); return; }
    setBusy(true); setErr(null);
    const a = await pinAuth({ action: "set", token: p.token, pin: a1 });
    setBusy(false);
    if (a.ok) { p.onDone(a.role ?? "staff", finger); return; }
    if (a.why === "start_again") { p.onRestart(); return; }
    setErr(whyText(a, s)); setA1(""); setA2("");
  }
  return (
    <KeyboardAvoidingView behavior="height" style={{ flex: 1, backgroundColor: c.teal, padding: 20 }}>
      <TopRow title={s.appName} lang={p.lang} onToggle={p.onLang} />
      <View style={{ marginTop: 36 }}>
        <Label lang={p.lang}>{s.step2(p.name)}</Label>
        <Text style={{ color: c.white, fontSize: 24, marginTop: 6, fontFamily: font(p.lang, 900) }}>{s.setOwn}</Text>
        <Text style={{ color: c.tealPale, fontSize: 14, marginTop: 6, lineHeight: 20, fontFamily: font(p.lang) }}>{s.setHelp}</Text>
      </View>
      <Field label={s.newPin} hint={s.newPinHint} lang={p.lang} focused={focus === 1} value={a1} onChangeText={(v) => { const d = digits(v); setA1(d); if (d.length === 4) r2.current?.focus(); }}
        keyboardType="number-pad" secureTextEntry maxLength={4} autoFocus onFocus={() => setFocus(1)} />
      <Field ref={r2} label={s.again} lang={p.lang} focused={focus === 2} value={a2} onChangeText={(v) => setA2(digits(v))}
        keyboardType="number-pad" secureTextEntry maxLength={4} returnKeyType="go" onFocus={() => setFocus(2)} onSubmitEditing={save} />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: finger }} onPress={() => setFinger(!finger)} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18 }}>
        <View style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: finger ? c.orange : "transparent", borderWidth: finger ? 0 : 2, borderColor: c.onTealBorder, alignItems: "center", justifyContent: "center" }}>
          {finger ? <Text style={{ color: c.white, fontSize: 14, fontFamily: font("en", 900) }}>✓</Text> : null}
        </View>
        <Text style={{ color: c.white, fontSize: 14, fontFamily: font(p.lang, 700) }}>{s.useFinger}</Text>
      </Pressable>
      <ErrorLine text={err} lang={p.lang} />
      <View style={{ flex: 1 }} />
      <MainButton text={s.savePin} onPress={save} lang={p.lang} busy={busy} />
    </KeyboardAvoidingView>
  );
}
