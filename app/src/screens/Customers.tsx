// Customers tab: list (search, who owes) → Customer card (dues, ageing, recent invoices) → Ledger.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { supabase } from "../api";
import { Card, CardHead, Chip, Header, PageScroll, Row } from "../blocks";
import { IconBook, IconChat, IconDoc, IconPhone } from "../icons";
import { Btn, Empty, Loading, RoundBtn, SearchBox, Seg } from "../kit";
import { PageStack, useBarSpace, useReturn } from "../nav";
import { call, companyId, customerGroups, day, daysSince, keeper, lakh, lastSeen, phoneOf, rupees, VCH, whatsapp, words, type Ageing, type Ledger, type Party } from "../shop";
import { c, font, type Lang } from "../theme";
import { BackHeader } from "./Team";
import { esc, PDF_CSS, sharePdf } from "../pdf";

const T = {
  en: {
    title: "Customers", label: "CUSTOMERS", search: "Search name, mobile or town", all: "All", owe: "Owe money",
    none: "No customers found", noneSub: "Try fewer letters, or check the spelling.", notLinked: "Busy isn't linked yet",
    notLinkedSub: "Customers appear here once Busy Link sends your Busy data.", due: "Due", credit: "Advance",
    card: "CUSTOMER", owes: "Owes you", advance: "Advance with you", settled: "Nothing due", lastEntry: "Last entry",
    ageing: "How old the dues are", d0: "0–30 days", d31: "31–60", d61: "61–90", d91: "90+ days", lastYear: "Part of this is from last year",
    callBtn: "Call", waBtn: "WhatsApp", ledgerBtn: "Ledger", followBtn: "Follow-up", quoteBtn: "New quotation",
    recent: "Recent invoices", noInv: "No invoices this year", details: "Details", mobile: "Mobile", gst: "GSTIN", town: "Town", group: "Group",
    ledger: "LEDGER", opening: "Opening", closing: "Closing", shareLedger: "Send on WhatsApp", pdf: "Download PDF", pdfTitle: (n: string) => `Ledger · ${n}`, noRows: "No entries this year",
    date: "Date", entry: "Entry", dr: "Debit", cr: "Credit", bal: "Balance", made: (d: string) => `Made on ${d} from Busy`,
    count: (n: number) => `${n} shown`, waDue: (n: string, a: string) => `Dear ${n},\nYour balance with us is ${a}. Kindly arrange payment at the earliest.\nThank you.`,
    waLedger: (n: string) => `Ledger of ${n}`,
  },
  hi: {
    title: "ग्राहक", label: "ग्राहक", search: "नाम, मोबाइल या शहर खोजें", all: "सभी", owe: "बाकी वाले",
    none: "कोई ग्राहक नहीं मिला", noneSub: "कम अक्षर डालें या स्पेलिंग देखें।", notLinked: "Busy अभी जुड़ा नहीं",
    notLinkedSub: "Busy Link से डेटा आते ही ग्राहक यहाँ दिखेंगे।", due: "बाकी", credit: "एडवांस",
    card: "ग्राहक", owes: "आपके बाकी", advance: "आपके पास एडवांस", settled: "कुछ बाकी नहीं", lastEntry: "आख़िरी एंट्री",
    ageing: "बकाया कितना पुराना", d0: "0–30 दिन", d31: "31–60", d61: "61–90", d91: "90+ दिन", lastYear: "इसमें कुछ पिछले साल का है",
    callBtn: "कॉल", waBtn: "WhatsApp", ledgerBtn: "लेजर", followBtn: "फॉलो-अप", quoteBtn: "नया कोटेशन",
    recent: "हाल के इनवॉइस", noInv: "इस साल कोई इनवॉइस नहीं", details: "जानकारी", mobile: "मोबाइल", gst: "GSTIN", town: "शहर", group: "ग्रुप",
    ledger: "लेजर", opening: "शुरुआती", closing: "आख़िरी", shareLedger: "WhatsApp पर भेजें", pdf: "PDF डाउनलोड", pdfTitle: (n: string) => `लेजर · ${n}`, noRows: "इस साल कोई एंट्री नहीं",
    date: "तारीख", entry: "एंट्री", dr: "नाम", cr: "जमा", bal: "बाकी", made: (d: string) => `${d} को Busy से बना`,
    count: (n: number) => `${n} दिख रहे`, waDue: (n: string, a: string) => `नमस्ते ${n},\nआपका बकाया ${a} है। कृपया जल्दी भुगतान करें।\nधन्यवाद।`,
    waLedger: (n: string) => `${n} का लेजर`,
  },
};

type Acc = { code: number; name: string; mobile: string | null; whatsapp: string | null; gstin: string | null; address: string | null; station: string | null; group_name: string | null };
type Inv = { vch_code: number; vch_no: string | null; vch_date: string; amount: number };
type V = { k: "list" } | { k: "card"; code: number; seed?: Party } | { k: "ledger"; code: number; seed?: Party; name: string; phone: string | null };

export function CustomersFlow({ lang, canFollow, canQuote, onFollow, onQuote, open, owner = true }: {
  lang: Lang; owner?: boolean; canFollow: boolean; canQuote: boolean; onFollow: (p: Party) => void; onQuote: (p: Party) => void; open?: { code: number; n: number } | null;
}) {
  const [v, setV] = useState<V>(open ? { k: "card", code: open.code } : { k: "list" });
  useEffect(() => { if (open) setV((x) => (x.k === "card" && x.code === open.code ? x : { k: "card", code: open.code })); }, [open]);
  const pages = [{ key: "list", el: <CustomerList lang={lang} owner={owner} onOpen={(p) => setV({ k: "card", code: p.code, seed: p })} /> as React.ReactNode }];
  if (v.k !== "list") pages.push({ key: `c${v.code}`, el: <CustomerCard code={v.code} seed={v.seed} lang={lang} onBack={() => setV({ k: "list" })} canFollow={canFollow} canQuote={canQuote} onFollow={onFollow} onQuote={onQuote}
    onLedger={(name, phone) => setV({ k: "ledger", code: v.code, seed: v.seed, name, phone })} /> });
  if (v.k === "ledger") pages.push({ key: `l${v.code}`, el: <LedgerView code={v.code} name={v.name} phone={v.phone} lang={lang} onBack={() => setV({ k: "card", code: v.code, seed: v.seed })} /> });
  return <PageStack pages={pages} />;
}

function CustomerList({ lang, onOpen, owner }: { lang: Lang; onOpen: (p: Party) => void; owner: boolean }) {
  const s = T[lang]; const pb = useBarSpace();
  const [q, setQ] = useState(""); const [mode, setMode] = useState<"all" | "owe">("owe");
  const [rows, setRows] = useState<Party[] | null>(() => lastSeen<Party[]>("cust:owe")); const [linked, setLinked] = useState(true); const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const my = ++seq.current, keep = keeper();
    const cid = await companyId();
    if (!cid) { setLinked(false); setRows([]); return; }
    const groups = await customerGroups();
    let r = supabase.from("busy_dues").select("code,name,group_name,mobile,whatsapp,station,balance,last_date").eq("company_id", cid).in("group_name", groups);
    for (const w of words(q)) {
      const d = w.replace(/\D/g, "");
      r = d.length >= 4 && d.length === w.length ? r.or(`mobile.ilike.%${d}%,whatsapp.ilike.%${d}%`) : r.or(`name.ilike.%${w}%,station.ilike.%${w}%`);
    }
    if (mode === "owe") r = r.gt("balance", 0.99).order("balance", { ascending: false });
    else r = r.order("name");
    const { data } = await r.limit(80);
    if (!q && data) keep(`cust:${mode}`, data);
    if (my === seq.current) setRows((data ?? []) as Party[]);
  }, [q, mode]);
  useEffect(() => { const t = setTimeout(() => void load(), q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useReturn(() => void load());

  const total = (rows ?? []).reduce((a, r) => a + Math.max(0, Number(r.balance)), 0);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={s.label} title={s.title} lang={lang} sub={!rows ? " " : mode === "owe" && !q && owner && rows.length ? `${lakh(total)} · ${s.count(rows.length)}` : s.count(rows.length)}>
        <SearchBox value={q} onChange={setQ} placeholder={s.search} lang={lang} />
        <Seg items={[["owe", s.owe], ["all", s.all]]} value={mode} onChange={(m) => { if (m !== mode) { setMode(m); setRows(q ? null : lastSeen<Party[]>(`cust:${m}`)); } }} lang={lang} />
      </Header>
      {rows === null ? <Loading /> : !linked ? <Empty title={s.notLinked} sub={s.notLinkedSub} lang={lang} /> : (
        <FlatList data={rows} keyExtractor={(r) => String(r.code)} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />}
          contentContainerStyle={{ paddingBottom: pb, paddingTop: 4 }}
          ListEmptyComponent={<Empty title={s.none} sub={s.noneSub} lang={lang} />}
          renderItem={({ item: r, index }) => {
            const bal = Number(r.balance); const old = daysSince(r.last_date);
            return (
              <Pressable onPress={() => onOpen(r)} style={({ pressed }) => ({ marginHorizontal: 16, marginTop: index === 0 ? 8 : 0, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: pressed ? c.page : c.white, borderWidth: 1, borderColor: c.border, borderTopWidth: index === 0 ? 1 : 0, borderTopLeftRadius: index === 0 ? 14 : 0, borderTopRightRadius: index === 0 ? 14 : 0, borderBottomLeftRadius: index === rows.length - 1 ? 14 : 0, borderBottomRightRadius: index === rows.length - 1 ? 14 : 0, flexDirection: "row", alignItems: "center", gap: 10 })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{r.name}</Text>
                  {r.station || phoneOf(r) ? <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>{[r.station, phoneOf(r)].filter(Boolean).join(" · ")}</Text> : null}
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  {Math.abs(bal) < 1 ? <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang, 700) }}>—</Text>
                    : <Text style={{ fontSize: 15, color: bal > 0 ? c.ink : c.good, fontFamily: font("en", 800) }}>{rupees(bal)}</Text>}
                  {bal > 0 && old != null ? <Text style={{ fontSize: 11, color: old > 60 ? c.warn : c.muted, fontFamily: font(lang, 700) }}>{s.lastEntry} {day(r.last_date)}</Text>
                    : bal < -0.99 ? <Text style={{ fontSize: 11, color: c.good, fontFamily: font(lang, 700) }}>{s.credit}</Text> : null}
                </View>
              </Pressable>
            );
          }} />
      )}
    </View>
  );
}

function CustomerCard({ code, seed, lang, onBack, onLedger, canFollow, canQuote, onFollow, onQuote }: {
  code: number; seed?: Party; lang: Lang; onBack: () => void; onLedger: (name: string, phone: string | null) => void; canFollow: boolean; canQuote: boolean; onFollow: (p: Party) => void; onQuote: (p: Party) => void;
}) {
  const s = T[lang];
  const [acc, setAcc] = useState<Acc | null>(seed ? { code: seed.code, name: seed.name, mobile: seed.mobile, whatsapp: seed.whatsapp, gstin: null, address: null, station: seed.station, group_name: seed.group_name } : null); const [due, setDue] = useState<Party | null>(seed ?? null);
  const [age, setAge] = useState<Ageing | null>(null); const [inv, setInv] = useState<Inv[] | null>(null);
  useEffect(() => {
    void (async () => {
      const cid = await companyId(); if (!cid) return;
      const [a, d, g, i] = await Promise.all([
        supabase.from("busy_accounts").select("code,name,mobile,whatsapp,gstin,address,station,group_name").eq("company_id", cid).eq("code", code).maybeSingle(),
        supabase.from("busy_dues").select("code,name,group_name,mobile,whatsapp,station,balance,last_date").eq("company_id", cid).eq("code", code).maybeSingle(),
        supabase.rpc("party_ageing", { p_company: cid, p_code: code }),
        supabase.from("busy_vouchers").select("vch_code,vch_no,vch_date,amount").eq("company_id", cid).eq("party_code", code).eq("vch_type", 9).eq("cancelled", false).order("vch_date", { ascending: false }).order("vch_code", { ascending: false }).limit(6),
      ]);
      if (a.data) setAcc(a.data as Acc); setDue(d.data as Party); setAge(g.data as Ageing); setInv((i.data ?? []) as Inv[]);
    })();
  }, [code]);
  if (!acc) return <View style={{ flex: 1, backgroundColor: c.page }}><BackHeader label={s.card} title=" " sub=" " onBack={onBack} lang={lang} /><Loading /></View>;
  const bal = Number(due?.balance ?? 0); const phone = phoneOf(acc);
  const party: Party = due ?? { code, name: acc.name, group_name: acc.group_name, mobile: acc.mobile, whatsapp: acc.whatsapp, station: acc.station, balance: 0, last_date: null };
  const b = age?.buckets; const total = b ? b.d0 + b.d31 + b.d61 + b.d91 : 0;
  const waiting = !age && bal > 0.99;   // the ageing is on its way: keep its place so nothing below moves
  const bars: [string, number, string][] = waiting ? [[s.d0, 0, c.tealTint], [s.d31, 0, c.orangeOnTeal], [s.d61, 0, c.orange], [s.d91, 0, "#E8693A"]] : b ? [[s.d0, b.d0, c.tealTint], [s.d31, b.d31, c.orangeOnTeal], [s.d61, b.d61, c.orange], [s.d91, b.d91, "#E8693A"]] : [];
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={`${s.card}${acc.group_name ? " · " + acc.group_name.toUpperCase() : ""}`} title={acc.name} sub={[acc.station, phone].filter(Boolean).join(" · ") || undefined} onBack={onBack} lang={lang} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 18, marginTop: -6 }}>
        <Text style={{ fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.tealTint, fontFamily: font(lang, 800) }}>{(bal > 0.99 ? s.owes : bal < -0.99 ? s.advance : s.settled).toUpperCase()}</Text>
        <Text style={{ fontSize: 34, color: c.white, fontFamily: font("en", 900), marginTop: 2 }}>{Math.abs(bal) < 1 ? "₹0" : rupees(Math.abs(bal))}</Text>
        {due?.last_date ? <Text style={{ fontSize: 12, color: c.tealPale, fontFamily: font(lang) }}>{s.lastEntry} {day(due.last_date, true)}</Text> : null}
        {total > 0 || waiting ? (
          <View style={{ marginTop: 14 }}>
            <View style={{ flexDirection: "row", height: 8, borderRadius: 999, overflow: "hidden", backgroundColor: c.onTeal }}>
              {bars.map(([k, v, col]) => v > 0 ? <View key={k} style={{ flex: v / total, backgroundColor: col }} /> : null)}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 10, rowGap: 8 }}>
              {bars.map(([k, v, col]) => (
                <View key={k} style={{ width: "50%", flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: col }} />
                  <Text style={{ fontSize: 12, color: c.tealPale, fontFamily: font(lang) }}>{k}</Text>
                  <Text style={{ fontSize: 12, color: c.white, fontFamily: font("en", 800) }}>{waiting ? "…" : lakh(v)}</Text>
                </View>
              ))}
            </View>
            {age?.from_last_year ? <Text style={{ fontSize: 12, color: c.orangeOnTeal, marginTop: 8, fontFamily: font(lang, 700) }}>{s.lastYear}</Text> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 16 }}>
          {phone ? <Btn tone="onTeal" text={s.callBtn} icon={<IconPhone size={18} />} onPress={() => call(phone)} lang={lang} style={{ flex: 1 }} /> : null}
          {phone ? <Btn tone="onTeal" text={s.waBtn} icon={<IconChat size={18} />} onPress={() => whatsapp(phone, s.waDue(acc.name, rupees(Math.max(0, bal))))} lang={lang} style={{ flex: 1 }} /> : null}
          <Btn tone="onTeal" text={s.ledgerBtn} icon={<IconBook size={18} />} onPress={() => onLedger(acc.name, phone)} lang={lang} style={{ flex: 1 }} />
        </View>
      </View>
      {canFollow || canQuote ? (
        <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 14 }}>
          {canFollow && bal > 0.99 ? <Btn text={s.followBtn} icon={<IconPhone size={18} />} onPress={() => onFollow(party)} lang={lang} style={{ flex: 1 }} /> : null}
          {canQuote ? <Btn tone={canFollow && bal > 0.99 ? "line" : "orange"} text={s.quoteBtn} icon={<IconDoc size={18} color={canFollow && bal > 0.99 ? c.teal : c.white} />} onPress={() => onQuote(party)} lang={lang} style={{ flex: 1 }} /> : null}
        </View>
      ) : null}
      <Card>
        <CardHead title={s.recent} lang={lang} />
        {inv === null ? <Loading /> : inv.length === 0 ? <Text style={{ paddingHorizontal: 14, paddingBottom: 14, color: c.muted, fontFamily: font(lang) }}>{s.noInv}</Text>
          : inv.map((x) => <Row key={x.vch_code} lang={lang} title={x.vch_no ?? "—"} sub={day(x.vch_date, true)} right={<Text style={{ fontSize: 14, color: c.ink, fontFamily: font("en", 800) }}>{rupees(Math.abs(x.amount))}</Text>} />)}
      </Card>
      <Card>
        <CardHead title={s.details} lang={lang} />
        {([[s.mobile, [acc.mobile, acc.whatsapp && acc.whatsapp !== acc.mobile ? acc.whatsapp : null].filter(Boolean).join(", ")], [s.town, acc.station], [s.gst, acc.gstin], [s.group, acc.group_name]] as [string, string | null][])
          .filter(([, v]) => v).map(([k, v]) => <Row key={k} lang={lang} title={v as string} sub={k} />)}
        {acc.address ? <Row lang={lang} title={acc.address} sub="" /> : null}
      </Card>
    </PageScroll>
  );
}

function LedgerView({ code, name, phone, lang, onBack }: { code: number; name: string; phone: string | null; lang: Lang; onBack: () => void }) {
  const s = T[lang];
  const [led, setLed] = useState<Ledger | null>(null);
  useEffect(() => {
    void (async () => {
      const cid = await companyId(); if (!cid) return;
      const { data } = await supabase.rpc("party_ledger", { p_company: cid, p_code: code });
      setLed((data as Ledger) ?? { opening: 0, closing: 0, rows: [] });
    })();
  }, [code]);
  function share() {
    if (!led) return;
    const last = led.rows.slice(-15);
    const lines = [s.waLedger(name), `${s.opening}: ${rupees(led.opening, true)}`, ...(led.rows.length > last.length ? ["…"] : []),
      ...last.map((r) => `${day(r.date)} · ${VCH[r.type]?.[lang] ?? "Entry"} ${r.no ?? ""} · ${r.dr ? "Dr " + rupees(r.dr) : "Cr " + rupees(r.cr)} · ${rupees(r.bal, true)}`),
      `${s.closing}: ${rupees(led.closing, true)}`];
    void whatsapp(phone, lines.join("\n"));
  }
  const [pdfBusy, setPdfBusy] = useState(false);
  async function pdf() {
    if (!led) return;
    setPdfBusy(true);
    const shopName = (await supabase.from("clients").select("name").limit(1)).data?.[0]?.name ?? "";
    const rows = led.rows.map((r) => `<tr><td>${esc(day(r.date, true))}</td><td>${esc(VCH[r.type]?.en ?? "Entry")} ${esc(r.no ?? "")}</td><td class="r">${r.dr ? esc(rupees(r.dr)) : ""}</td><td class="r">${r.cr ? esc(rupees(r.cr)) : ""}</td><td class="r">${esc(rupees(r.bal, true))}</td></tr>`).join("");
    const html = `<html><head><meta charset="utf-8"><style>${PDF_CSS}</style></head><body>
      <div class="top"><div><div class="shop">${esc(shopName)}</div></div><div class="kind">Ledger</div></div>
      <div class="box"><div><div class="muted">Account of</div><div class="b" style="font-size:12pt">${esc(name)}</div></div>
        <div style="text-align:right"><div class="muted">Closing balance</div><div class="b" style="font-size:12pt">${esc(rupees(led.closing, true))}</div></div></div>
      <table><thead><tr><th>Date</th><th>Entry</th><th class="r">Debit</th><th class="r">Credit</th><th class="r">Balance</th></tr></thead><tbody>
        <tr><td></td><td class="b">Opening balance</td><td></td><td></td><td class="r b">${esc(rupees(led.opening, true))}</td></tr>${rows}
        <tr class="tot"><td></td><td>Closing balance</td><td class="r">${esc(rupees(led.rows.reduce((a, r) => a + Number(r.dr), 0)))}</td><td class="r">${esc(rupees(led.rows.reduce((a, r) => a + Number(r.cr), 0)))}</td><td class="r">${esc(rupees(led.closing, true))}</td></tr>
      </tbody></table><div class="foot">${esc(s.made(day(new Date().toISOString().slice(0, 10), true)))}</div></body></html>`;
    try { await sharePdf(html, s.pdfTitle(name)); } finally { setPdfBusy(false); }
  }
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.ledger} title={name} onBack={onBack} lang={lang} sub={led ? `${s.opening} ${rupees(led.opening, true)} · ${s.closing} ${rupees(led.closing, true)}` : undefined} />
      {led ? <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 18, marginTop: -6, flexDirection: "row", gap: 8 }}>
        <Btn text={s.shareLedger} icon={<IconChat size={18} />} onPress={share} lang={lang} style={{ flex: 1.3 }} />
        <Btn text={s.pdf} tone="onTeal" icon={<IconDoc size={18} />} onPress={() => void pdf()} busy={pdfBusy} lang={lang} style={{ flex: 1 }} />
      </View> : null}
      {!led ? <Loading /> : led.rows.length === 0 ? <Empty title={s.noRows} lang={lang} /> : (
        <Card>
          <Row lang={lang} title={s.opening} right={<Text style={{ fontFamily: font("en", 800), color: c.ink }}>{rupees(led.opening, true)}</Text>} />
          {led.rows.map((r, i) => (
            <Row key={i} lang={lang} title={`${VCH[r.type]?.[lang] ?? "Entry"}${r.no ? " · " + r.no : ""}`} tag={<Chip text={day(r.date)} tone="grey" lang={lang} />}
              right={<View style={{ alignItems: "flex-end" }}>
                <Text style={{ fontSize: 14, color: r.dr ? c.ink : c.good, fontFamily: font("en", 800) }}>{r.dr ? rupees(r.dr) : "− " + rupees(r.cr)}</Text>
                <Text style={{ fontSize: 11, color: c.muted, fontFamily: font("en", 700) }}>{rupees(r.bal, true)}</Text>
              </View>} />
          ))}
          <Row lang={lang} title={s.closing} right={<Text style={{ fontFamily: font("en", 900), color: c.ink }}>{rupees(led.closing, true)}</Text>} />
        </Card>
      )}
    </PageScroll>
  );
}
