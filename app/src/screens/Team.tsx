// More · O Team and packs · P Add a user · person sheet (packs, new PIN, switch off). Owner only.
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Pressable, Text, TextInput, View } from "react-native";
import { supabase } from "../api";
import { Avatar, Card, CardHead, Chip, Header, Row, PageScroll } from "../blocks";
import { IconBack, IconChevron, IconLock, IconTeam } from "../icons";
import { t } from "../strings";
import { c, font, type Lang } from "../theme";
import { ErrorLine, MainButton } from "../ui";
import { Slide, useBack } from "../nav";

type Pack = { code: string; name: string; users: string[] };
type User = { id: string; name: string; mobile: string; role: "owner" | "staff"; active: boolean; has_own_pin: boolean; pin_asked: boolean; packs: string[] };
type Overview = { plan: { name: string | null; renews_on: string | null; trial_ends?: string | null; status?: string; user_limit: number } | null; packs: Pack[]; users: User[] };

const PACK_HI: Record<string, string> = { base: "Essentials", garment: "गारमेंट", barcode: "बारकोड", billing: "बिलिंग", collections: "पेमेंट फॉलो-अप", whatsapp: "WhatsApp", sales: "कोटेशन", owner_control: "मालिक कंट्रोल", warehouse: "वेयरहाउस", accounts_gst: "खाते और GST", leads: "लीड्स", portal: "ग्राहक पोर्टल", dms: "DMS", nexus: "असिस्टेंट", stock_tools: "स्टॉक टूल्स" };
const packName = (p: { code: string; name: string }, lang: Lang) => (lang === "hi" ? PACK_HI[p.code] ?? p.name : p.name);
const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—");

// Every screen with a back arrow also answers the phone's back button the same way (one step back).
export function BackHeader({ label, title, sub, onBack, lang, right }: { label: string; title: string; sub?: string; onBack?: () => void; lang: Lang; right?: React.ReactNode }) {
  useBack(!!onBack, () => onBack?.());
  return (
    <View style={{ backgroundColor: c.teal, padding: 16, paddingBottom: 18 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {onBack ? <Pressable accessibilityLabel="Back" onPress={onBack} hitSlop={8} style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.onTeal, alignItems: "center", justifyContent: "center" }}><IconBack /></Pressable> : null}
        <Text style={{ flex: 1, fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.orangeOnTeal, fontFamily: font(lang, 800) }}>{label}</Text>
        {right}
      </View>
      <Text style={{ fontSize: 22, color: c.white, marginTop: 10, fontFamily: font(lang, 900) }}>{title}</Text>
      {sub ? <Text style={{ fontSize: 13, color: c.tealPale, marginTop: 4, fontFamily: font(lang) }}>{sub}</Text> : null}
    </View>
  );
}

function PinCard({ name, pin, lang, onDone }: { name: string; pin: string; lang: Lang; onDone: () => void }) {
  const s = t(lang);
  return (
    <View style={{ flex: 1, backgroundColor: c.page, padding: 16, justifyContent: "center" }}>
      <View style={{ backgroundColor: c.white, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 20, alignItems: "center" }}>
        <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang, 700) }}>{s.newPinFor(name)}</Text>
        <Text selectable accessibilityLabel={`Starting PIN ${pin.split("").join(" ")}`} style={{ fontSize: 44, letterSpacing: 12, color: c.teal, marginVertical: 12, fontFamily: font("en", 900) }}>{pin}</Text>
        <Text style={{ fontSize: 14, color: c.ink, textAlign: "center", lineHeight: 20, fontFamily: font(lang) }}>{s.tellIt(name)}</Text>
      </View>
      <MainButton text={s.done} onPress={onDone} lang={lang} style={{ marginTop: 16 }} />
    </View>
  );
}

function Check({ on, label, sub, onPress, lang, locked }: { on: boolean; label: string; sub?: string; onPress?: () => void; lang: Lang; locked?: boolean }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: locked }} disabled={locked} onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.hairline }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: on ? c.teal : "transparent", borderWidth: on ? 0 : 2, borderColor: c.borderTeal, alignItems: "center", justifyContent: "center" }}>
        {on ? <Text style={{ color: c.white, fontSize: 13, fontFamily: font("en", 900) }}>✓</Text> : null}
      </View>
      <Text style={{ flex: 1, fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{label}</Text>
      {sub ? <Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{sub}</Text> : null}
    </Pressable>
  );
}

type View_ = { k: "team" } | { k: "add" } | { k: "person"; id: string } | { k: "pin"; name: string; pin: string };

export function TeamFlow({ lang, onBack }: { lang: Lang; onBack: () => void }) {
  const s = t(lang);
  const [v, setV] = useState<View_>({ k: "team" });
  const [ov, setOv] = useState<Overview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("team_overview");
    if (error) setErr(s.network); else { setOv(data as Overview); setErr(null); }
  }, [s.network]);
  useEffect(() => { void load(); }, [load]);

  if (!ov) return <View style={{ flex: 1, backgroundColor: c.page, alignItems: "center", justifyContent: "center" }}>{err ? <ErrorLine text={err} lang={lang} /> : <ActivityIndicator color={c.teal} />}</View>;
  if (v.k === "pin") return <PinCard name={v.name} pin={v.pin} lang={lang} onDone={() => { setV({ k: "team" }); void load(); }} />;
  if (v.k === "add") return <AddUser ov={ov} lang={lang} onBack={() => setV({ k: "team" })} onAdded={(name, pin) => setV({ k: "pin", name, pin })} />;
  if (v.k === "person") {
    const u = ov.users.find((x) => x.id === v.id);
    if (!u) { setV({ k: "team" }); return null; }
    return <Person u={u} ov={ov} lang={lang} onBack={() => { setV({ k: "team" }); void load(); }} onPin={(pin) => setV({ k: "pin", name: u.name, pin })} />;
  }

  const active = ov.users.filter((u) => u.active).length;
  const owner = ov.users.find((u) => u.role === "owner");
  const asking = ov.users.filter((u) => u.pin_asked && u.role === "staff");
  const whoUses = (p: Pack) => {
    if (p.code === "base") return s.everyone;
    const others = p.users.filter((id) => id !== owner?.id).length;
    return others === 0 ? s.onlyYou : s.youPlus(others);
  };
  async function quickPin(u: User) {
    const { data, error } = await supabase.rpc("team_new_pin", { p_user: u.id });
    if (error || !data?.ok) { setErr(s.network); return; }
    setV({ k: "pin", name: u.name, pin: data.starting_pin });
  }
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={`${s.more.toUpperCase()} · ${s.team.toUpperCase()}`} title={s.yourPlan} onBack={onBack} lang={lang} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 18, flexDirection: "row", gap: 8, marginTop: -6 }}>
        {[[String(ov.packs.length), s.packsInPlan], [`${active} / ${ov.plan?.user_limit ?? "—"}`, s.users], [ov.plan?.renews_on ? fmtDate(ov.plan.renews_on) : ov.plan?.trial_ends ? fmtDate(ov.plan.trial_ends) : lang === "hi" ? "तय नहीं" : "Not set", ov.plan?.renews_on || !ov.plan?.trial_ends ? s.renews : lang === "hi" ? "ट्रायल तक" : "trial till"]].map(([a, b]) => (
          <View key={b} style={{ flex: 1, backgroundColor: "rgba(255,255,255,0.10)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 12, padding: 10 }}>
            <Text style={{ fontSize: 20, color: c.white, fontFamily: font("en", 900) }}>{a}</Text>
            <Text style={{ fontSize: 11, color: c.tealPale, fontFamily: font(lang) }}>{b}</Text>
          </View>
        ))}
      </View>
      <ErrorLine text={err} lang={lang} />
      {asking.map((u) => (
        <View key={u.id} style={{ marginHorizontal: 16, marginTop: 12, backgroundColor: c.orangeSoft, borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ flex: 1, color: "#8A4708", fontSize: 13, fontFamily: font(lang, 800) }}>{s.askedNewPin(u.name)}</Text>
          <Pressable onPress={() => quickPin(u)} style={{ height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: c.deepOrange, justifyContent: "center" }}>
            <Text style={{ color: c.white, fontSize: 13, fontFamily: font(lang, 800) }}>{s.giveNewPin}</Text>
          </Pressable>
        </View>
      ))}
      <Card>
        <CardHead title={s.packsTitle} lang={lang} />
        <Text style={{ paddingHorizontal: 14, marginTop: -4, marginBottom: 6, fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.packsHelp}</Text>
        {ov.packs.map((p) => <Row key={p.code} lang={lang} title={packName(p, lang)} right={<Text style={{ fontSize: 12, color: c.teal, fontFamily: font(lang, 800) }}>{whoUses(p)}</Text>} />)}
      </Card>
      <Card>
        <CardHead title={s.teamTitle} right={s.addUser} onRight={() => setV({ k: "add" })} lang={lang} />
        {ov.users.map((u) => (
          <Row key={u.id} lang={lang} onPress={u.role === "staff" ? () => setV({ k: "person", id: u.id }) : undefined}
            left={<Avatar name={u.name} tone={u.role === "owner" ? "teal" : "orange"} />}
            title={u.name}
            sub={`${u.mobile} · ${u.role === "owner" ? s.ownerTag : s.packsN(u.packs.length + 1)}${u.active ? (u.has_own_pin ? "" : ` · ${s.noOwnPinYet}`) : ` · ${s.off}`}`}
            right={u.pin_asked ? <Chip text={s.pinAsked} tone="orange" lang={lang} /> : u.role === "staff" ? <IconChevron color={c.muted} size={18} /> : undefined} />
        ))}
      </Card>
    </PageScroll>
  );
}

function AddUser({ ov, lang, onBack, onAdded }: { ov: Overview; lang: Lang; onBack: () => void; onAdded: (name: string, pin: string) => void }) {
  const s = t(lang);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [packs, setPacks] = useState<string[]>([]);
  const [focus, setFocus] = useState<"n" | "m" | null>("n");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const first = name.trim().split(" ")[0] ?? "";
  async function add() {
    if (!name.trim()) { setErr(s.nameNeeded); return; }
    const m = mobile.replace(/\D/g, "").slice(-10);
    if (!/^[6-9][0-9]{9}$/.test(m)) { setErr(s.badMobile); return; }
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc("team_add_user", { p_name: name.trim(), p_mobile: m, p_packs: packs });
    setBusy(false);
    if (error) { setErr(s.network); return; }
    if (!data.ok) { setErr(data.why === "user_limit" ? s.userLimit(data.limit) : data.why === "mobile_taken" ? s.mobileTaken : s.network); return; }
    onAdded(name.trim(), data.starting_pin);
  }
  const box = (on: boolean) => ({ height: 48, borderRadius: 12, borderWidth: on ? 1.5 : 1, borderColor: on ? c.teal : c.borderTeal, backgroundColor: c.white, paddingHorizontal: 14, fontSize: 15, color: c.ink, fontFamily: font(lang, 700), outlineWidth: 0 });
  return (
    <KeyboardAvoidingView behavior="height" style={{ flex: 1, backgroundColor: c.page }}>
      <PageScroll keyboardShouldPersistTaps="handled">
        <BackHeader label={`${s.teamTitle.toUpperCase()} · NEW`} title={s.addUserTitle} sub={s.addUserHelp} onBack={onBack} lang={lang} />
        <View style={{ padding: 16 }}>
          <Text style={{ fontSize: 13, color: c.ink, marginBottom: 6, fontFamily: font(lang, 700) }}>{s.name}</Text>
          <TextInput value={name} onChangeText={setName} autoFocus onFocus={() => setFocus("n")} returnKeyType="next" style={box(focus === "n")} />
          <Text style={{ fontSize: 13, color: c.ink, marginTop: 14, marginBottom: 6, fontFamily: font(lang, 700) }}>{s.mobile}</Text>
          <TextInput value={mobile} onChangeText={setMobile} keyboardType="phone-pad" maxLength={14} onFocus={() => setFocus("m")} style={box(focus === "m")} />
          <Text style={{ fontSize: 13, color: c.ink, marginTop: 18, fontFamily: font(lang, 700) }}>{s.packsFor(first)}</Text>
        </View>
        <View style={{ marginHorizontal: 16, marginTop: -8, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 14, overflow: "hidden" }}>
          <Check on locked label="Essentials" sub={s.always} lang={lang} />
          {ov.packs.map((p) => p.code === "base"
            ? null
            : <Check key={p.code} on={packs.includes(p.code)} label={packName(p, lang)} lang={lang}
                onPress={() => setPacks(packs.includes(p.code) ? packs.filter((x) => x !== p.code) : [...packs, p.code])} />)}
        </View>
        <View style={{ paddingHorizontal: 16 }}>
          <ErrorLine text={err} lang={lang} />
          <MainButton text={s.addBtn(first)} onPress={add} lang={lang} busy={busy} style={{ marginTop: 18 }} />
        </View>
      </PageScroll>
    </KeyboardAvoidingView>
  );
}

function Person({ u, ov, lang, onBack, onPin }: { u: User; ov: Overview; lang: Lang; onBack: () => void; onPin: (pin: string) => void }) {
  const s = t(lang);
  const [packs, setPacks] = useState<string[]>(u.packs);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error } = await supabase.rpc("team_set_packs", { p_user: u.id, p_packs: packs });
    setBusy(false);
    if (error) setErr(s.network); else onBack();
  }
  async function newPin() {
    const { data, error } = await supabase.rpc("team_new_pin", { p_user: u.id });
    if (error || !data?.ok) { setErr(s.network); return; }
    onPin(data.starting_pin);
  }
  async function toggle() {
    const { error } = await supabase.rpc("team_set_active", { p_user: u.id, p_active: !u.active });
    if (error) setErr(s.network); else onBack();
  }
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.teamTitle.toUpperCase()} title={u.name} sub={u.mobile} onBack={onBack} lang={lang} />
      <Card>
        <CardHead title={s.packsFor(u.name.split(" ")[0])} lang={lang} />
        <Check on locked label="Essentials" sub={s.always} lang={lang} />
        {ov.packs.map((p) => p.code === "base"
          ? null
          : <Check key={p.code} on={packs.includes(p.code)} label={packName(p, lang)} lang={lang}
              onPress={() => setPacks(packs.includes(p.code) ? packs.filter((x) => x !== p.code) : [...packs, p.code])} />)}
      </Card>
      <View style={{ paddingHorizontal: 16 }}>
        <ErrorLine text={err} lang={lang} />
        <MainButton text={s.savePacks} onPress={save} lang={lang} busy={busy} style={{ marginTop: 16 }} />
      </View>
      <Card>
        <Row lang={lang} title={s.giveNewPin} onPress={newPin} left={<IconLock color={c.teal} size={20} />} />
        <Row lang={lang} title={u.active ? s.switchOff : s.switchOn} onPress={toggle} left={<IconTeam color={u.active ? c.warn : c.teal} size={20} />} />
      </Card>
    </PageScroll>
  );
}

export function MoreMenu({ isOwner, lang, onTeam, onLock }: { isOwner: boolean; lang: Lang; onTeam: () => void; onLock: () => void }) {
  const s = t(lang);
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={s.more.toUpperCase()} title={s.more} lang={lang} />
      <Card>
        {isOwner ? <Row lang={lang} title={s.team} onPress={onTeam} left={<IconTeam color={c.teal} size={20} />} right={<IconChevron color={c.muted} size={18} />} /> : null}
        <Row lang={lang} title={s.lockApp} onPress={onLock} left={<IconLock color={c.teal} size={20} />} />
      </Card>
    </PageScroll>
  );
}
