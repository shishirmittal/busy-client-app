// Quotations (Sales pack): list → S1 customer + date → S2–S5 one fixed entry box above the keyboard
// stepping Item → Qty → Rate → Disc % (the keyboard never closes between steps) → saved quotation → share.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Keyboard, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../api";
import { Card, CardHead, Chip, Header, PageScroll, Row } from "../blocks";
import { IconBack, IconChat, IconDoc, IconPlus, IconX } from "../icons";
import { Btn, Empty, Loading, SearchBox } from "../kit";
import { useBarSpace } from "../nav";
import { cleanMobile, companyId, customerGroups, day, lakh, phoneOf, rupees, todayIso, whatsapp, words, type Party } from "../shop";
import { c, font, type Lang } from "../theme";
import { ErrorLine } from "../ui";
import { BackHeader } from "./Team";

const T = {
  en: {
    label: "QUOTATIONS", title: "Quotations", search: "Search customer or number", newQ: "New quotation", none: "No quotations yet",
    noneSub: "Make one in under a minute: pick the customer, then type items one after another.", noPack: "Quotations are not in your packs",
    noPackSub: "Ask your owner to give you the Sales pack.", draft: "Saved in app", inBusy: "In Busy", cancelled: "Cancelled",
    s1: "NEW QUOTATION · CUSTOMER", pickCust: "Who is it for?", findCust: "Search customer, mobile or town", orNew: "Not in Busy? Type the name",
    newCust: (n: string) => `New customer “${n}”`, newTag: "New customer, not in Busy", mobile: "Mobile (for WhatsApp)", date: "Date", today: "Today", next: "Next: add items",
    entry: "NEW QUOTATION", editing: "EDIT QUOTATION", items: (n: number) => `${n} ${n === 1 ? "item" : "items"}`, total: "Total",
    stepItem: "Item", stepQty: "Qty", stepRate: "Rate", stepDisc: "Disc %", typeItem: "Type item name or code", noItem: "No item found. Keep typing or check spelling.",
    stock: "Stock", lastRate: (r: string, d: string, mine: boolean) => `${mine ? "Their last rate" : "Last sold at"} ${r}${d}`, busyRate: "Busy rate",
    needRate: "Enter the rate for this item.", nextStep: "Next ›", addLine: "Add", update: "Update", save: "Save quotation", saving: "Saving…", needLine: "Add at least one item.", net: "Couldn't save. Check the internet and try again.",
    tapToEdit: "Tap an item to change it", removeLine: "Remove", noLines: "Items you add show here.",
    view: "QUOTATION", share: "Send on WhatsApp", edit: "Edit", another: "New quotation", gstNote: "Rates as typed (Busy list rates).",
    waHead: (shop: string, no: string, d: string) => `*${shop}*\nQuotation ${no} · ${d}`, waTo: (n: string) => `To: ${n}`, waTotal: (t: string) => `*Total: ${t}*`, waEnd: "Thank you.",
    disc: "disc", qty: "Qty", rate: "Rate", amount: "Amount", back: "Back",
  },
  hi: {
    label: "कोटेशन", title: "कोटेशन", search: "ग्राहक या नंबर खोजें", newQ: "नया कोटेशन", none: "अभी कोई कोटेशन नहीं",
    noneSub: "एक मिनट में बनाएँ: ग्राहक चुनें, फिर एक के बाद एक आइटम लिखें।", noPack: "कोटेशन आपके पैक में नहीं",
    noPackSub: "मालिक से फ़ोन पर बिक्री पैक माँगें।", draft: "ऐप में सेव", inBusy: "Busy में", cancelled: "रद्द",
    s1: "नया कोटेशन · ग्राहक", pickCust: "किसके लिए है?", findCust: "ग्राहक, मोबाइल या शहर खोजें", orNew: "Busy में नहीं? नाम लिखें",
    newCust: (n: string) => `नया ग्राहक “${n}”`, newTag: "नया ग्राहक, Busy में नहीं", mobile: "मोबाइल (WhatsApp के लिए)", date: "तारीख", today: "आज", next: "आगे: आइटम जोड़ें",
    entry: "नया कोटेशन", editing: "कोटेशन बदलें", items: (n: number) => `${n} आइटम`, total: "कुल",
    stepItem: "आइटम", stepQty: "मात्रा", stepRate: "रेट", stepDisc: "छूट %", typeItem: "आइटम का नाम या कोड लिखें", noItem: "कोई आइटम नहीं मिला। लिखते रहें या स्पेलिंग देखें।",
    stock: "स्टॉक", lastRate: (r: string, d: string, mine: boolean) => `${mine ? "इनका पिछला रेट" : "पिछली बिक्री"} ${r}${d}`, busyRate: "Busy रेट",
    needRate: "इस आइटम का रेट डालें।", nextStep: "आगे ›", addLine: "जोड़ें", update: "बदलें", save: "कोटेशन सेव करें", saving: "सेव हो रहा…", needLine: "कम से कम एक आइटम जोड़ें।", net: "सेव नहीं हुआ। इंटरनेट देखें और फिर कोशिश करें।",
    tapToEdit: "बदलने के लिए आइटम पर टैप करें", removeLine: "हटाएँ", noLines: "जोड़े गए आइटम यहाँ दिखेंगे।",
    view: "कोटेशन", share: "WhatsApp पर भेजें", edit: "बदलें", another: "नया कोटेशन", gstNote: "रेट जैसे लिखे (Busy लिस्ट रेट)।",
    waHead: (shop: string, no: string, d: string) => `*${shop}*\nकोटेशन ${no} · ${d}`, waTo: (n: string) => `प्रति: ${n}`, waTotal: (t: string) => `*कुल: ${t}*`, waEnd: "धन्यवाद।",
    disc: "छूट", qty: "मात्रा", rate: "रेट", amount: "रकम", back: "वापस",
  },
};

export type Line = { item_code: number | null; item_name: string; unit: string | null; qty: number; rate: number; rate_from_busy: number | null; discount_pct: number; gst_rate: number | null };
type Doc = { id: string; app_no: string | null; party_code: number | null; party_name: string; party_mobile: string | null; doc_date: string; status: string; total: number | null; created_at: string };
type Cust = { code: number | null; name: string; mobile: string | null };
type V = { k: "list" } | { k: "party"; edit?: Doc & { lines: Line[] } } | { k: "entry"; cust: Cust; date: string; lines: Line[]; id?: string; no?: string | null } | { k: "view"; id: string };

const amountOf = (l: Line) => Math.round(l.qty * l.rate * (1 - l.discount_pct / 100) * 100) / 100;
const num = (s: string) => { const n = Number(s.replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : 0; };
const fmtQty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, ""));

export function QuotesFlow({ lang, shop, allowed, start, onFull }: { lang: Lang; shop: string; allowed: boolean; start?: { party: Party; n: number } | null; onFull: (on: boolean) => void }) {
  const [v, setV] = useState<V>({ k: "list" });
  useEffect(() => { if (start) setV({ k: "entry", cust: { code: start.party.code, name: start.party.name, mobile: phoneOf(start.party) }, date: todayIso(), lines: [] }); }, [start]);
  useEffect(() => { onFull(v.k === "entry" || v.k === "party"); return () => onFull(false); }, [v.k, onFull]);
  const s = T[lang];
  if (!allowed) return <View style={{ flex: 1, backgroundColor: c.page }}><Header label={s.label} title={s.title} lang={lang} /><Empty title={s.noPack} sub={s.noPackSub} lang={lang} /></View>;
  if (v.k === "party") return <PartyStep lang={lang} edit={v.edit} onBack={() => setV(v.edit ? { k: "view", id: v.edit.id } : { k: "list" })}
    onNext={(cust, date) => setV({ k: "entry", cust, date, lines: v.edit?.lines ?? [], id: v.edit?.id, no: v.edit?.app_no })} />;
  if (v.k === "entry") return <Entry lang={lang} init={v} onBack={() => setV(v.id ? { k: "view", id: v.id } : { k: "list" })}
    onParty={(lines) => setV({ k: "party", edit: { id: v.id ?? "", app_no: v.no ?? null, party_code: v.cust.code, party_name: v.cust.name, party_mobile: v.cust.mobile, doc_date: v.date, status: "draft", total: null, created_at: "", lines } })}
    onSaved={(id) => setV({ k: "view", id })} />;
  if (v.k === "view") return <QuoteView id={v.id} lang={lang} shop={shop} onBack={() => setV({ k: "list" })} onNew={() => setV({ k: "party" })}
    onEdit={(d) => setV({ k: "entry", cust: { code: d.party_code, name: d.party_name, mobile: d.party_mobile }, date: d.doc_date, lines: d.lines, id: d.id, no: d.app_no })} />;
  return <QuoteList lang={lang} onNew={() => setV({ k: "party" })} onOpen={(id) => setV({ k: "view", id })} />;
}

function QuoteList({ lang, onNew, onOpen }: { lang: Lang; onNew: () => void; onOpen: (id: string) => void }) {
  const s = T[lang]; const pb = useBarSpace();
  const [q, setQ] = useState(""); const [rows, setRows] = useState<Doc[] | null>(null); const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    let r = supabase.from("documents").select("id,app_no,party_code,party_name,party_mobile,doc_date,status,total,created_at").eq("kind", "quotation");
    for (const w of words(q)) r = r.or(`party_name.ilike.%${w}%,app_no.ilike.%${w}%`);
    const { data } = await r.order("created_at", { ascending: false }).limit(60);
    setRows((data ?? []) as Doc[]);
  }, [q]);
  useEffect(() => { const t = setTimeout(() => void load(), q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  const status = (d: Doc) => d.status === "cancelled" ? <Chip text={s.cancelled} tone="grey" lang={lang} /> : d.status === "draft" ? <Chip text={s.draft} tone="orange" lang={lang} /> : <Chip text={s.inBusy} tone="teal" lang={lang} />;
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={s.label} title={s.title} lang={lang}>
        <SearchBox value={q} onChange={setQ} placeholder={s.search} lang={lang} />
        <Btn text={s.newQ} icon={<IconPlus size={18} />} onPress={onNew} lang={lang} style={{ marginTop: 12 }} />
      </Header>
      {rows === null ? <Loading /> : (
        <FlatList data={rows} keyExtractor={(d) => d.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />}
          ListEmptyComponent={<Empty title={s.none} sub={q ? undefined : s.noneSub} lang={lang} />}
          renderItem={({ item: d }) => (
            <Pressable onPress={() => onOpen(d.id)} style={({ pressed }) => ({ marginHorizontal: 16, marginBottom: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.page : c.white, flexDirection: "row", alignItems: "center", gap: 10 })}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{d.party_name}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>{status(d)}<Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{d.app_no} · {day(d.doc_date)}</Text></View>
              </View>
              <Text style={{ fontSize: 16, color: c.ink, fontFamily: font("en", 900) }}>{rupees(d.total ?? 0)}</Text>
            </Pressable>
          )} />
      )}
    </View>
  );
}

function PartyStep({ lang, edit, onBack, onNext }: { lang: Lang; edit?: Doc & { lines: Line[] }; onBack: () => void; onNext: (cust: Cust, date: string) => void }) {
  const s = T[lang];
  const [q, setQ] = useState(""); const [rows, setRows] = useState<Party[]>([]);
  const [cust, setCust] = useState<Cust | null>(edit ? { code: edit.party_code, name: edit.party_name, mobile: edit.party_mobile } : null);
  const [mobile, setMobile] = useState(edit?.party_mobile ?? ""); const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) { setRows([]); return; }
      const groups = await customerGroups();
      let r = supabase.from("busy_dues").select("code,name,group_name,mobile,whatsapp,station,balance,last_date").in("group_name", groups);
      for (const w of words(q)) { const d = w.replace(/\D/g, ""); r = d.length >= 4 && d.length === w.length ? r.or(`mobile.ilike.%${d}%,whatsapp.ilike.%${d}%`) : r.or(`name.ilike.%${w}%,station.ilike.%${w}%`); }
      const { data } = await r.order("name").limit(25);
      setRows((data ?? []) as Party[]);
    }, 220);
    return () => clearTimeout(t);
  }, [q]);
  function next() {
    if (!cust) return;
    const m = mobile.trim() ? cleanMobile(mobile) : null;
    if (mobile.trim() && !m) { setErr(lang === "hi" ? "10 अंक का मोबाइल नंबर डालें।" : "Enter a 10-digit mobile number."); return; }
    onNext({ ...cust, mobile: m }, edit?.doc_date || todayIso());
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.s1} title={cust ? cust.name : s.pickCust} sub={`${s.date}: ${day(edit?.doc_date || todayIso(), true)}`} onBack={onBack} lang={lang} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        {cust ? (
          <View style={{ margin: 16, gap: 12 }}>
            <View style={{ padding: 14, borderRadius: 14, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}><Text style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{cust.name}</Text>{cust.code == null ? <Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.newTag}</Text> : null}</View>
              <Pressable accessibilityLabel="Change" onPress={() => setCust(null)} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}><IconX color={c.muted} size={18} /></Pressable>
            </View>
            <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang, 800) }}>{s.mobile}</Text>
            <TextInput value={mobile} onChangeText={(x) => { setMobile(x); setErr(null); }} keyboardType="phone-pad" maxLength={14} placeholderTextColor={c.muted} placeholder="98xxxxxxxx"
              style={{ height: 50, borderRadius: 12, borderWidth: 1, borderColor: c.borderTeal, backgroundColor: c.white, paddingHorizontal: 14, fontSize: 18, color: c.ink, fontFamily: font("en", 700), outlineWidth: 0 }} />
            <ErrorLine text={err} lang={lang} />
            <Btn text={s.next} onPress={next} lang={lang} />
          </View>
        ) : (
          <View style={{ marginHorizontal: 16 }}>
            <View style={{ backgroundColor: c.teal, marginHorizontal: -16, paddingHorizontal: 16, paddingBottom: 16, marginTop: -6 }}>
              <SearchBox value={q} onChange={setQ} placeholder={s.findCust} lang={lang} autoFocus />
            </View>
            {q.trim().length >= 2 ? (
              <Pressable onPress={() => { setCust({ code: null, name: q.trim(), mobile: null }); setMobile(""); }}
                style={{ marginTop: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: c.borderTeal, backgroundColor: c.white, flexDirection: "row", alignItems: "center", gap: 10 }}>
                <IconPlus color={c.teal} size={18} /><Text style={{ flex: 1, fontSize: 14, color: c.teal, fontFamily: font(lang, 800) }}>{s.newCust(q.trim())}</Text>
              </Pressable>
            ) : <Text style={{ marginTop: 14, fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{s.orNew}</Text>}
            {rows.length ? (
              <View style={{ marginTop: 12, borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: c.white }}>
                {rows.map((p, i) => (
                  <Pressable key={p.code} onPress={() => { setCust({ code: p.code, name: p.name, mobile: phoneOf(p) }); setMobile(phoneOf(p) ?? ""); }}
                    style={({ pressed }) => ({ paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.hairline, backgroundColor: pressed ? c.page : c.white, flexDirection: "row", alignItems: "center", gap: 10 })}>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{p.name}</Text>
                      <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{[p.station, phoneOf(p)].filter(Boolean).join(" · ")}</Text>
                    </View>
                    {Number(p.balance) > 0.99 ? <Text style={{ fontSize: 12, color: c.muted, fontFamily: font("en", 700) }}>{lakh(Number(p.balance))}</Text> : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

type Item = { code: number; name: string; alias: string | null; unit: string | null; sale_rate: number | null; mrp: number | null; gst_rate: number | null; stock?: number };
type Step = "item" | "qty" | "rate" | "disc";

// Keyboard height, worked out so it is right whether or not the window itself shrank for the keyboard.
function useKeyboardPad() {
  const [pad, setPad] = useState(0); const full = useRef(0); const now = useRef(0);
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", (e) => {
      setTimeout(() => { const shrank = full.current - now.current > 80; setPad(shrank ? 0 : e.endCoordinates.height); }, 30);
    });
    const b = Keyboard.addListener("keyboardDidHide", () => setPad(0));
    return () => { a.remove(); b.remove(); };
  }, []);
  const onLayout = (h: number) => { now.current = h; if (h > full.current) full.current = h; };
  return { pad, onLayout };
}

function Entry({ lang, init, onBack, onSaved, onParty }: { lang: Lang; init: { cust: Cust; date: string; lines: Line[]; id?: string; no?: string | null }; onBack: () => void; onSaved: (id: string) => void; onParty: (lines: Line[]) => void }) {
  const s = T[lang];
  const [lines, setLines] = useState<Line[]>(init.lines);
  const [step, setStep] = useState<Step>("item");
  const [text, setText] = useState("");
  const [item, setItem] = useState<Item | null>(null);
  const [qty, setQty] = useState(""); const [rate, setRate] = useState(""); const [disc, setDisc] = useState("");
  const [hint, setHint] = useState<string | null>(null); const [busyRate, setBusyRate] = useState<number | null>(null);
  const [found, setFound] = useState<Item[]>([]); const [editAt, setEditAt] = useState<number | null>(null);
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null); const [boxErr, setBoxErr] = useState<string | null>(null);
  const input = useRef<TextInput>(null); const listRef = useRef<ScrollView>(null);
  const { pad, onLayout } = useKeyboardPad();
  const cidRef = useRef<string | null>(null);
  useEffect(() => { void companyId().then((x) => { cidRef.current = x; }); }, []);

  // item search while typing
  useEffect(() => {
    if (step !== "item") return;
    const ws = words(text);
    if (!ws.length) { setFound([]); return; }
    const t = setTimeout(async () => {
      let r = supabase.from("busy_items").select("code,name,alias,unit,sale_rate,mrp,gst_rate").not("retired", "is", true);
      for (const w of ws) r = r.or(`name.ilike.%${w}%,alias.ilike.%${w}%,print_name.ilike.%${w}%`);
      const { data } = await r.order("name").limit(12);
      const its = (data ?? []) as Item[];
      if (its.length) {
        const { data: st } = await supabase.from("busy_stock").select("item_code,qty").in("item_code", its.map((i) => i.code));
        const m = new Map<number, number>(); (st ?? []).forEach((x) => m.set(x.item_code as number, (m.get(x.item_code as number) ?? 0) + Number(x.qty)));
        its.forEach((i) => { i.stock = m.get(i.code); });
      }
      setFound(its);
    }, 200);
    return () => clearTimeout(t);
  }, [text, step]);

  const focus = () => setTimeout(() => input.current?.focus(), 30);
  async function pickItem(it: Item) {
    setItem(it); setFound([]); setStep("qty"); setText(""); setQty(""); setHint(null);
    const base = it.sale_rate ?? it.mrp ?? null; setBusyRate(base);
    setRate(base ? String(base) : ""); setDisc("");
    focus();
    if (cidRef.current) {
      const { data } = await supabase.rpc("last_sale_rate", { p_company: cidRef.current, p_item: it.code, p_party: init.cust.code });
      const lr = data as { rate?: number; disc?: number; date?: string; mine?: boolean } | null;
      if (lr && lr.rate) {
        setRate(String(lr.rate)); setDisc(lr.disc ? String(lr.disc) : "");
        setHint(s.lastRate(rupees(lr.rate), lr.disc ? ` − ${lr.disc}%` : "", !!lr.mine) + ` · ${day(lr.date)}`);
      }
    }
  }
  function freeItem() {
    const n = text.trim(); if (!n) return;
    pickItem({ code: 0, name: n, alias: null, unit: null, sale_rate: null, mrp: null, gst_rate: null });
  }
  function reset() { setBoxErr(null); setItem(null); setStep("item"); setText(""); setQty(""); setRate(""); setDisc(""); setHint(null); setEditAt(null); setFound([]); focus(); }
  function commit() {
    if (!item) return;
    if (!(num(rate) > 0)) { setStep("rate"); setBoxErr(s.needRate); focus(); return; }
    const q = num(qty) || 1; const r = num(rate); const d = Math.min(100, num(disc));
    const ln: Line = { item_code: item.code || null, item_name: item.name, unit: item.unit, qty: q, rate: r, rate_from_busy: busyRate, discount_pct: d, gst_rate: item.gst_rate };
    setLines((ls) => editAt != null ? ls.map((x, i) => (i === editAt ? ln : x)) : [...ls, ln]);
    reset();
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  }
  function submit() {
    if (step === "item") { if (found[0]) void pickItem(found[0]); else freeItem(); return; }
    if (step === "qty") { if (!num(qty)) setQty("1"); setStep("rate"); return; }
    if (step === "rate") { if (!(num(rate) > 0)) { setBoxErr(s.needRate); return; } setStep("disc"); return; }
    commit();
  }
  function editLine(i: number) {
    const l = lines[i];
    setItem({ code: l.item_code ?? 0, name: l.item_name, alias: null, unit: l.unit, sale_rate: l.rate_from_busy, mrp: null, gst_rate: l.gst_rate });
    setBusyRate(l.rate_from_busy); setQty(fmtQty(l.qty)); setRate(String(l.rate)); setDisc(l.discount_pct ? String(l.discount_pct) : "");
    setEditAt(i); setStep("qty"); setHint(null); focus();
  }
  async function save() {
    Keyboard.dismiss();
    if (!lines.length) { setErr(s.needLine); return; }
    setSaving(true); setErr(null);
    const { data, error } = await supabase.rpc("save_document", {
      p_doc: { id: init.id ?? null, company_id: cidRef.current, kind: "quotation", party_code: init.cust.code, party_name: init.cust.name, party_mobile: init.cust.mobile, doc_date: init.date },
      p_lines: lines,
    });
    setSaving(false);
    if (error || !data) { setErr(s.net); return; }
    onSaved((data as { id: string }).id);
  }
  const total = lines.reduce((a, l) => a + amountOf(l), 0);
  const val = { item: text, qty, rate, disc }[step];
  const setVal = { item: setText, qty: setQty, rate: setRate, disc: setDisc }[step];
  const steps: [Step, string, string][] = [["item", s.stepItem, item?.name ?? ""], ["qty", s.stepQty, qty], ["rate", s.stepRate, rate ? "₹" + rate : ""], ["disc", s.stepDisc, disc ? disc + "%" : ""]];
  const lineAmt = item ? Math.round((num(qty) || 1) * num(rate) * (1 - Math.min(100, num(disc)) / 100)) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: c.page }} onLayout={(e) => onLayout(e.nativeEvent.layout.height)}>
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable accessibilityLabel={s.back} onPress={onBack} style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: c.onTeal, alignItems: "center", justifyContent: "center" }}><IconBack /></Pressable>
        <Pressable onPress={() => onParty(lines)} style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.orangeOnTeal, fontFamily: font(lang, 800) }}>{(init.id ? s.editing : s.entry)}{init.no ? " · " + init.no : ""}</Text>
          <Text numberOfLines={1} style={{ fontSize: 16, color: c.white, fontFamily: font(lang, 800) }}>{init.cust.name}</Text>
        </Pressable>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ fontSize: 11, color: c.tealPale, fontFamily: font(lang, 700) }}>{s.items(lines.length)}</Text>
          <Text style={{ fontSize: 17, color: c.white, fontFamily: font("en", 900) }}>{rupees(total)}</Text>
        </View>
      </View>

      <ScrollView ref={listRef} style={{ flex: 1 }} keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingVertical: 10 }}>
        {lines.length === 0 ? <Text style={{ margin: 16, fontSize: 13, color: c.muted, textAlign: "center", fontFamily: font(lang) }}>{s.noLines}</Text> : (
          <View style={{ marginHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.white, overflow: "hidden" }}>
            {lines.map((l, i) => (
              <Pressable key={i} onPress={() => editLine(i)} style={{ paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.hairline, backgroundColor: editAt === i ? c.orangeSoft : c.white, flexDirection: "row", gap: 10, alignItems: "center" }}>
                <Text style={{ width: 20, fontSize: 12, color: c.muted, fontFamily: font("en", 700) }}>{i + 1}</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{l.item_name}</Text>
                  <Text style={{ fontSize: 12, color: c.muted, fontFamily: font("en", 400) }}>{fmtQty(l.qty)}{l.unit ? " " + l.unit : ""} × {rupees(l.rate)}{l.discount_pct ? ` − ${l.discount_pct}%` : ""}</Text>
                </View>
                <Text style={{ fontSize: 14, color: c.ink, fontFamily: font("en", 800) }}>{rupees(amountOf(l))}</Text>
                {editAt === i ? <Pressable accessibilityLabel={s.removeLine} onPress={() => { setLines((ls) => ls.filter((_, j) => j !== i)); reset(); }} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}><IconX color={c.warn} size={18} /></Pressable> : null}
              </Pressable>
            ))}
          </View>
        )}
        {lines.length ? <Text style={{ marginTop: 8, fontSize: 12, color: c.muted, textAlign: "center", fontFamily: font(lang) }}>{s.tapToEdit} · {s.gstNote}</Text> : null}
        <ErrorLine text={err} lang={lang} />
        {lines.length && step === "item" && !text ? <Btn text={saving ? s.saving : s.save} busy={saving} onPress={save} lang={lang} style={{ marginHorizontal: 12, marginTop: 12 }} /> : null}
      </ScrollView>

      {/* item suggestions sit just above the entry box */}
      {step === "item" && text.trim() ? (
        <View style={{ maxHeight: 260, marginHorizontal: 8, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.white, overflow: "hidden", elevation: 4 }}>
          <ScrollView keyboardShouldPersistTaps="always">
            {found.length === 0 ? (
              <Pressable onPress={freeItem} style={{ padding: 12 }}><Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{s.noItem}</Text>
                <Text style={{ marginTop: 4, fontSize: 14, color: c.teal, fontFamily: font(lang, 800) }}>+ “{text.trim()}”</Text></Pressable>
            ) : found.map((it, i) => (
              <Pressable key={it.code} onPress={() => void pickItem(it)} style={({ pressed }) => ({ paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.hairline, backgroundColor: pressed || i === 0 ? c.tealSoft : c.white, flexDirection: "row", alignItems: "center", gap: 10 })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{it.name}</Text>
                  <Text style={{ fontSize: 12, color: it.stock != null && it.stock <= 0 ? c.warn : c.muted, fontFamily: font(lang) }}>{s.stock} {it.stock != null ? fmtQty(it.stock) : "—"}{it.unit ? " " + it.unit : ""}</Text>
                </View>
                <Text style={{ fontSize: 14, color: c.ink, fontFamily: font("en", 800) }}>{it.sale_rate || it.mrp ? rupees(it.sale_rate ?? it.mrp ?? 0) : ""}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* the one fixed entry box, pinned above the keyboard */}
      <View style={{ backgroundColor: c.white, borderTopWidth: 1, borderTopColor: c.border, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10 + pad, elevation: 12 }}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {steps.map(([k, label, v]) => {
            const on = k === step; const ok = k === "item" || !!item;
            return (
              <Pressable key={k} disabled={!ok} onPress={() => { setStep(k); focus(); }}
                style={{ flex: k === "item" ? 1.6 : 1, minHeight: 44, borderRadius: 10, paddingHorizontal: 8, justifyContent: "center", backgroundColor: on ? c.teal : c.page, borderWidth: 1, borderColor: on ? c.teal : c.border, opacity: ok ? 1 : 0.5 }}>
                <Text style={{ fontSize: 10, color: on ? c.tealPale : c.muted, fontFamily: font(lang, 800) }}>{label}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: on ? c.white : c.ink, fontFamily: font("en", 700) }}>{v || "—"}</Text>
              </Pressable>
            );
          })}
        </View>
        {boxErr ? <Text style={{ marginTop: 6, fontSize: 12, color: c.warn, fontFamily: font(lang, 700) }}>{boxErr}</Text>
          : hint && step !== "item" ? <Text style={{ marginTop: 6, fontSize: 12, color: c.teal, fontFamily: font(lang, 700) }}>{hint}</Text>
          : busyRate && step === "rate" ? <Text style={{ marginTop: 6, fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.busyRate} {rupees(busyRate)}</Text> : null}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8, alignItems: "center" }}>
          <TextInput ref={input} value={val} onChangeText={(x) => { setVal(x); setErr(null); setBoxErr(null); }} autoFocus={!init.lines.length}
            placeholder={step === "item" ? s.typeItem : { qty: s.stepQty, rate: s.stepRate, disc: "0" }[step]} placeholderTextColor={c.muted}
            keyboardType={step === "item" ? "default" : "decimal-pad"} returnKeyType={step === "disc" ? "done" : "next"}
            blurOnSubmit={false} submitBehavior="submit" onSubmitEditing={submit} autoCorrect={false} selectTextOnFocus={step !== "item"}
            style={{ flex: 1, minWidth: 0, height: 52, borderRadius: 12, borderWidth: 2, borderColor: c.orange, backgroundColor: c.white, paddingHorizontal: 14, fontSize: 18, color: c.ink, fontFamily: font(step === "item" ? lang : "en", 700), outlineWidth: 0 }} />
          {item ? (
            <Pressable accessibilityRole="button" onPress={step === "disc" ? commit : submit}
              style={({ pressed }) => ({ height: 52, minWidth: 86, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
              <Text style={{ fontSize: 14, color: c.white, fontFamily: font(lang, 800) }}>{step === "disc" ? (editAt != null ? s.update : s.addLine) : s.nextStep}</Text>
              {lineAmt > 0 ? <Text style={{ fontSize: 11, color: c.white, fontFamily: font("en", 700) }}>{rupees(lineAmt)}</Text> : null}
            </Pressable>
          ) : null}
          {item ? <Pressable accessibilityLabel="Cancel" onPress={reset} style={{ width: 40, height: 52, alignItems: "center", justifyContent: "center" }}><IconX color={c.muted} size={20} /></Pressable> : null}
        </View>
      </View>
    </View>
  );
}

function QuoteView({ id, lang, shop, onBack, onNew, onEdit }: { id: string; lang: Lang; shop: string; onBack: () => void; onNew: () => void; onEdit: (d: Doc & { lines: Line[] }) => void }) {
  const s = T[lang];
  const [d, setD] = useState<(Doc & { lines: Line[] }) | null>(null);
  useEffect(() => {
    void (async () => {
      const [a, b] = await Promise.all([
        supabase.from("documents").select("id,app_no,party_code,party_name,party_mobile,doc_date,status,total,created_at").eq("id", id).maybeSingle(),
        supabase.from("document_lines").select("item_code,item_name,unit,qty,rate,rate_from_busy,discount_pct,gst_rate,line_no").eq("document_id", id).order("line_no"),
      ]);
      if (a.data) setD({ ...(a.data as Doc), lines: ((b.data ?? []) as (Line & { line_no: number })[]).map(({ line_no: _n, ...l }) => ({ ...l, qty: Number(l.qty), rate: Number(l.rate), discount_pct: Number(l.discount_pct) })) });
    })();
  }, [id]);
  if (!d) return <View style={{ flex: 1, backgroundColor: c.page }}><BackHeader label={s.view} title="" onBack={onBack} lang={lang} /><Loading /></View>;
  function share() {
    if (!d) return;
    const out = [s.waHead(shop, d.app_no ?? "", day(d.doc_date, true)), s.waTo(d.party_name), "",
      ...d.lines.map((l, i) => `${i + 1}. ${l.item_name}\n   ${fmtQty(l.qty)}${l.unit ? " " + l.unit : ""} × ${rupees(l.rate)}${l.discount_pct ? ` − ${l.discount_pct}%` : ""} = ${rupees(amountOf(l))}`),
      "", s.waTotal(rupees(d.total ?? 0)), s.waEnd];
    void whatsapp(cleanMobile(d.party_mobile), out.join("\n"));
  }
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={`${s.view} · ${d.app_no ?? ""}`} title={d.party_name} sub={`${day(d.doc_date, true)}${d.party_mobile ? " · " + d.party_mobile : ""}`} onBack={onBack} lang={lang} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 18, marginTop: -6 }}>
        <Text style={{ fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.tealTint, fontFamily: font(lang, 800) }}>{s.total.toUpperCase()} · {s.items(d.lines.length).toUpperCase()}</Text>
        <Text style={{ fontSize: 32, color: c.white, fontFamily: font("en", 900) }}>{rupees(d.total ?? 0)}</Text>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
          <Btn text={s.share} icon={<IconChat size={18} />} onPress={share} lang={lang} style={{ flex: 1.4 }} />
          {d.status === "draft" ? <Btn tone="onTeal" text={s.edit} onPress={() => onEdit(d)} lang={lang} style={{ flex: 1 }} /> : null}
        </View>
      </View>
      <Card>
        <CardHead title={s.items(d.lines.length)} lang={lang} />
        {d.lines.map((l, i) => (
          <Row key={i} lang={lang} title={l.item_name} sub={`${fmtQty(l.qty)}${l.unit ? " " + l.unit : ""} × ${rupees(l.rate)}${l.discount_pct ? ` − ${l.discount_pct}%` : ""}`}
            right={<Text style={{ fontSize: 14, color: c.ink, fontFamily: font("en", 800) }}>{rupees(amountOf(l))}</Text>} />
        ))}
        <Row lang={lang} title={s.total} right={<Text style={{ fontSize: 16, color: c.ink, fontFamily: font("en", 900) }}>{rupees(d.total ?? 0)}</Text>} />
      </Card>
      <Text style={{ marginHorizontal: 16, marginTop: 8, fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.gstNote}</Text>
      <Btn tone="line" text={s.another} icon={<IconDoc size={18} color={c.teal} />} onPress={onNew} lang={lang} style={{ marginHorizontal: 16, marginTop: 14 }} />
    </PageScroll>
  );
}
