// More → Profile (details, Change my PIN, auto-lock, version, sign out), Packs and plan (with prices, Request), What's new.
import React, { useEffect, useState } from "react";
import { Alert, Pressable, Switch, Text, TextInput, View } from "react-native";
import { supabase } from "../api";
import { Card, CardHead, PageScroll } from "../blocks";
import { CHANGES, VERSION } from "../changelog";
import { IconChevron, IconLock } from "../icons";
import { Btn, Loading } from "../kit";
import { day } from "../shop";
import { c, font, type Lang } from "../theme";
import { ErrorLine } from "../ui";
import { BackHeader } from "./Team";

const T = {
  en: {
    more: "MORE", profile: "Profile", mobile: "MOBILE", shop: "SHOP", company: "BUSY COMPANY", role: { owner: "Owner", staff: "Staff" },
    changePin: "Change my PIN", changePinSub: "Old PIN, then a new 4-digit PIN", oldPin: "Old PIN", newPin: "New PIN", again: "New PIN again",
    savePin: "Save new PIN", pinSaved: "PIN changed. Use the new PIN from now on.", mismatch: "The two new PINs don't match.",
    easy: "That PIN is too easy to guess. Pick another.", same: "The new PIN is the same as the old one.",
    wrong: (n: number) => `Old PIN is wrong. ${n} ${n === 1 ? "try" : "tries"} left.`, locked: (m: number) => `Too many wrong PINs. Try again in ${m} minutes.`,
    four: "PINs are 4 digits.", net: "Couldn't save. Check the internet and try again.",
    autoLock: "Lock after leaving the app", autoLockOn: "On · 15 seconds · open with fingerprint or PIN", autoLockOff: "Off · only you, on your phones",
    autoLockStaff: "Always on for staff", version: (v: string) => `Version ${v}`, whatsNew: "What's new", signOut: "Sign out of this phone",
    signOutQ: "Sign out of this phone?", signOutSub: "You will need your mobile number and PIN to sign in again.", cancel: "Cancel", yes: "Sign out",
    packs: "Packs and plan", perYear: "/ year", gst: "Prices per year + 18% GST", renews: (d: string) => `Plan renews ${d}`, trial: (d: string) => `Trial till ${d}`,
    notSet: "Renewal date not set yet", active: "Active", request: "Request", requested: "Asked", asked: "Request sent. We'll call you to switch it on.",
    ownerOnly: "Only the owner can ask for packs.", plus: "+ ",
  },
  hi: {
    more: "और", profile: "प्रोफ़ाइल", mobile: "मोबाइल", shop: "दुकान", company: "BUSY कंपनी", role: { owner: "मालिक", staff: "स्टाफ़" },
    changePin: "मेरा PIN बदलें", changePinSub: "पुराना PIN, फिर नया 4 अंक का PIN", oldPin: "पुराना PIN", newPin: "नया PIN", again: "नया PIN फिर से",
    savePin: "नया PIN सेव करें", pinSaved: "PIN बदल गया। अब से नया PIN डालें।", mismatch: "दोनों नए PIN एक जैसे नहीं हैं।",
    easy: "यह PIN बहुत आसान है। दूसरा चुनें।", same: "नया PIN पुराने जैसा ही है।",
    wrong: (n: number) => `पुराना PIN गलत। ${n} बार और कोशिश कर सकते हैं।`, locked: (m: number) => `बहुत बार गलत PIN। ${m} मिनट बाद कोशिश करें।`,
    four: "PIN 4 अंक का होता है।", net: "सेव नहीं हुआ। इंटरनेट देखें और फिर कोशिश करें।",
    autoLock: "ऐप से बाहर जाने पर लॉक", autoLockOn: "चालू · 15 सेकंड · फिंगरप्रिंट या PIN से खोलें", autoLockOff: "बंद · सिर्फ़ आपके लिए",
    autoLockStaff: "स्टाफ़ के लिए हमेशा चालू", version: (v: string) => `वर्ज़न ${v}`, whatsNew: "नया क्या है", signOut: "इस फ़ोन से साइन आउट",
    signOutQ: "इस फ़ोन से साइन आउट करें?", signOutSub: "फिर से साइन इन के लिए मोबाइल नंबर और PIN लगेगा।", cancel: "रहने दें", yes: "साइन आउट",
    packs: "पैक और प्लान", perYear: "/ साल", gst: "दाम सालाना + 18% GST", renews: (d: string) => `प्लान ${d} को नवीनीकरण`, trial: (d: string) => `ट्रायल ${d} तक`,
    notSet: "नवीनीकरण की तारीख अभी तय नहीं", active: "चालू", request: "माँगें", requested: "माँगा", asked: "अनुरोध भेज दिया। चालू करने के लिए हम कॉल करेंगे।",
    ownerOnly: "पैक सिर्फ़ मालिक माँग सकते हैं।", plus: "+ ",
  },
};
const PACK_HI: Record<string, [string, string]> = {
  base: ["Essentials", "आपका Busy, आपके फ़ोन पर"], garment: ["Garment", "साड़ी और कपड़े की दुकानों के लिए"],
  barcode: ["Barcode", "टैग छापें, स्कैन करके खोजें"], billing: ["Billing", "फ़ोन से बिल बनाएँ"],
};
const BLURB_HI: Record<string, string> = {
  base: "आज की बिक्री और वसूली, दाम के साथ स्टॉक, लेजर और बकाया के साथ ग्राहक कार्ड, पेमेंट फॉलो-अप, कोटेशन",
  garment: "ब्रांड, स्टाइल, डिज़ाइन वार हर पीस, लागत और बिका या नहीं, पुराना स्टॉक, सप्लायर की बिक्री, टैग के साथ ख़रीद। स्कैन के लिए Barcode, फ़ोन से बिल के लिए Billing चाहिए।",
  barcode: "बारकोड लेबल छापें, किसी भी टैग को स्कैन करके आइटम, स्टॉक और दाम देखें",
  billing: "फ़ोन से सेल्स ऑर्डर और इनवॉइस सीधे Busy में, अपनी सीरीज़ में",
};

type Profile = { name: string; mobile: string; role: "owner" | "staff"; shop: string; company: string | null; lock_off: boolean; renews_on: string | null; trial_ends: string | null };

export function ProfilePage({ lang, onBack, onWhatsNew, onSignOut, onLockOff }: { lang: Lang; onBack: () => void; onWhatsNew: () => void; onSignOut: () => void; onLockOff: (off: boolean) => void }) {
  const s = T[lang];
  const [p, setP] = useState<Profile | null>(null);
  const [pinOpen, setPinOpen] = useState(false);
  const [o, setO] = useState(""); const [n1, setN1] = useState(""); const [n2, setN2] = useState("");
  const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { void supabase.rpc("my_profile").then(({ data }) => setP(data as Profile)); }, []);
  async function savePin() {
    setErr(null); setOk(null);
    if (![o, n1, n2].every((x) => /^\d{4}$/.test(x))) { setErr(s.four); return; }
    if (n1 !== n2) { setErr(s.mismatch); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("pin_change", { p_old: o, p_new: n1 });
    setBusy(false);
    if (error) { setErr(s.net); return; }
    const a = data as { ok: boolean; why?: string; tries_left?: number; minutes?: number };
    if (a.ok) { setOk(s.pinSaved); setO(""); setN1(""); setN2(""); setPinOpen(false); return; }
    setErr(a.why === "wrong_pin" ? s.wrong(a.tries_left ?? 0) : a.why === "locked" ? s.locked(a.minutes ?? 15) : a.why === "easy_pin" ? s.easy : a.why === "same_pin" ? s.same : s.net);
  }
  async function toggleLock(on: boolean) {
    if (!p) return;
    setP({ ...p, lock_off: !on }); onLockOff(!on);
    const { error } = await supabase.rpc("set_my_lock", { p_off: !on });
    if (error) { setP({ ...p }); onLockOff(p.lock_off); setErr(s.net); }
  }
  function signOut() {
    Alert.alert(s.signOutQ, s.signOutSub, [{ text: s.cancel, style: "cancel" }, { text: s.yes, style: "destructive", onPress: onSignOut }]);
  }
  const box = { height: 50, borderRadius: 12, borderWidth: 1, borderColor: c.borderTeal, backgroundColor: c.white, paddingHorizontal: 14, fontSize: 20, letterSpacing: 8, color: c.ink, fontFamily: font("en", 800), outlineWidth: 0 } as const;
  const field = (k: string, v: string) => (
    <View key={k} style={{ paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.hairline }}>
      <Text style={{ fontSize: 11, letterSpacing: lang === "hi" ? 0 : 0.6, color: c.muted, fontFamily: font(lang, 800) }}>{k}</Text>
      <Text style={{ fontSize: 15, color: c.ink, marginTop: 3, fontFamily: font(lang, 700) }}>{v}</Text>
    </View>
  );
  const initials = (p?.name ?? "").split(" ").filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <PageScroll top={<BackHeader label={s.more} title={s.profile} onBack={onBack} lang={lang}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: "#F6EDD9", alignItems: "center", justifyContent: "center" }}><Text allowFontScaling={false} style={{ fontSize: 17, color: c.teal, fontFamily: font("en", 900) }}>{initials}</Text></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 16, lineHeight: 23, color: c.white, fontFamily: font(lang, 800) }}>{p?.name ?? " "}</Text>
            <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 13, lineHeight: 19, color: c.tealPale, fontFamily: font(lang) }}>{p ? `${s.role[p.role]} · ${p.shop}` : " "}</Text>
          </View>
        </View>
      </BackHeader>} style={{ flex: 1, backgroundColor: c.page }} keyboardShouldPersistTaps="handled">
      {!p ? <Loading /> : <>
        <Card style={{ paddingTop: 0 }}>
          <View style={{ marginTop: -1 }}>{field(s.mobile, p.mobile.replace(/^(\d{5})(\d{5})$/, "$1 $2"))}</View>
          {field(s.shop, p.shop)}
          {p.company ? field(s.company, p.company) : null}
        </Card>
        <Card>
          <Pressable onPress={() => { setPinOpen(!pinOpen); setErr(null); setOk(null); }} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 14 }}>
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.tealSoft, alignItems: "center", justifyContent: "center" }}><IconLock color={c.teal} size={20} /></View>
            <View style={{ flex: 1 }}><Text style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 700) }}>{s.changePin}</Text><Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.changePinSub}</Text></View>
            <View style={{ transform: [{ rotate: pinOpen ? "90deg" : "0deg" }] }}><IconChevron color={c.muted} size={18} /></View>
          </Pressable>
          {pinOpen ? (
            <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>
              {([[s.oldPin, o, setO], [s.newPin, n1, setN1], [s.again, n2, setN2]] as [string, string, (v: string) => void][]).map(([l, v, set]) => (
                <View key={l}>
                  <Text style={{ fontSize: 13, color: c.muted, marginBottom: 4, fontFamily: font(lang, 700) }}>{l}</Text>
                  <TextInput value={v} onChangeText={(x) => set(x.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" secureTextEntry maxLength={4} style={box} />
                </View>
              ))}
              <ErrorLine text={err} lang={lang} />
              <Btn text={s.savePin} onPress={savePin} busy={busy} lang={lang} style={{ marginTop: 6 }} />
            </View>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.hairline }}>
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.tealSoft, alignItems: "center", justifyContent: "center" }}><IconLock color={c.teal} size={20} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 700) }}>{s.autoLock}</Text>
              <Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{p.role === "owner" ? (p.lock_off ? s.autoLockOff : s.autoLockOn) : s.autoLockStaff}</Text>
            </View>
            <Switch value={!p.lock_off} disabled={p.role !== "owner"} onValueChange={toggleLock} trackColor={{ true: c.teal, false: c.border }} thumbColor={c.white} />
          </View>
          <Pressable onPress={onWhatsNew} style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.hairline }}>
            <View style={{ flex: 1 }}><Text style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 700) }}>{s.version(VERSION)}</Text><Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.whatsNew}</Text></View>
            <IconChevron color={c.muted} size={18} />
          </Pressable>
        </Card>
        {ok ? <View style={{ marginHorizontal: 16, marginTop: 12, backgroundColor: c.tealSoft, borderRadius: 12, padding: 12 }}><Text style={{ color: c.teal, fontSize: 14, fontFamily: font(lang, 700) }}>{ok}</Text></View> : null}
        {!pinOpen && err ? <View style={{ marginHorizontal: 16 }}><ErrorLine text={err} lang={lang} /></View> : null}
        <Pressable onPress={signOut} style={({ pressed }) => ({ marginHorizontal: 16, marginTop: 16, height: 50, borderRadius: 14, borderWidth: 1.5, borderColor: c.warn, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.warnSoft : "transparent" })}>
          <Text style={{ color: c.warn, fontSize: 15, fontFamily: font(lang, 800) }}>{s.signOut}</Text>
        </Pressable>
      </>}
    </PageScroll>
  );
}

type CatalogPack = { code: string; name: string; tagline: string | null; blurb: string | null; price: number | null; on: boolean; requested: boolean };

export function PacksPage({ lang, onBack }: { lang: Lang; onBack: () => void }) {
  const s = T[lang];
  const [cat, setCat] = useState<CatalogPack[] | null>(null);
  const [plan, setPlan] = useState<{ renews_on: string | null; trial_ends: string | null; status: string } | null>(null);
  const [note, setNote] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    const { data, error } = await supabase.rpc("team_overview");
    if (error) { setErr(s.ownerOnly); setCat([]); return; }
    setCat((data.catalog ?? []) as CatalogPack[]); setPlan(data.plan);
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function ask(code: string) {
    const { data, error } = await supabase.rpc("team_request_pack", { p_pack: code });
    if (error || !data?.ok) { setErr(s.net); return; }
    setNote(s.asked); void load();
  }
  const sub = plan?.renews_on ? s.renews(day(plan.renews_on, true)) : plan?.status === "trial" && plan.trial_ends ? s.trial(day(plan.trial_ends, true)) : s.notSet;
  return (
    <PageScroll top={<BackHeader label={s.more} title={s.packs} sub={`${sub} · ${s.gst}`} onBack={onBack} lang={lang} />} style={{ flex: 1, backgroundColor: c.page }}>
      {note ? <View style={{ marginHorizontal: 16, marginTop: 12, backgroundColor: c.tealSoft, borderRadius: 12, padding: 12 }}><Text style={{ color: c.teal, fontSize: 14, fontFamily: font(lang, 700) }}>{note}</Text></View> : null}
      {err ? <View style={{ marginHorizontal: 16 }}><ErrorLine text={err} lang={lang} /></View> : null}
      {cat === null ? <Loading /> : cat.map((k, i) => (
        <View key={k.code} style={{ marginHorizontal: 16, marginTop: 10, backgroundColor: c.white, borderWidth: 1, borderColor: k.on ? c.borderTeal : c.border, borderRadius: 16, padding: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 32 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, color: c.ink, fontFamily: font("en", 800) }}>{lang === "hi" ? PACK_HI[k.code]?.[0] ?? k.name : k.name}</Text>
              {k.tagline ? <Text style={{ fontSize: 13, color: c.teal, marginTop: 1, fontFamily: font(lang, 700) }}>{lang === "hi" ? PACK_HI[k.code]?.[1] ?? k.tagline : k.tagline}</Text> : null}
            </View>
            {k.on ? <View style={{ backgroundColor: c.tealSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ fontSize: 12, color: c.teal, fontFamily: font(lang, 800) }}>{s.active}</Text></View>
              : k.requested ? <View style={{ backgroundColor: c.orangeSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ fontSize: 12, color: c.deepOrange, fontFamily: font(lang, 800) }}>{s.requested}</Text></View>
              : <Pressable onPress={() => void ask(k.code)} style={({ pressed }) => ({ backgroundColor: c.deepOrange, borderRadius: 10, paddingHorizontal: 14, height: 34, justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
                  <Text style={{ fontSize: 13, color: c.white, fontFamily: font(lang, 800) }}>{s.request}</Text></Pressable>}
          </View>
          <Text style={{ fontSize: 13, color: c.muted, marginTop: 8, lineHeight: 19, fontFamily: font(lang) }}>{lang === "hi" ? BLURB_HI[k.code] ?? k.blurb : k.blurb}</Text>
          {k.price ? <Text style={{ fontSize: 14, color: c.ink, marginTop: 10, fontFamily: font("en", 800) }}>{i > 0 ? s.plus : ""}₹{Number(k.price).toLocaleString("en-IN")} {s.perYear}</Text> : null}
        </View>
      ))}
    </PageScroll>
  );
}

export function WhatsNew({ lang, onBack }: { lang: Lang; onBack: () => void }) {
  const s = T[lang];
  return (
    <PageScroll top={<BackHeader label={s.more} title={s.whatsNew} sub={s.version(VERSION)} onBack={onBack} lang={lang} />} style={{ flex: 1, backgroundColor: c.page }}>
      {CHANGES.map((ch) => (
        <Card key={ch.v}>
          <CardHead title={s.version(ch.v)} right={day(ch.date, true)} lang={lang} />
          <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 8 }}>
            {(lang === "hi" ? ch.hi : ch.en).map((line, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.orange, marginTop: 7 }} />
                <Text style={{ flex: 1, fontSize: 14, color: c.ink, lineHeight: 20, fontFamily: font(lang) }}>{line}</Text>
              </View>
            ))}
          </View>
        </Card>
      ))}
    </PageScroll>
  );
}
