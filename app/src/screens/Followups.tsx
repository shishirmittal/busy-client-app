// Follow-ups tab (Collections pack): who to call today, promises, done today → save an outcome.
import React, { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, TextInput, View } from "react-native";
import { supabase } from "../api";
import { Card, CardHead, Chip, Header, PageScroll, Row } from "../blocks";
import { IconChat, IconPhone } from "../icons";
import { Btn, Chips, Empty, Loading, RoundBtn, SearchBox, Seg } from "../kit";
import { useBarSpace } from "../nav";
import { addDays, call, companyId, customerGroups, day, dayOf, daysSince, lakh, phoneOf, rupees, todayIso, whatsapp, words, type Party } from "../shop";
import { c, font, type Lang } from "../theme";
import { ErrorLine } from "../ui";
import { BackHeader } from "./Team";

type Latest = { party_code: number; channel: string; outcome: string | null; remarks: string | null; promised_amount: number | null; promised_date: string | null; next_date: string | null; by_name: string | null; at: string };
type Item = Party & { last: Latest | null };
type Outcome = "spoke" | "no_answer" | "promised" | "paid" | "call_later" | "wrong_number";
type Channel = "call" | "whatsapp" | "visit";

const T = {
  en: {
    label: "FOLLOW-UPS", title: "Payment follow-ups", search: "Search customer", toCall: "To call", promised: "Promised", done: "Done today",
    dueSum: (n: number, a: string) => `${n} customers · ${a} due`, never: "No follow-up yet", missed: "Promise missed", promise: "Promised",
    by: "by", noneCall: "Nobody left to call today", noneCallSub: "Customers come back here on their next follow-up date.", nonePromise: "No promises waiting",
    noneDone: "No calls saved today yet", noPack: "Follow-ups are not in your packs", noPackSub: "Ask your owner to give you the Collections pack.",
    sheet: "FOLLOW-UP", owes: "Owes", how: "How", what: "What happened", amount: "Amount promised (₹)", payBy: "Pay by", next: "Next follow-up",
    remarks: "Remarks (optional)", save: "Save follow-up", saved: "Saved", history: "Earlier follow-ups", noHistory: "Nothing saved yet",
    ch: { call: "Call", whatsapp: "WhatsApp", visit: "Visit" } as Record<Channel, string>,
    out: { spoke: "Spoke", no_answer: "Not picked up", promised: "Promised to pay", paid: "Says paid", call_later: "Call later", wrong_number: "Wrong number" } as Record<Outcome, string>,
    when: { "0": "Today", "1": "Tomorrow", "3": "3 days", "7": "1 week", "14": "2 weeks" } as Record<string, string>,
    pickOutcome: "Pick what happened.", needAmount: "Enter the amount they promised.", net: "Couldn't save. Check the internet and try again.",
    callBtn: "Call", waBtn: "WhatsApp", waText: (n: string, a: string) => `Dear ${n},\nYour balance with us is ${a}. Kindly arrange payment at the earliest.\nThank you.`,
    days: (n: number) => `${n} days`, lastEntry: "Last entry",
  },
  hi: {
    label: "फॉलो-अप", title: "पेमेंट फॉलो-अप", search: "ग्राहक खोजें", toCall: "कॉल करनी", promised: "वादे", done: "आज हो गए",
    dueSum: (n: number, a: string) => `${n} ग्राहक · ${a} बाकी`, never: "अभी कोई फॉलो-अप नहीं", missed: "वादा टूटा", promise: "वादा",
    by: "द्वारा", noneCall: "आज कॉल के लिए कोई नहीं बचा", noneCallSub: "अगली तारीख आने पर ग्राहक यहाँ फिर दिखेंगे।", nonePromise: "कोई वादा बाकी नहीं",
    noneDone: "आज अभी कोई कॉल सेव नहीं", noPack: "फॉलो-अप आपके पैक में नहीं", noPackSub: "मालिक से वसूली पैक माँगें।",
    sheet: "फॉलो-अप", owes: "बाकी", how: "कैसे", what: "क्या हुआ", amount: "वादे की रकम (₹)", payBy: "कब तक", next: "अगला फॉलो-अप",
    remarks: "टिप्पणी (चाहें तो)", save: "फॉलो-अप सेव करें", saved: "सेव हो गया", history: "पिछले फॉलो-अप", noHistory: "अभी कुछ सेव नहीं",
    ch: { call: "कॉल", whatsapp: "WhatsApp", visit: "मिलने गए" } as Record<Channel, string>,
    out: { spoke: "बात हुई", no_answer: "फ़ोन नहीं उठाया", promised: "भुगतान का वादा", paid: "कहते हैं दे दिया", call_later: "बाद में कॉल", wrong_number: "गलत नंबर" } as Record<Outcome, string>,
    when: { "0": "आज", "1": "कल", "3": "3 दिन", "7": "1 हफ़्ता", "14": "2 हफ़्ते" } as Record<string, string>,
    pickOutcome: "क्या हुआ, चुनें।", needAmount: "वादे की रकम डालें।", net: "सेव नहीं हुआ। इंटरनेट देखें और फिर कोशिश करें।",
    callBtn: "कॉल", waBtn: "WhatsApp", waText: (n: string, a: string) => `नमस्ते ${n},\nआपका बकाया ${a} है। कृपया जल्दी भुगतान करें।\nधन्यवाद।`,
    days: (n: number) => `${n} दिन`, lastEntry: "आख़िरी एंट्री",
  },
};
const NEXT_DEFAULT: Record<Outcome, string> = { spoke: "7", no_answer: "1", promised: "1", paid: "3", call_later: "1", wrong_number: "7" };

function bucket(i: Item, today: string): "call" | "promise" | "done" {
  const l = i.last;
  if (!l) return "call";
  if (l.at.slice(0, 10) === today || new Date(l.at).toDateString() === new Date().toDateString()) return "done";
  if (l.outcome === "promised" && l.promised_date && l.promised_date > today) return "promise";
  if (l.next_date && l.next_date > today) return "promise";
  return "call";
}

export function FollowupsFlow({ lang, userName, open, onOpenCustomer, allowed }: { lang: Lang; userName: string; open?: { party: Party; n: number } | null; onOpenCustomer: (code: number) => void; allowed: boolean }) {
  const [sel, setSel] = useState<Party | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { if (open) setSel(open.party); }, [open]);
  if (!allowed) return <View style={{ flex: 1, backgroundColor: c.page }}><Header label={T[lang].label} title={T[lang].title} lang={lang} /><Empty title={T[lang].noPack} sub={T[lang].noPackSub} lang={lang} /></View>;
  if (sel) return <OutcomeSheet party={sel} lang={lang} userName={userName} onBack={() => setSel(null)} onSaved={() => { setSel(null); setTick((x) => x + 1); }} onOpenCustomer={onOpenCustomer} />;
  return <DueList lang={lang} tick={tick} onPick={setSel} />;
}

function DueList({ lang, tick, onPick }: { lang: Lang; tick: number; onPick: (p: Party) => void }) {
  const s = T[lang]; const pb = useBarSpace(); const today = todayIso();
  const [items, setItems] = useState<Item[] | null>(null); const [noPack, setNoPack] = useState(false);
  const [tab, setTab] = useState<"call" | "promise" | "done">("call"); const [q, setQ] = useState(""); const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const cid = await companyId();
    if (!cid) { setItems([]); return; }
    const groups = await customerGroups();
    const [d, f] = await Promise.all([
      supabase.from("busy_dues").select("code,name,group_name,mobile,whatsapp,station,balance,last_date").in("group_name", groups).gt("balance", 0.99).order("balance", { ascending: false }).limit(1000),
      supabase.from("followup_latest").select("party_code,channel,outcome,remarks,promised_amount,promised_date,next_date,by_name,at").eq("company_id", cid).limit(5000),
    ]);
    setNoPack(!!f.error);
    const m = new Map<number, Latest>(((f.data ?? []) as Latest[]).map((x) => [x.party_code, x]));
    setItems(((d.data ?? []) as Party[]).map((p) => ({ ...p, last: m.get(p.code) ?? null })));
  }, []);
  useEffect(() => { void load(); }, [load, tick]);

  if (items === null) return <View style={{ flex: 1, backgroundColor: c.page }}><Header label={s.label} title={s.title} lang={lang} /><Loading /></View>;
  const by = { call: [] as Item[], promise: [] as Item[], done: [] as Item[] };
  items.forEach((i) => by[bucket(i, today)].push(i));
  by.promise.sort((a, b) => (a.last?.promised_date ?? a.last?.next_date ?? "").localeCompare(b.last?.promised_date ?? b.last?.next_date ?? ""));
  by.done.sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? ""));
  const ws = words(q.toLowerCase());
  const list = by[tab].filter((i) => ws.every((w) => `${i.name} ${i.station ?? ""} ${i.mobile ?? ""}`.toLowerCase().includes(w)));
  const sum = by.call.reduce((a, i) => a + Number(i.balance), 0);
  const empty = { call: [s.noneCall, s.noneCallSub], promise: [s.nonePromise, ""], done: [s.noneDone, ""] }[tab];
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={s.label} title={s.title} sub={s.dueSum(by.call.length, lakh(sum))} lang={lang}>
        <SearchBox value={q} onChange={setQ} placeholder={s.search} lang={lang} />
        <Seg items={[["call", `${s.toCall} ${by.call.length}`], ["promise", `${s.promised} ${by.promise.length}`], ["done", `${s.done} ${by.done.length}`]]} value={tab} onChange={setTab} lang={lang} />
      </Header>
      {noPack ? <Empty title={s.noPack} sub={s.noPackSub} lang={lang} /> : (
        <FlatList data={list} keyExtractor={(i) => String(i.code)} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />}
          contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
          ListEmptyComponent={<Empty title={empty[0]} sub={empty[1] || undefined} lang={lang} />}
          renderItem={({ item: i }) => <DueRow i={i} lang={lang} today={today} onPress={() => onPick(i)} />} />
      )}
    </View>
  );
}

function DueRow({ i, lang, today, onPress }: { i: Item; lang: Lang; today: string; onPress: () => void }) {
  const s = T[lang]; const phone = phoneOf(i); const l = i.last;
  const old = daysSince(i.last_date);
  let tag: React.ReactNode = <Chip text={s.never} tone="grey" lang={lang} />; let sub = i.station ?? "";
  if (l) {
    const missed = l.outcome === "promised" && l.promised_date && l.promised_date <= today;
    if (missed) tag = <Chip text={`${s.missed} · ${day(l.promised_date)}`} tone="warn" lang={lang} />;
    else if (l.outcome === "promised" && l.promised_date) tag = <Chip text={`${s.promise} ${l.promised_amount ? lakh(l.promised_amount) : ""} · ${day(l.promised_date)}`} tone="teal" lang={lang} />;
    else tag = <Chip text={T[lang].out[(l.outcome ?? "spoke") as Outcome] ?? l.channel} tone="grey" lang={lang} />;
    sub = `${dayOf(l.at)}${l.by_name ? " · " + l.by_name : ""}`;
  }
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ marginHorizontal: 16, marginBottom: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.page : c.white, gap: 8 })}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{i.name}</Text>
          {i.station || phone ? <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>{[i.station, phone].filter(Boolean).join(" · ")}</Text> : null}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ fontSize: 16, color: c.ink, fontFamily: font("en", 900) }}>{rupees(i.balance)}</Text>
          {old != null ? <Text style={{ fontSize: 11, color: old > 60 ? c.warn : c.muted, fontFamily: font(lang, 700) }}>{s.lastEntry} {day(i.last_date)}</Text> : null}
        </View>
        {phone ? <RoundBtn label={s.callBtn} icon={<IconPhone size={18} />} onPress={() => { void call(phone); onPress(); }} /> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {tag}<Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{l ? sub : ""}</Text>
      </View>
      {l?.remarks ? <Text numberOfLines={2} style={{ fontSize: 12, color: c.ink, fontFamily: font(lang) }}>“{l.remarks}”</Text> : null}
    </Pressable>
  );
}

type Hist = { id: string; channel: string; outcome: string | null; remarks: string | null; promised_amount: number | null; promised_date: string | null; next_date: string | null; by_name: string | null; at: string };

function OutcomeSheet({ party, lang, userName, onBack, onSaved, onOpenCustomer }: { party: Party; lang: Lang; userName: string; onBack: () => void; onSaved: () => void; onOpenCustomer: (code: number) => void }) {
  const s = T[lang]; const phone = phoneOf(party);
  const [ch, setCh] = useState<Channel>("call"); const [out, setOut] = useState<Outcome | null>(null);
  const [amt, setAmt] = useState(""); const [payBy, setPayBy] = useState<string>("3"); const [next, setNext] = useState<string>("7");
  const [rem, setRem] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [hist, setHist] = useState<Hist[] | null>(null);
  useEffect(() => {
    void supabase.from("followups").select("id,channel,outcome,remarks,promised_amount,promised_date,next_date,by_name,at").eq("party_code", party.code).order("at", { ascending: false }).limit(10)
      .then(({ data }) => setHist((data ?? []) as Hist[]));
  }, [party.code]);
  function pick(o: Outcome) { setOut(o); setNext(NEXT_DEFAULT[o]); setErr(null); }
  async function save() {
    if (!out) { setErr(s.pickOutcome); return; }
    const amount = Number(amt.replace(/[^\d.]/g, ""));
    if (out === "promised" && !(amount > 0)) { setErr(s.needAmount); return; }
    setBusy(true); setErr(null);
    const cid = await companyId();
    const promisedDate = out === "promised" ? addDays(Number(payBy)) : null;
    const { error } = await supabase.from("followups").insert({
      company_id: cid, party_code: party.code, channel: ch, outcome: out, remarks: rem.trim() || null,
      promised_amount: out === "promised" ? amount : null, promised_date: promisedDate,
      next_date: out === "promised" ? addDays(Number(payBy) + 1) : addDays(Number(next)), by_name: userName,
    });
    setBusy(false);
    if (error) { setErr(s.net); return; }
    onSaved();
  }
  const whenItems = (keys: string[]) => keys.map((k) => [k, s.when[k]] as [string, string]);
  const label = (t: string) => <Text style={{ fontSize: 13, color: c.muted, marginTop: 16, marginBottom: 8, fontFamily: font(lang, 800) }}>{t}</Text>;
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }} keyboardShouldPersistTaps="handled">
      <BackHeader label={s.sheet} title={party.name} sub={[party.station, phone].filter(Boolean).join(" · ") || undefined} onBack={onBack} lang={lang} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 18, marginTop: -6 }}>
        <Pressable onPress={() => onOpenCustomer(party.code)}>
          <Text style={{ fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.tealTint, fontFamily: font(lang, 800) }}>{s.owes.toUpperCase()}</Text>
          <Text style={{ fontSize: 30, color: c.white, fontFamily: font("en", 900) }}>{rupees(party.balance)}</Text>
        </Pressable>
        {phone ? (
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            <Btn tone="onTeal" text={s.callBtn} icon={<IconPhone size={18} />} onPress={() => { setCh("call"); void call(phone); }} lang={lang} style={{ flex: 1 }} />
            <Btn tone="onTeal" text={s.waBtn} icon={<IconChat size={18} />} onPress={() => { setCh("whatsapp"); void whatsapp(phone, s.waText(party.name, rupees(party.balance))); }} lang={lang} style={{ flex: 1 }} />
          </View>
        ) : null}
      </View>
      <View style={{ marginHorizontal: 16 }}>
        {label(s.how)}
        <Chips items={(["call", "whatsapp", "visit"] as Channel[]).map((k) => [k, s.ch[k]])} value={ch} onChange={setCh} lang={lang} />
        {label(s.what)}
        <Chips items={(Object.keys(s.out) as Outcome[]).map((k) => [k, s.out[k]])} value={out} onChange={pick} lang={lang} />
        {out === "promised" ? (
          <>
            {label(s.amount)}
            <TextInput value={amt} onChangeText={setAmt} keyboardType="numeric" placeholder={String(Math.round(party.balance))} placeholderTextColor={c.muted}
              style={{ height: 50, borderRadius: 12, borderWidth: 1, borderColor: c.borderTeal, backgroundColor: c.white, paddingHorizontal: 14, fontSize: 18, color: c.ink, fontFamily: font("en", 800), outlineWidth: 0 }} />
            {label(s.payBy)}
            <Chips items={whenItems(["0", "1", "3", "7", "14"])} value={payBy} onChange={setPayBy} lang={lang} />
          </>
        ) : out ? (
          <>{label(s.next)}<Chips items={whenItems(["1", "3", "7", "14"])} value={next} onChange={setNext} lang={lang} /></>
        ) : null}
        {label(s.remarks)}
        <TextInput value={rem} onChangeText={setRem} multiline placeholderTextColor={c.muted}
          style={{ minHeight: 70, borderRadius: 12, borderWidth: 1, borderColor: c.borderTeal, backgroundColor: c.white, padding: 12, fontSize: 15, color: c.ink, fontFamily: font(lang), textAlignVertical: "top", outlineWidth: 0 }} />
        <ErrorLine text={err} lang={lang} />
        <Btn text={s.save} onPress={save} busy={busy} lang={lang} style={{ marginTop: 14 }} />
      </View>
      <Card style={{ marginTop: 18 }}>
        <CardHead title={s.history} lang={lang} />
        {hist === null ? <Loading /> : hist.length === 0 ? <Text style={{ paddingHorizontal: 14, paddingBottom: 14, color: c.muted, fontFamily: font(lang) }}>{s.noHistory}</Text>
          : hist.map((h) => (
            <Row key={h.id} lang={lang} title={`${s.out[(h.outcome ?? "spoke") as Outcome] ?? h.outcome ?? ""}${h.promised_amount ? " · " + rupees(h.promised_amount) + " · " + day(h.promised_date) : ""}`}
              tag={<Chip text={s.ch[h.channel as Channel] ?? h.channel} tone="grey" lang={lang} />}
              sub={`${dayOf(h.at)}${h.by_name ? " · " + h.by_name : ""}${h.remarks ? " · " + h.remarks : ""}`} />
          ))}
      </Card>
    </PageScroll>
  );
}
