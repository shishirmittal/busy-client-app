// Follow-ups (Payment follow-ups, part of Essentials) at JCM HQ level:
//  · Today's follow-ups — Due / Promised / Done, Mine or everyone, age filter, search, Call · WhatsApp · Not picked up.
//  · Payment follow-ups — everyone who owes, account group by group.
//  · Follow-up remarks — notes the team left, to act on / handled.
//  · Assign — the owner gives account groups or single customers to staff.
// One server list (fu_list) feeds every screen; the rest rule is the same everywhere.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../api";
import { Card, CardHead, Chip, PageScroll, Row } from "../blocks";
import { IconChat, IconChevron, IconPhone, IconX } from "../icons";
import { Btn, Chips, Empty, Loading, SearchBox, Seg } from "../kit";
import { PageStack, useBack, useBarSpace } from "../nav";
import { addDays, call, companyId, day, dayOf, keeper, lakh, lastSeen, phoneOf, rupees, todayIso, whatsapp, words, type Party } from "../shop";
import { c, font, type Lang } from "../theme";
import { ErrorLine } from "../ui";
import { BackHeader } from "./Team";

export type FuView = "today" | "all" | "remarks" | "assign";
type Last = { channel: string; outcome: string | null; remarks: string | null; promised_amount: number | null; promised_date: string | null; next_date: string | null; by_name: string | null; at: string };
export type FuItem = Party & {
  oldest: string | null; from_last_year: boolean; o20: number; o40: number; o60: number;
  buckets: { d0: number; d31: number; d61: number; d91: number }; owner_id: string | null; owner_name: string | null;
  last: Last | null; last_call: string | null; last_call_channel: string | null; last_wa: string | null; rest_days: number;
};
type Outcome = "spoke" | "no_answer" | "promised" | "paid" | "call_later" | "wrong_number";
type Channel = "call" | "whatsapp" | "visit";
type Age = "0" | "20" | "40" | "60";

const T = {
  en: {
    label: "FOLLOW-UPS", today: "Today's follow-ups", all: "Payment follow-ups", remarks: "Follow-up remarks", assign: "Assign customers",
    search: "Search customer, town or mobile", due: "Due", promised: "Promised", done: "Done", filters: "Filters", who: "Whose list", mine: "Mine", everyone: "Everyone",
    age: "Due for", ageAll: "Any age", over: (n: string) => `Over ${n} days`, group: "Account group", allGroups: "All groups", clear: "Clear filters", apply: "Show",
    daysOld: (n: number) => `${n} days old`, lastYear: "from last year", never: "No follow-up yet", lastFu: (d: string, how: string, by: string) => `Last: ${d} · ${how}${by ? " · " + by : ""}`,
    promise: (a: string, d: string) => `Promised ${a} by ${d}`, promiseCall: (d: string) => `Call back ${d}`, missed: (d: string) => `Promise missed · ${d}`, dueToday: "Promise due today",
    resting: (d: string) => `Resting till ${d} — called recently`, waitTill: (d: string) => `Next follow-up ${d}`, notPicked: (d: string) => `Not picked up · ${d}`,
    callBtn: "Call", waBtn: "WhatsApp", noAns: "Not picked", more: "More", noteIt: "Note what happened", savedNoAns: "Saved: not picked up — back tomorrow",
    noneDue: "Nobody left to call", noneDueSub: "Customers come back here on their next follow-up date, when a promise is due, or when their rest days are over.",
    nonePromised: "No promises waiting", noneDone: "No follow-ups saved today yet", noneMine: "Nothing given to you yet", noneMineSub: "The owner gives account groups or customers to you. Pick Everyone in Filters to see all.",
    noPack: "Follow-ups are not in your packs", noPackSub: "Ask your owner to give you Payment follow-ups.",
    groups: (n: number) => `${n} ${n === 1 ? "group" : "groups"}`, allN: "All", parties: (n: number, a: string) => `${n} customers · ${a}`, over20: (a: string) => `${a} over 20 days`, owner: (n: string) => `With ${n}`, nobody: "Not given to anyone",
    sheet: "FOLLOW-UP", owes: "Owes", how: "How", what: "What happened", amount: "Amount promised (₹)", payBy: "Pay by", next: "Next follow-up",
    rem: "Remarks (optional)", save: "Save follow-up", history: "Earlier follow-ups", noHistory: "Nothing saved yet", giveTo: "Give this customer to", groupOf: (g: string) => `Group: ${g}`,
    ch: { call: "Call", whatsapp: "WhatsApp", visit: "Visit" } as Record<Channel, string>,
    out: { spoke: "Spoke", no_answer: "Not picked up", promised: "Promised to pay", paid: "Says paid", call_later: "Call later", wrong_number: "Wrong number" } as Record<Outcome, string>,
    when: { "0": "Today", "1": "Tomorrow", "3": "3 days", "7": "1 week", "14": "2 weeks" } as Record<string, string>,
    pickOutcome: "Pick what happened.", needAmount: "Enter the amount they promised.", net: "Couldn't save. Check the internet and try again.",
    waText: (n: string, a: string) => `Dear ${n},\nYour balance with us is ${a}. Kindly arrange payment at the earliest.\nThank you.`,
    toAct: "To act on", handled: "Handled", allR: "All", noneR: "No remarks to act on", noneRSub: "Notes the team writes on a follow-up come here for the owner.",
    markHandled: "Mark handled", note: "What did you do? (optional)", handledBy: (n: string, d: string) => `Handled by ${n} · ${d}`, dueNow: (a: string) => `Due now ${a}`,
    assignHelp: "Give a whole account group to one person. A customer given on their own overrides the group.", single: "Customers given on their own", pick: "Give to", nobodyPick: "Nobody (remove)",
    ownerOnly: "Only the owner can give customers to staff.",
  },
  hi: {
    label: "फॉलो-अप", today: "आज के फॉलो-अप", all: "पेमेंट फॉलो-अप", remarks: "फॉलो-अप टिप्पणियाँ", assign: "ग्राहक सौंपें",
    search: "ग्राहक, शहर या मोबाइल खोजें", due: "बाकी", promised: "वादे", done: "हो गए", filters: "फ़िल्टर", who: "किसकी लिस्ट", mine: "मेरी", everyone: "सभी",
    age: "कितना पुराना", ageAll: "कोई भी", over: (n: string) => `${n} दिन से ज़्यादा`, group: "अकाउंट ग्रुप", allGroups: "सभी ग्रुप", clear: "फ़िल्टर हटाएँ", apply: "दिखाएँ",
    daysOld: (n: number) => `${n} दिन पुराना`, lastYear: "पिछले साल से", never: "अभी कोई फॉलो-अप नहीं", lastFu: (d: string, how: string, by: string) => `पिछला: ${d} · ${how}${by ? " · " + by : ""}`,
    promise: (a: string, d: string) => `${d} तक ${a} का वादा`, promiseCall: (d: string) => `${d} को फिर कॉल`, missed: (d: string) => `वादा टूटा · ${d}`, dueToday: "आज वादे का दिन",
    resting: (d: string) => `${d} तक आराम — हाल ही में कॉल हुई`, waitTill: (d: string) => `अगला फॉलो-अप ${d}`, notPicked: (d: string) => `फ़ोन नहीं उठाया · ${d}`,
    callBtn: "कॉल", waBtn: "WhatsApp", noAns: "नहीं उठाया", more: "और", noteIt: "क्या हुआ, लिखें", savedNoAns: "सेव: फ़ोन नहीं उठाया — कल फिर",
    noneDue: "कॉल के लिए कोई नहीं बचा", noneDueSub: "अगली तारीख, वादे का दिन या आराम के दिन ख़त्म होने पर ग्राहक यहाँ फिर दिखेंगे।",
    nonePromised: "कोई वादा बाकी नहीं", noneDone: "आज अभी कोई फॉलो-अप सेव नहीं", noneMine: "आपको अभी कुछ नहीं सौंपा गया", noneMineSub: "मालिक ग्रुप या ग्राहक आपको सौंपते हैं। सब देखने के लिए फ़िल्टर में 'सभी' चुनें।",
    noPack: "फॉलो-अप आपके पैक में नहीं", noPackSub: "मालिक से पेमेंट फॉलो-अप माँगें।",
    groups: (n: number) => `${n} ग्रुप`, allN: "सभी", parties: (n: number, a: string) => `${n} ग्राहक · ${a}`, over20: (a: string) => `${a} · 20 दिन से ज़्यादा`, owner: (n: string) => `${n} के पास`, nobody: "किसी को नहीं सौंपा",
    sheet: "फॉलो-अप", owes: "बाकी", how: "कैसे", what: "क्या हुआ", amount: "वादे की रकम (₹)", payBy: "कब तक", next: "अगला फॉलो-अप",
    rem: "टिप्पणी (चाहें तो)", save: "फॉलो-अप सेव करें", history: "पिछले फॉलो-अप", noHistory: "अभी कुछ सेव नहीं", giveTo: "यह ग्राहक सौंपें", groupOf: (g: string) => `ग्रुप: ${g}`,
    ch: { call: "कॉल", whatsapp: "WhatsApp", visit: "मिलने गए" } as Record<Channel, string>,
    out: { spoke: "बात हुई", no_answer: "फ़ोन नहीं उठाया", promised: "भुगतान का वादा", paid: "कहते हैं दे दिया", call_later: "बाद में कॉल", wrong_number: "गलत नंबर" } as Record<Outcome, string>,
    when: { "0": "आज", "1": "कल", "3": "3 दिन", "7": "1 हफ़्ता", "14": "2 हफ़्ते" } as Record<string, string>,
    pickOutcome: "क्या हुआ, चुनें।", needAmount: "वादे की रकम डालें।", net: "सेव नहीं हुआ। इंटरनेट देखें और फिर कोशिश करें।",
    waText: (n: string, a: string) => `नमस्ते ${n},\nआपका बकाया ${a} है। कृपया जल्दी भुगतान करें।\nधन्यवाद।`,
    toAct: "करना है", handled: "हो गए", allR: "सभी", noneR: "कोई टिप्पणी बाकी नहीं", noneRSub: "फॉलो-अप पर लिखी टिप्पणियाँ मालिक के लिए यहाँ आती हैं।",
    markHandled: "हो गया", note: "क्या किया? (चाहें तो)", handledBy: (n: string, d: string) => `${n} ने ${d} को निपटाया`, dueNow: (a: string) => `अभी बाकी ${a}`,
    assignHelp: "पूरा अकाउंट ग्रुप एक व्यक्ति को दें। अलग से दिया ग्राहक ग्रुप से ऊपर माना जाता है।", single: "अलग से सौंपे ग्राहक", pick: "किसे दें", nobodyPick: "किसी को नहीं (हटाएँ)",
    ownerOnly: "ग्राहक सिर्फ़ मालिक सौंप सकते हैं।",
  },
};
const NEXT_DEFAULT: Record<Outcome, string> = { spoke: "7", no_answer: "1", promised: "1", paid: "3", call_later: "1", wrong_number: "7" };

// ---------- the rules (same as JCM HQ) ----------
const isoDay = (ts: string) => { const d = new Date(ts); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const plusDays = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
export function stateOf(i: FuItem, today = todayIso()) {
  const l = i.last;
  const doneToday = !!l && isoDay(l.at) === today;
  const promiseDate = l && (l.outcome === "promised" ? l.promised_date ?? l.next_date : l.outcome === "call_later" ? l.next_date : null);
  const promise = !!promiseDate;
  const restTill = i.last_call ? plusDays(isoDay(i.last_call), i.rest_days) : null;
  const resting = !!restTill && restTill > today && !(promiseDate && promiseDate <= today);
  const waiting = !!l?.next_date && l.next_date > today && !promise;
  // due today: a promise whose day has come, or anyone not resting / waiting (the age filter decides how old)
  const due = !doneToday && ((promise && promiseDate! <= today) || (!promise && !resting && !waiting));
  const asked = !!l?.next_date && l.next_date <= today && !promise;   // someone set this date: due whatever the age
  return { doneToday, promise, promiseDate, resting, restTill, waiting, due, asked };
}
export async function fuCounts(meId: string | null): Promise<{ today: number; remarks: number }> {
  const keep = keeper(); const cid = await companyId(); if (!cid) return { today: 0, remarks: 0 };
  const [a, b] = await Promise.all([supabase.rpc("fu_list", { p_company: cid }), supabase.rpc("fu_remarks", { p_company: cid, p_box: "todo" })]);
  if (a.data) keep("fu", a.data);
  const items = (a.data ?? []) as FuItem[];
  const mine = items.some((i) => i.owner_id === meId);
  return { today: items.filter((i) => { const x = stateOf(i); return (!mine || i.owner_id === meId) && x.due && (x.promise || x.asked || i.o20 > 0.99); }).length, remarks: ((b.data ?? []) as unknown[]).length };
}

export function FollowupsFlow({ lang, view, userName, meId, owner, open, onOpenCustomer, allowed }: {
  lang: Lang; view: FuView; userName: string; meId: string | null; owner: boolean; open?: { party: Party; n: number } | null; onOpenCustomer: (code: number) => void; allowed: boolean;
}) {
  const [sel, setSel] = useState<Party | null>(open?.party ?? null);
  const [tick, setTick] = useState(0);
  useEffect(() => { if (open) setSel(open.party); }, [open]);
  const s = T[lang];
  if (!allowed) return <View style={{ flex: 1, backgroundColor: c.page }}><BackHeader label={s.label} title={s.all} lang={lang} /><Empty title={s.noPack} sub={s.noPackSub} lang={lang} /></View>;
  const list = view === "remarks" ? <Remarks lang={lang} owner={owner} onOpen={onOpenCustomer} /> : view === "assign" ? <Assign lang={lang} />
    : <FuList lang={lang} view={view} tick={tick} meId={meId} userName={userName} onPick={setSel} onOpenCustomer={onOpenCustomer} />;
  const pages = [{ key: "list", el: list as React.ReactNode }];
  if (sel) pages.push({ key: `o${sel.code}`, el: <OutcomeSheet party={sel} lang={lang} userName={userName} owner={owner} onBack={() => setSel(null)} onSaved={() => { setSel(null); setTick((x) => x + 1); }} onOpenCustomer={onOpenCustomer} /> });
  return <PageStack pages={pages} />;
}

// ---------- Today's follow-ups / Payment follow-ups ----------
function FuList({ lang, view, tick, meId, userName, onPick, onOpenCustomer }: { lang: Lang; view: "today" | "all"; tick: number; meId: string | null; userName: string; onPick: (p: Party) => void; onOpenCustomer: (code: number) => void }) {
  const s = T[lang]; const pb = useBarSpace(); const today = todayIso();
  const [items, setItems] = useState<FuItem[] | null>(() => lastSeen<FuItem[]>("fu")); const [err, setErr] = useState(false);
  const [tab, setTab] = useState<"due" | "promised" | "done">("due"); const [q, setQ] = useState(""); const [refreshing, setRefreshing] = useState(false);
  const [who, setWho] = useState<string>("auto"); const [age, setAge] = useState<Age>(view === "today" ? "20" : "0"); const [group, setGroup] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false); const [toast, setToast] = useState<string | null>(null);
  const load = useCallback(async () => {
    const keep = keeper(); const cid = await companyId(); if (!cid) { setItems([]); return; }
    const { data, error } = await supabase.rpc("fu_list", { p_company: cid });
    if (data) keep("fu", data);
    setErr(!!error); setItems((data ?? []) as FuItem[]);
  }, []);
  useEffect(() => { void load(); }, [load, tick]);
  useBack(view === "all" && !!group, () => setGroup(null));

  const people = useMemo(() => [...new Map((items ?? []).filter((i) => i.owner_id).map((i) => [i.owner_id!, i.owner_name ?? ""])).entries()], [items]);
  const hasMine = !!meId && (items ?? []).some((i) => i.owner_id === meId);
  const whoNow = who === "auto" ? (hasMine ? "mine" : "all") : who;

  async function notPicked(i: FuItem) {
    const cid = await companyId();
    const { error } = await supabase.from("followups").insert({ company_id: cid, party_code: i.code, channel: "call", outcome: "no_answer", next_date: addDays(1), by_name: userName });
    if (error) { setToast(s.net); return; }
    setToast(s.savedNoAns); void load(); setTimeout(() => setToast(null), 2500);
  }

  if (err) return <View style={{ flex: 1, backgroundColor: c.page }}><BackHeader label={s.label} title={s.today} lang={lang} /><Empty title={s.noPack} sub={s.noPackSub} lang={lang} /></View>;

  const ws = words(q.toLowerCase());
  const matchQ = (i: FuItem) => ws.every((w) => `${i.name} ${i.station ?? ""} ${i.mobile ?? ""} ${i.whatsapp ?? ""}`.toLowerCase().includes(w));
  const matchWho = (i: FuItem) => whoNow === "all" || (whoNow === "mine" ? i.owner_id === meId : i.owner_id === whoNow);
  const matchAge = (i: FuItem) => age === "0" || (age === "20" ? i.o20 : age === "40" ? i.o40 : i.o60) > 0.99;
  const base = (items ?? []).filter((i) => matchWho(i) && matchQ(i) && (!group || i.group_name === group));
  const st = new Map(base.map((i) => [i.code, stateOf(i, today)]));
  const lists = {
    due: base.filter((i) => { const x = st.get(i.code)!; return x.due && (matchAge(i) || x.promise || x.asked); }),
    promised: base.filter((i) => st.get(i.code)!.promise).sort((a, b) => (st.get(a.code)!.promiseDate ?? "").localeCompare(st.get(b.code)!.promiseDate ?? "")),
    done: base.filter((i) => st.get(i.code)!.doneToday).sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? "")),
  };
  const nFilters = (who !== "auto" ? 1 : 0) + (age !== (view === "today" ? "20" : "0") ? 1 : 0) + (group && view === "today" ? 1 : 0);
  const chips: [string, () => void][] = [];
  if (whoNow !== "all") chips.push([whoNow === "mine" ? s.mine : people.find((p) => p[0] === whoNow)?.[1] ?? "", () => setWho("all")]);
  if (age !== "0") chips.push([s.over(age), () => setAge("0")]);
  if (group && view === "today") chips.push([group, () => setGroup(null)]);

  const filterBtn = (
    <Pressable accessibilityLabel={s.filters} onPress={() => setFilterOpen(true)} style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 12, backgroundColor: c.onTeal, borderWidth: 1, borderColor: c.onTealBorder, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
      <FilterIcon />
      {nFilters ? <View style={{ position: "absolute", top: 7, right: 7, width: 9, height: 9, borderRadius: 5, backgroundColor: c.orange }} /> : null}
    </Pressable>
  );
  const header = (title: string, sub?: string, onBack?: () => void) => (
    <>
      <BackHeader label={s.label} title={title} sub={sub} lang={lang} onBack={onBack} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 14, marginTop: -6 }}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <View style={{ flex: 1 }}><SearchBox value={q} onChange={setQ} placeholder={s.search} lang={lang} /></View>
          {filterBtn}
        </View>
        {view === "today" || group ? <Seg items={[["due", view === "all" ? `${s.allN} ${base.filter(matchAge).length}` : `${s.due} ${lists.due.length}`], ["promised", `${s.promised} ${lists.promised.length}`], ["done", `${s.done} ${lists.done.length}`]]} value={tab} onChange={setTab} lang={lang} /> : null}
      </View>
      {chips.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingHorizontal: 16, paddingTop: 10 }}>
          {chips.map(([t, off]) => (
            <Pressable key={t} onPress={off} style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: c.white, borderWidth: 1, borderColor: c.borderTeal, borderRadius: 999, paddingLeft: 10, paddingRight: 6, height: 30 }}>
              <Text style={{ fontSize: 12, color: c.teal, fontFamily: font(lang, 700) }}>{t}</Text><IconX color={c.teal} size={14} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </>
  );
  const filterSheet = <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} lang={lang} who={whoNow} setWho={setWho} age={age} setAge={setAge}
    group={view === "today" ? group : undefined} setGroup={view === "today" ? setGroup : undefined} groups={[...new Set((items ?? []).map((i) => i.group_name ?? ""))].filter(Boolean).sort()}
    people={people} meId={meId} onClear={() => { setWho("all"); setAge("0"); setGroup(null); }} />;
  const toastView = toast ? <View pointerEvents="none" style={{ position: "absolute", left: 24, right: 24, bottom: pb + 4, backgroundColor: c.ink, borderRadius: 12, padding: 12 }}><Text style={{ color: c.white, fontSize: 13, textAlign: "center", fontFamily: font(lang, 700) }}>{toast}</Text></View> : null;
  // still loading the first time: the same header, so nothing below it moves when the list arrives
  if (items === null) return <View style={{ flex: 1, backgroundColor: c.page }}>{header(view === "today" ? s.today : s.all, " ")}<Loading /></View>;
  const card = (i: FuItem) => <FuCard i={i} st={st.get(i.code)!} lang={lang} onOpen={() => onPick(i)} onName={() => onOpenCustomer(i.code)} onNoAns={() => void notPicked(i)} />;
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />;

  // Payment follow-ups: groups first
  if (view === "all" && !group) {
    const by = new Map<string, FuItem[]>();
    base.filter(matchAge).forEach((i) => { const g = i.group_name ?? "—"; by.set(g, [...(by.get(g) ?? []), i]); });
    const rows = [...by.entries()].map(([g, list]) => ({ g, list, total: list.reduce((a, i) => a + Number(i.balance), 0), o20: list.reduce((a, i) => a + i.o20, 0), owners: [...new Set(list.map((i) => i.owner_name).filter(Boolean))] as string[] }))
      .sort((a, b) => b.total - a.total);
    return (
      <View style={{ flex: 1, backgroundColor: c.page }}>
        {header(s.all, `${s.groups(rows.length)} · ${lakh(rows.reduce((a, r) => a + r.total, 0))}`)}
        {ws.length ? (
          <FlatList data={base.filter(matchAge)} keyExtractor={(i) => String(i.code)} keyboardShouldPersistTaps="handled" refreshControl={refresh}
            contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }} renderItem={({ item }) => card(item)} />
        ) : (
          <FlatList data={rows} keyExtractor={(r) => r.g} refreshControl={refresh} contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
            renderItem={({ item: r }) => (
              <Pressable onPress={() => { setGroup(r.g); setTab("due"); }} style={({ pressed }) => ({ marginHorizontal: 16, marginBottom: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.page : c.white, flexDirection: "row", alignItems: "center", gap: 10 })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{r.g}</Text>
                  <Text style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>{s.parties(r.list.length, lakh(r.total))}</Text>
                  <Text style={{ fontSize: 12, color: r.owners.length ? c.teal : c.muted, marginTop: 2, fontFamily: font(lang, 700) }}>{r.owners.length ? s.owner(r.owners.join(", ")) : s.nobody}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontSize: 15, color: c.ink, fontFamily: font("en", 900) }}>{lakh(r.total)}</Text>
                  {r.o20 > 0.99 ? <Text style={{ fontSize: 11, color: c.warn, fontFamily: font(lang, 700) }}>{s.over20(lakh(r.o20))}</Text> : null}
                </View>
                <IconChevron color={c.muted} size={18} />
              </Pressable>
            )} />
        )}
        {filterSheet}
      </View>
    );
  }

  const list = view === "all" ? (tab === "due" ? base.filter(matchAge) : lists[tab]) : lists[tab];
  const sum = list.reduce((a, i) => a + Number(i.balance), 0);
  const empty = tab === "due" ? (whoNow === "mine" && !hasMine ? [s.noneMine, s.noneMineSub] : [s.noneDue, s.noneDueSub]) : tab === "promised" ? [s.nonePromised, ""] : [s.noneDone, ""];
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      {header(view === "all" ? group ?? s.all : s.today, `${list.length} · ${lakh(sum)}`, view === "all" ? () => setGroup(null) : undefined)}
      <FlatList data={list} keyExtractor={(i) => String(i.code)} keyboardShouldPersistTaps="handled" refreshControl={refresh}
        contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
        ListEmptyComponent={<Empty title={empty[0]} sub={empty[1] || undefined} lang={lang} />}
        renderItem={({ item }) => card(item)} />
      {filterSheet}
      {toastView}
    </View>
  );
}

function FilterIcon() {
  return <View style={{ gap: 4, alignItems: "center" }}>{[18, 12, 6].map((w) => <View key={w} style={{ width: w, height: 2, borderRadius: 1, backgroundColor: c.white }} />)}</View>;
}

function FuCard({ i, st, lang, onOpen, onName, onNoAns }: { i: FuItem; st: ReturnType<typeof stateOf>; lang: Lang; onOpen: () => void; onName: () => void; onNoAns: () => void }) {
  const s = T[lang]; const phone = phoneOf(i); const l = i.last; const today = todayIso();
  const oldDays = i.oldest ? Math.floor((Date.now() - new Date(i.oldest + "T00:00:00").getTime()) / 864e5) : null;
  const b = i.buckets; const tot = Math.max(1, Number(i.balance));
  let line: [string, string];
  if (st.promise && st.promiseDate) {
    const missed = st.promiseDate < today;
    line = missed ? [s.missed(day(st.promiseDate)), c.warn] : st.promiseDate === today ? [s.dueToday, c.deepOrange]
      : [l?.outcome === "promised" ? s.promise(l.promised_amount ? rupees(l.promised_amount) : "", day(st.promiseDate)) : s.promiseCall(day(st.promiseDate)), c.good];
  } else if (st.resting && st.restTill) line = [s.resting(day(st.restTill)), c.muted];
  else if (st.waiting && l?.next_date) line = [s.waitTill(day(l.next_date)), c.muted];
  else if (l?.outcome === "no_answer") line = [s.notPicked(dayOf(l.at)), c.warn];
  else if (l) line = [s.lastFu(dayOf(l.at), s.ch[l.channel as Channel] ?? l.channel, l.by_name ?? ""), c.muted];
  else line = [s.never, c.warn];
  const btn = (text: string, onPress: () => void, solid = false, flex = 1) => (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flex, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: solid ? c.teal : c.tealSoft, opacity: pressed ? 0.8 : 1 })}>
      <Text numberOfLines={1} style={{ fontSize: 13, color: solid ? c.white : c.teal, fontFamily: font(lang, 800) }}>{text}</Text>
    </Pressable>
  );
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => ({ marginHorizontal: 16, marginBottom: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.page : c.white, opacity: st.resting && !st.due ? 0.75 : 1 })}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pressable onPress={onName} style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{i.name}</Text>
          <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>{[i.group_name, i.station, i.owner_name].filter(Boolean).join(" · ")}</Text>
        </Pressable>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ fontSize: 16, color: c.ink, fontFamily: font("en", 900) }}>{rupees(i.balance)}</Text>
          <Text style={{ fontSize: 11, color: (oldDays ?? 999) > 40 ? c.warn : c.muted, fontFamily: font(lang, 700) }}>{i.from_last_year ? s.lastYear : oldDays != null ? s.daysOld(oldDays) : ""}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", height: 5, borderRadius: 3, overflow: "hidden", marginTop: 10, backgroundColor: c.hairline }}>
        {([[b.d0, c.good], [b.d31, c.orange], [b.d61, "#C9601A"], [b.d91, c.warn]] as [number, string][]).map(([v, col], k) => v > 0.99 ? <View key={k} style={{ flex: v / tot, backgroundColor: col }} /> : null)}
      </View>
      <Text numberOfLines={2} style={{ marginTop: 8, fontSize: 12, color: line[1], fontFamily: font(lang, 700) }}>{line[0]}</Text>
      {l?.remarks ? <Text numberOfLines={2} style={{ marginTop: 2, fontSize: 12, color: c.ink, fontFamily: font(lang) }}>“{l.remarks}”</Text> : null}
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        {phone ? btn(s.callBtn, () => { void call(phone); onOpen(); }, true) : null}
        {phone ? btn(s.waBtn, () => void whatsapp(phone, s.waText(i.name, rupees(i.balance)))) : null}
        {phone ? btn(s.noAns, onNoAns) : null}
        {btn(phone ? "•••" : s.noteIt, onOpen, false, phone ? 0.5 : 1)}
      </View>
    </Pressable>
  );
}

function FilterSheet({ open, onClose, lang, who, setWho, age, setAge, group, setGroup, groups, people, meId, onClear }: {
  open: boolean; onClose: () => void; lang: Lang; who: string; setWho: (w: string) => void; age: Age; setAge: (a: Age) => void;
  group?: string | null; setGroup?: (g: string | null) => void; groups: string[]; people: [string, string][]; meId: string | null; onClear: () => void;
}) {
  const s = T[lang];
  useBack(open, onClose);
  const lbl = (t: string) => <Text style={{ fontSize: 13, color: c.muted, marginTop: 16, marginBottom: 8, fontFamily: font(lang, 800) }}>{t}</Text>;
  const whoItems: [string, string][] = [["all", s.everyone], ...(meId ? [["mine", s.mine] as [string, string]] : []), ...people.filter((p) => p[0] !== meId)];
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(10,20,18,0.45)" }} onPress={onClose} />
      <View style={{ backgroundColor: c.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 30, maxHeight: "80%" }}>
        <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, alignSelf: "center", marginBottom: 8 }} />
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ flex: 1, fontSize: 18, color: c.ink, fontFamily: font(lang, 800) }}>{s.filters}</Text>
          <Pressable onPress={onClear}><Text style={{ fontSize: 13, color: c.teal, fontFamily: font(lang, 800) }}>{s.clear}</Text></Pressable>
        </View>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 8 }}>
          {lbl(s.who)}<Chips items={whoItems} value={who} onChange={setWho} lang={lang} />
          {lbl(s.age)}<Chips items={[["0", s.ageAll], ["20", s.over("20")], ["40", s.over("40")], ["60", s.over("60")]] as [Age, string][]} value={age} onChange={setAge} lang={lang} />
          {setGroup ? <>{lbl(s.group)}<Chips items={[["", s.allGroups], ...groups.map((g) => [g, g] as [string, string])]} value={group ?? ""} onChange={(g) => setGroup(g || null)} lang={lang} /></> : null}
        </ScrollView>
        <Btn text={s.apply} onPress={onClose} lang={lang} style={{ marginTop: 14 }} />
      </View>
    </Modal>
  );
}

// ---------- one customer: save what happened ----------
type Hist = { id: string; channel: string; outcome: string | null; remarks: string | null; promised_amount: number | null; promised_date: string | null; next_date: string | null; by_name: string | null; at: string };
type Person = { id: string; name: string; active: boolean };

function OutcomeSheet({ party, lang, userName, owner, onBack, onSaved, onOpenCustomer }: { party: Party; lang: Lang; userName: string; owner: boolean; onBack: () => void; onSaved: () => void; onOpenCustomer: (code: number) => void }) {
  const s = T[lang]; const phone = phoneOf(party);
  const [ch, setCh] = useState<Channel>("call"); const [out, setOut] = useState<Outcome | null>(null);
  const [amt, setAmt] = useState(""); const [payBy, setPayBy] = useState<string>("3"); const [next, setNext] = useState<string>("7");
  const [rem, setRem] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const [hist, setHist] = useState<Hist[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]); const [ownerOf, setOwnerOf] = useState<string | null>(null);
  useEffect(() => {
    void supabase.from("followups").select("id,channel,outcome,remarks,promised_amount,promised_date,next_date,by_name,at").eq("party_code", party.code).order("at", { ascending: false }).limit(10)
      .then(({ data }) => setHist((data ?? []) as Hist[]));
    if (owner) {
      void supabase.rpc("team_overview").then(({ data }) => setPeople(((data?.users ?? []) as Person[]).filter((u) => u.active)));
      void supabase.from("followup_owners").select("user_id").eq("kind", "party").eq("key", String(party.code)).maybeSingle().then(({ data }) => setOwnerOf((data?.user_id as string) ?? null));
    }
  }, [party.code, owner]);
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
      next_date: out === "promised" ? promisedDate : addDays(Number(next)), by_name: userName,
    });
    setBusy(false);
    if (error) { setErr(s.net); return; }
    onSaved();
  }
  async function giveTo(uid: string) {
    const cid = await companyId(); if (!cid) return;
    const { error } = await supabase.rpc("fu_assign", { p_company: cid, p_kind: "party", p_key: String(party.code), p_user: uid || null });
    if (!error) setOwnerOf(uid || null); else setErr(s.net);
  }
  const whenItems = (keys: string[]) => keys.map((k) => [k, s.when[k]] as [string, string]);
  const label = (t: string) => <Text style={{ fontSize: 13, color: c.muted, marginTop: 16, marginBottom: 8, fontFamily: font(lang, 800) }}>{t}</Text>;
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }} keyboardShouldPersistTaps="handled">
      <BackHeader label={s.sheet} title={party.name} sub={[party.group_name, party.station, phone].filter(Boolean).join(" · ") || undefined} onBack={onBack} lang={lang} />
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
        {label(s.rem)}
        <TextInput value={rem} onChangeText={setRem} multiline placeholderTextColor={c.muted}
          style={{ minHeight: 70, borderRadius: 12, borderWidth: 1, borderColor: c.borderTeal, backgroundColor: c.white, padding: 12, fontSize: 15, color: c.ink, fontFamily: font(lang), textAlignVertical: "top", outlineWidth: 0 }} />
        <ErrorLine text={err} lang={lang} />
        <Btn text={s.save} onPress={save} busy={busy} lang={lang} style={{ marginTop: 14 }} />
      </View>
      {owner && people.length ? (
        <Card style={{ marginTop: 18 }}>
          <CardHead title={s.giveTo} lang={lang} />
          <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
            <Chips items={[["", s.groupOf(party.group_name ?? "—")], ...people.map((p) => [p.id, p.name] as [string, string])]} value={ownerOf ?? ""} onChange={(v) => void giveTo(v)} lang={lang} />
          </View>
        </Card>
      ) : null}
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

// ---------- Follow-up remarks ----------
type Remark = { id: string; code: number; name: string | null; group_name: string | null; channel: string; outcome: string | null; remarks: string | null; promised_amount: number | null; promised_date: string | null; by_name: string | null; at: string; handled_at: string | null; handled_by_name: string | null; handled_note: string | null; due_now: number | null };

function Remarks({ lang, owner, onOpen }: { lang: Lang; owner: boolean; onOpen: (code: number) => void }) {
  const s = T[lang]; const pb = useBarSpace();
  const [box, setBox] = useState<"todo" | "done" | "all">("todo"); const [rows, setRows] = useState<Remark[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null); const [note, setNote] = useState(""); const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const cid = await companyId(); if (!cid) { setRows([]); return; }
    const { data } = await supabase.rpc("fu_remarks", { p_company: cid, p_box: box });
    setRows((data ?? []) as Remark[]);
  }, [box]);
  useEffect(() => { setRows(null); void load(); }, [load]);
  async function handle(id: string) {
    const { error } = await supabase.rpc("fu_handle", { p_ids: [id], p_note: note });
    if (!error) { setOpenId(null); setNote(""); void load(); }
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.label} title={s.remarks} lang={lang} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 14, marginTop: -6 }}>
        <Seg items={[["todo", s.toAct], ["done", s.handled], ["all", s.allR]]} value={box} onChange={setBox} lang={lang} />
      </View>
      {rows === null ? <Loading /> : (
        <FlatList data={rows} keyExtractor={(r) => r.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />}
          ListEmptyComponent={<Empty title={s.noneR} sub={s.noneRSub} lang={lang} />}
          renderItem={({ item: r }) => (
            <View style={{ marginHorizontal: 16, marginBottom: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.white, gap: 6 }}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                <Pressable onPress={() => onOpen(r.code)} style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{r.name ?? `#${r.code}`}</Text>
                  <Text style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>{[dayOf(r.at) + " " + new Date(r.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }), r.by_name, s.ch[r.channel as Channel] ?? r.channel].filter(Boolean).join(" · ")}</Text>
                </Pressable>
                {r.outcome ? <Chip text={s.out[r.outcome as Outcome] ?? r.outcome} tone={r.outcome === "paid" ? "teal" : r.outcome === "wrong_number" ? "warn" : "grey"} lang={lang} /> : null}
              </View>
              {r.remarks ? <Text style={{ fontSize: 14, color: c.ink, lineHeight: 20, fontFamily: font(lang) }}>“{r.remarks}”</Text> : null}
              {r.promised_amount ? <Text style={{ fontSize: 12, color: c.good, fontFamily: font(lang, 700) }}>{s.promise(rupees(r.promised_amount), day(r.promised_date))}</Text> : null}
              {r.due_now != null ? <Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang, 700) }}>{s.dueNow(rupees(r.due_now))}</Text> : null}
              {r.handled_at ? <Text style={{ fontSize: 12, color: c.teal, fontFamily: font(lang, 700) }}>{s.handledBy(r.handled_by_name ?? "", dayOf(r.handled_at))}{r.handled_note ? ` · ${r.handled_note}` : ""}</Text>
                : owner ? (openId === r.id ? (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    <TextInput value={note} onChangeText={setNote} placeholder={s.note} placeholderTextColor={c.muted}
                      style={{ minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: c.borderTeal, paddingHorizontal: 12, fontSize: 14, color: c.ink, fontFamily: font(lang), outlineWidth: 0 }} />
                    <Btn text={s.markHandled} tone="teal" onPress={() => void handle(r.id)} lang={lang} />
                  </View>
                ) : <Btn text={s.markHandled} tone="line" onPress={() => { setOpenId(r.id); setNote(""); }} lang={lang} style={{ marginTop: 4 }} />) : null}
            </View>
          )} />
      )}
    </View>
  );
}

// ---------- Assign (owner) ----------
function Assign({ lang }: { lang: Lang }) {
  const s = T[lang];
  const [items, setItems] = useState<FuItem[] | null>(null); const [people, setPeople] = useState<Person[]>([]);
  const [owners, setOwners] = useState<{ kind: string; key: string; user_id: string }[]>([]); const [pick, setPick] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    const cid = await companyId(); if (!cid) { setItems([]); return; }
    const [a, b, o] = await Promise.all([supabase.rpc("fu_list", { p_company: cid }), supabase.rpc("team_overview"), supabase.from("followup_owners").select("kind,key,user_id").eq("company_id", cid)]);
    if (b.error) { setErr(s.ownerOnly); setItems([]); return; }
    setItems((a.data ?? []) as FuItem[]); setPeople(((b.data?.users ?? []) as Person[]).filter((u) => u.active)); setOwners((o.data ?? []) as typeof owners);
  }, [s.ownerOnly]);
  useEffect(() => { void load(); }, [load]);
  useBack(!!pick, () => setPick(null));
  async function give(key: string, uid: string) {
    const cid = await companyId(); if (!cid) return;
    const { error } = await supabase.rpc("fu_assign", { p_company: cid, p_kind: "group", p_key: key, p_user: uid || null });
    if (error) setErr(s.net); else { setPick(null); void load(); }
  }
  async function dropParty(key: string) {
    const cid = await companyId(); if (!cid) return;
    await supabase.rpc("fu_assign", { p_company: cid, p_kind: "party", p_key: key, p_user: null }); void load();
  }
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "";
  const groups = items ? [...new Map<string, { n: number; total: number }>(Object.entries(items.reduce<Record<string, { n: number; total: number }>>((m, i) => {
    const g = i.group_name ?? "—"; m[g] = { n: (m[g]?.n ?? 0) + 1, total: (m[g]?.total ?? 0) + Number(i.balance) }; return m;
  }, {}))).entries()].sort((a, b) => b[1].total - a[1].total) : [];
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.label} title={s.assign} sub={s.assignHelp} lang={lang} />
      {err ? <View style={{ marginHorizontal: 16 }}><ErrorLine text={err} lang={lang} /></View> : null}
      {items === null ? <Loading /> : <>
        <Card>
          {groups.map(([g, v]) => {
            const o = owners.find((x) => x.kind === "group" && x.key === g);
            return (
              <View key={g}>
                <Row lang={lang} title={g} sub={s.parties(v.n, lakh(v.total))} onPress={() => setPick(pick === g ? null : g)}
                  right={<Text style={{ fontSize: 13, color: o ? c.teal : c.muted, fontFamily: font(lang, 800) }}>{o ? nameOf(o.user_id) : s.pick}</Text>} />
                {pick === g ? (
                  <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
                    <Chips items={[["", s.nobodyPick], ...people.map((p) => [p.id, p.name] as [string, string])]} value={o?.user_id ?? ""} onChange={(uid) => void give(g, uid)} lang={lang} />
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>
        {owners.some((x) => x.kind === "party") ? (
          <Card>
            <CardHead title={s.single} lang={lang} />
            {owners.filter((x) => x.kind === "party").map((x) => (
              <Row key={x.key} lang={lang} title={items.find((i) => String(i.code) === x.key)?.name ?? `#${x.key}`} sub={s.owner(nameOf(x.user_id))}
                right={<Pressable onPress={() => void dropParty(x.key)} hitSlop={8}><IconX color={c.muted} size={18} /></Pressable>} />
            ))}
          </Card>
        ) : null}
      </>}
    </PageScroll>
  );
}
