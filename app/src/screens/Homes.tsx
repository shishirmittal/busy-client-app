// J · Owner home (real Busy figures) and K · Staff home (rulebook).
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, Text, View } from "react-native";
import { supabase } from "../api";
import { useReturn } from "../nav";
import { companyId, day, keeper, lakh, lastSeen, rupees } from "../shop";
import { Avatar, Card, CardHead, Chip, Header, Row, SectionTitle, Tile, PageScroll } from "../blocks";
import { IconBox, IconDoc, IconPhone, IconScan, IconSearch, IconSend, IconTag } from "../icons";
import { stateOf, type FuItem } from "./Followups";
import { clearRecent, recentList, type Recent } from "../recent";
import { t } from "../strings";
import { c, font, type Lang } from "../theme";
import { LangButton } from "../ui";

function SampleBar({ lang }: { lang: Lang }) {
  return <View style={{ marginTop: 12, alignSelf: "flex-start", backgroundColor: "rgba(255,255,255,0.10)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
    <Text style={{ color: c.tealPale, fontSize: 11, fontFamily: font(lang, 700) }}>{t(lang).sample}</Text></View>;
}

const H = {
  en: {
    vsWeek: (n: number) => `${n} invoice${n === 1 ? "" : "s"} today`, lastWeek: (v: string) => `Same day last week ${v}`,
    noneToday: "No invoices in Busy yet today", lastInv: (d: string) => `Last invoice in Busy: ${d}`,
    month: (v: string) => `This month so far ${v}`, lastMonth: (v: string) => `Last month same days ${v}`,
    payCallsSub: (n: number) => `${n} customers owe`, quoteSub: "Make one in a minute", invoice: "New invoice", invoiceSub: "Scan or type, then print", purchase: "Purchase entry", purchaseSub: "Prints barcode tags", stock: "Stock", stockSub: "Find any item", garment: "Tagged stock", garmentSub: "Scan a tag, brand-wise, old stock",
    customers: "Customers", customersSub: "Ledger, dues, WhatsApp", old: (v: string) => `${v} over 40 days`,
    receipts: (n: number) => `${n} receipt${n === 1 ? "" : "s"}`, lastBill: "Last invoice", topDues: "Biggest dues", noInvoice: "No invoice this year",
    findTag: "Item, design or tag no.", findItem: "Find an item", scan: "Scan", myCalls: "My calls today", callNext: "Call next", callsDue: "Calls due today", myCallsSub: (n: number, p: number) => `${n} due${p ? ` · ${p} promised` : ""}`,
    forCustomer: "For a customer", lastLooked: "Last looked up", clear: "Clear", inStock: "In stock", notInStock: "Not in stock", soldOn: (d: string) => `Sold ${d}`,
    noCalls: "No calls due today.", promise: (a: string, d: string) => `Promised ${a} by ${d}`, days: (n: number) => `${n} days`, garmentStaffSub: "Find any piece by brand or design",
  },
  hi: {
    vsWeek: (n: number) => `आज ${n} इनवॉइस`, lastWeek: (v: string) => `पिछले हफ़्ते इसी दिन ${v}`,
    noneToday: "आज Busy में अभी कोई इनवॉइस नहीं", lastInv: (d: string) => `Busy में आख़िरी इनवॉइस: ${d}`,
    month: (v: string) => `इस महीने अब तक ${v}`, lastMonth: (v: string) => `पिछले महीने इन्हीं दिनों ${v}`,
    payCallsSub: (n: number) => `${n} ग्राहकों का बकाया`, quoteSub: "एक मिनट में बनाएँ", invoice: "नया बिल", invoiceSub: "स्कैन करें या लिखें, फिर प्रिंट", purchase: "ख़रीद एंट्री", purchaseSub: "बारकोड टैग छापे", stock: "स्टॉक", stockSub: "कोई भी आइटम खोजें", garment: "टैग वाला स्टॉक", garmentSub: "टैग स्कैन, ब्रांड वार, पुराना स्टॉक",
    customers: "ग्राहक", customersSub: "लेजर, बकाया, WhatsApp", old: (v: string) => `${v} · 40 दिन से पुराना`,
    receipts: (n: number) => `${n} रसीदें`, lastBill: "आख़िरी इनवॉइस", topDues: "सबसे बड़े बकाया", noInvoice: "इस साल कोई इनवॉइस नहीं",
    findTag: "आइटम, डिज़ाइन या टैग नंबर", findItem: "आइटम खोजें", scan: "स्कैन", myCalls: "आज मेरी कॉल", callNext: "अगली कॉल", callsDue: "आज की कॉल", myCallsSub: (n: number, p: number) => `${n} बाकी${p ? ` · ${p} वादे` : ""}`,
    forCustomer: "ग्राहक के लिए", lastLooked: "हाल में देखे", clear: "हटाएँ", inStock: "स्टॉक में", notInStock: "स्टॉक में नहीं", soldOn: (d: string) => `${d} को बिका`,
    noCalls: "आज कोई कॉल बाकी नहीं।", promise: (a: string, d: string) => `${d} तक ${a} का वादा`, days: (n: number) => `${n} दिन`, garmentStaffSub: "ब्रांड या डिज़ाइन से कोई भी पीस",
  },
};

type HomeData = {
  today: string; last_entry: string | null; sales_today: number; sales_last_week_day: number; invoices_today: number;
  month_so_far: number; last_month_same_days: number; collected_today: number; receipts_today: number;
  to_collect: number; owing_count: number; old_dues: number;
  top_dues: { code: number; name: string; station: string | null; balance: number; last_date: string | null }[];
};

export type HomeGo = "followups" | "orders" | "customers" | "stock" | "garment" | "scan" | "invoice" | "purchase";

export function OwnerHome({ shop, name, lang, onLang, onGo, onCustomer, garment, canFollow = true, canQuote = true, canBill = false, canBuy = false }: { shop: string; name: string; lang: Lang; onLang: () => void; onGo: (k: HomeGo) => void; onCustomer: (code: number) => void; garment?: boolean; canFollow?: boolean; canQuote?: boolean; canBill?: boolean; canBuy?: boolean }) {
  const s = t(lang); const h = H[lang];
  const [d, setD] = useState<HomeData | null>(() => lastSeen<HomeData>("home")); const [linked, setLinked] = useState(true); const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const keep = keeper(); const cid = await companyId();
    if (!cid) { setLinked(false); return; }
    const { data } = await supabase.rpc("owner_home", { p_company: cid });
    if (data) { keep("home", data); setD(data as HomeData); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useReturn(() => void load());
  const pct = d && d.sales_last_week_day > 0 ? Math.round(((d.sales_today - d.sales_last_week_day) / d.sales_last_week_day) * 100) : null;
  const monthBar = d ? Math.max(d.month_so_far, d.last_month_same_days) : 0;
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />}>
      <Header label={s.owner.toUpperCase()} title={shop} lang={lang} right={<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><LangButton lang={lang} onToggle={onLang} /><Avatar name={name} /></View>}>
        <Text style={{ marginTop: 18, fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.tealTint, fontFamily: font(lang, 800) }}>{s.salesToday}</Text>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 4 }}>
          <Text style={{ fontSize: 40, color: c.white, fontFamily: font("en", 900), lineHeight: 44 }}>{d ? rupees(d.sales_today) : "—"}</Text>
          {pct != null ? <View style={{ borderWidth: 1, borderColor: c.onTealBorder, backgroundColor: c.onTeal, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 6 }}><Text style={{ fontSize: 12, lineHeight: 16, color: c.white, fontFamily: font("en", 800) }}>{pct >= 0 ? "▲" : "▼"} {Math.abs(pct)}%</Text></View> : null}
        </View>
        <Text style={{ fontSize: 13, color: c.tealPale, marginTop: 6, fontFamily: font(lang) }}>
          {!d ? " " : d.invoices_today > 0 ? [h.vsWeek(d.invoices_today), d.sales_last_week_day > 0 ? h.lastWeek(rupees(d.sales_last_week_day)) : null].filter(Boolean).join(" · ")
            : d.last_entry && d.last_entry < d.today ? h.lastInv(day(d.last_entry, true)) : h.noneToday}
        </Text>
        {linked && (!d || monthBar > 0) ? <>
          <View style={{ height: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)", marginTop: 14 }}><View style={{ width: `${d ? Math.max(2, Math.round((d.month_so_far / monthBar) * 100)) : 0}%`, height: 6, borderRadius: 999, backgroundColor: c.orange }} /></View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6, gap: 8 }}>
            <Text style={{ fontSize: 12, color: c.tealTint, fontFamily: font(lang) }}>{d ? h.month(lakh(d.month_so_far)) : " "}</Text>
            {d && d.last_month_same_days > 0 ? <Text style={{ fontSize: 12, color: c.tealTint, fontFamily: font(lang) }}>{h.lastMonth(lakh(d.last_month_same_days))}</Text> : null}
          </View>
        </> : null}
        {!linked ? <SampleBar lang={lang} /> : null}
      </Header>
      <SectionTitle text={s.shopWork} lang={lang} />
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        {canFollow ? <Tile tone="teal" title={s.payCalls} sub={d ? h.payCallsSub(d.owing_count) : " "} icon={<IconPhone />} lang={lang} onPress={() => onGo("followups")} /> : null}
        {canQuote ? <Tile tone="orange" title={s.newQuote} sub={h.quoteSub} icon={<IconDoc />} lang={lang} onPress={() => onGo("orders")} /> : null}
      </View>
      {canBill || canBuy ? <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        {canBill ? <Tile tone="orange" title={h.invoice} sub={h.invoiceSub} icon={<IconDoc />} lang={lang} onPress={() => onGo("invoice")} /> : null}
        {canBuy ? <Tile tone="teal" title={h.purchase} sub={h.purchaseSub} icon={<IconTag />} lang={lang} onPress={() => onGo("purchase")} /> : null}
      </View> : null}
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        <Tile tone="white" title={h.customers} sub={h.customersSub} icon={<IconSend color={c.teal} size={18} />} lang={lang} onPress={() => onGo("customers")} />
        <Tile tone="white" title={h.stock} sub={h.stockSub} icon={<IconBox color="#B35E0C" size={18} />} lang={lang} onPress={() => onGo("stock")} />
      </View>
      {garment ? <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        <Tile tone="teal" title={h.garment} sub={h.garmentSub} icon={<IconTag />} lang={lang} onPress={() => onGo("garment")} />
      </View> : null}
      <SectionTitle text={s.money} lang={lang} />
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        {([[d ? lakh(d.to_collect) : "—", s.toCollect, d && d.old_dues > 0 ? h.old(lakh(d.old_dues)) : " ", c.warn, () => onGo("followups")],
          [d ? rupees(d.collected_today) : "—", s.collectedToday, d ? h.receipts(d.receipts_today) : " ", c.good, undefined]] as [string, string, string, string, (() => void) | undefined][]).map(([v, l, x, col, go]) => (
          <Pressable key={l} onPress={go} disabled={!go} style={({ pressed }) => ({ flex: 1, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14, opacity: pressed ? 0.85 : 1 })}>
            <Text style={{ fontSize: 22, color: c.teal, fontFamily: font("en", 900) }}>{v}</Text>
            <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{l}</Text>
            <Text style={{ fontSize: 12, color: col, marginTop: 8, fontFamily: font(lang, 700) }}>{x}</Text>
          </Pressable>
        ))}
      </View>
      {d && d.top_dues.length ? (
        <Card>
          <CardHead title={h.topDues} right={s.seeAll} onRight={() => onGo("customers")} lang={lang} />
          {d.top_dues.map((p) => (
            <Row key={p.code} lang={lang} title={p.name} onPress={() => onCustomer(p.code)}
              sub={[p.station, p.last_date ? `${h.lastBill} ${day(p.last_date)}` : h.noInvoice].filter(Boolean).join(" · ")}
              right={<Text style={{ fontFamily: font("en", 800), color: c.ink }}>{rupees(p.balance)}</Text>} />
          ))}
        </Card>
      ) : null}
    </PageScroll>
  );
}

// Staff home: their own calls and look-ups. Never shop-wide totals (sales, stock value, piece counts).
export function StaffHome({ shop, name, meId, lang, onLang, onGo, onCustomer, garment, canScan, canFollow, canQuote, canBill = false, canBuy = false }: {
  shop: string; name: string; meId: string | null; lang: Lang; onLang: () => void; onGo: (k: HomeGo) => void; onCustomer: (code: number) => void;
  garment?: boolean; canScan: boolean; canFollow: boolean; canQuote: boolean; canBill?: boolean; canBuy?: boolean;
}) {
  const s = t(lang); const h = H[lang];
  const [calls, setCalls] = useState<FuItem[] | null>(null); const [mineOnly, setMineOnly] = useState(true);
  const [recent, setRecent] = useState<Recent[]>([]); const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    setRecent([...(await recentList())]);
    if (!canFollow) { setCalls([]); return; }
    const cid = await companyId(); if (!cid) { setCalls([]); return; }
    const { data } = await supabase.rpc("fu_list", { p_company: cid });
    const all = (data ?? []) as FuItem[];
    const mine = all.filter((i) => i.owner_id === meId);
    setMineOnly(mine.length > 0);
    setCalls((mine.length ? mine : all).filter((i) => { const x = stateOf(i); return x.due && (x.promise || x.asked || i.o20 > 0.99); }));
  }, [canFollow, meId]);
  useEffect(() => { void load(); }, [load]);
  useReturn(() => void load());
  const hr = new Date().getHours();
  const hello = lang === "hi" ? "नमस्ते" : hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : hr < 21 ? "Good evening" : "Good night";
  const promised = (calls ?? []).filter((i) => stateOf(i).promise).length;
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }} keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />}>
      <Header label={`${s.staff.toUpperCase()} · ${shop.toUpperCase()}`} title={`${hello}, ${name.split(" ")[0]}`} lang={lang} right={<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><LangButton lang={lang} onToggle={onLang} /><Avatar name={name} /></View>}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <Pressable onPress={() => onGo(garment ? "garment" : "stock")} style={{ flex: 1, marginTop: 14, height: 46, borderRadius: 12, backgroundColor: c.white, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 }}>
            <IconSearch color={c.muted} size={18} />
            <Text style={{ fontSize: 15, color: c.muted, fontFamily: font(lang, 700) }}>{garment ? h.findTag : h.findItem}</Text>
          </Pressable>
          {canScan ? <Pressable accessibilityLabel={h.scan} onPress={() => onGo("scan")} style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}><IconScan /></Pressable> : null}
        </View>
      </Header>
      {canFollow || canQuote ? (
        <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 14 }}>
          {canFollow ? <Tile tone="teal" title={h.myCalls} sub={calls ? h.myCallsSub(calls.length, promised) : " "} icon={<IconPhone />} lang={lang} onPress={() => onGo("followups")} /> : null}
          {canQuote ? <Tile tone="orange" title={s.newQuote} sub={h.forCustomer} icon={<IconDoc />} lang={lang} onPress={() => onGo("orders")} /> : null}
        </View>
      ) : null}
      {canBill || canBuy ? <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        {canBill ? <Tile tone="orange" title={h.invoice} sub={h.invoiceSub} icon={<IconDoc />} lang={lang} onPress={() => onGo("invoice")} /> : null}
        {canBuy ? <Tile tone="teal" title={h.purchase} sub={h.purchaseSub} icon={<IconTag />} lang={lang} onPress={() => onGo("purchase")} /> : null}
      </View> : null}
      {recent.length ? (
        <Card>
          <CardHead title={h.lastLooked} right={h.clear} onRight={() => { clearRecent(); setRecent([]); }} lang={lang} />
          {recent.slice(0, 4).map((r) => (
            <Row key={r.kind + r.key} lang={lang} title={r.title} sub={r.sub || undefined}
              right={<View style={{ alignItems: "flex-end" }}>
                {r.price ? <Text style={{ fontFamily: font("en", 800), color: c.ink }}>{rupees(r.price)}</Text> : null}
                {r.state ? <Text style={{ fontSize: 11, color: r.state === "in" ? c.good : c.warn, fontFamily: font(lang, 700) }}>{r.state === "in" ? h.inStock : r.state.startsWith("sold:") ? h.soldOn(day(r.state.slice(5))) : h.notInStock}</Text> : null}
              </View>} />
          ))}
        </Card>
      ) : null}
      {canFollow ? (
        <Card>
          <CardHead title={mineOnly ? h.callNext : h.callsDue} right={calls && calls.length > 3 ? s.seeAll : undefined} onRight={() => onGo("followups")} lang={lang} />
          {calls === null ? <View style={{ padding: 16 }}><Text style={{ color: c.muted, fontFamily: font(lang) }}>…</Text></View>
            : calls.length === 0 ? <Text style={{ paddingHorizontal: 14, paddingBottom: 14, color: c.muted, fontSize: 13, fontFamily: font(lang) }}>{h.noCalls}</Text>
            : calls.slice(0, 3).map((i) => {
              const x = stateOf(i); const old = i.oldest ? Math.floor((Date.now() - new Date(i.oldest + "T00:00:00").getTime()) / 864e5) : null;
              return (
                <Row key={i.code} lang={lang} title={i.name} onPress={() => onCustomer(i.code)}
                  sub={x.promise && i.last?.promised_amount ? h.promise(rupees(i.last.promised_amount), day(x.promiseDate)) : [i.group_name, i.station].filter(Boolean).join(" · ")}
                  right={<View style={{ alignItems: "flex-end" }}>
                    <Text style={{ fontFamily: font("en", 800), color: c.ink }}>{rupees(i.balance)}</Text>
                    {old != null ? <Text style={{ fontSize: 11, color: old > 40 ? c.warn : c.muted, fontFamily: font(lang, 700) }}>{h.days(old)}</Text> : null}
                  </View>} />
              );
            })}
        </Card>
      ) : null}
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 12 }}>
        <Tile tone="white" title={h.customers} sub={h.customersSub} icon={<IconSend color={c.teal} size={18} />} lang={lang} onPress={() => onGo("customers")} />
        <Tile tone="white" title={garment ? h.garment : h.stock} sub={garment ? h.garmentStaffSub : h.stockSub} icon={garment ? <IconTag color={c.teal} size={18} /> : <IconBox color="#B35E0C" size={18} />} lang={lang} onPress={() => onGo(garment ? "garment" : "stock")} />
      </View>
    </PageScroll>
  );
}

export function ComingSoon({ title, lang }: { title: string; lang: Lang }) {
  const s = t(lang);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={title.toUpperCase()} title={title} lang={lang} />
      <Text style={{ margin: 16, color: c.muted, fontSize: 14, fontFamily: font(lang) }}>{s.comingSoon}</Text>
    </View>
  );
}
