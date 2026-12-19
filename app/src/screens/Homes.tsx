// J · Owner home (real Busy figures) and K · Staff home (rulebook).
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, Text, View } from "react-native";
import { supabase } from "../api";
import { companyId, day, lakh, rupees } from "../shop";
import { Avatar, Card, CardHead, Chip, Header, Row, SectionTitle, Tile, PageScroll } from "../blocks";
import { IconBox, IconCheck, IconDoc, IconPhone, IconSend, IconTag } from "../icons";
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
    payCallsSub: (n: number) => `${n} customers owe`, quoteSub: "Make one in a minute", stock: "Stock", stockSub: "Find any item", garment: "Tagged stock", garmentSub: "Scan a tag, brand-wise, old stock",
    customers: "Customers", customersSub: "Ledger, dues, WhatsApp", old: (v: string) => `${v} over 40 days`,
    receipts: (n: number) => `${n} receipt${n === 1 ? "" : "s"}`, lastBill: "Last invoice", topDues: "Biggest dues", noInvoice: "No invoice this year",
  },
  hi: {
    vsWeek: (n: number) => `आज ${n} इनवॉइस`, lastWeek: (v: string) => `पिछले हफ़्ते इसी दिन ${v}`,
    noneToday: "आज Busy में अभी कोई इनवॉइस नहीं", lastInv: (d: string) => `Busy में आख़िरी इनवॉइस: ${d}`,
    month: (v: string) => `इस महीने अब तक ${v}`, lastMonth: (v: string) => `पिछले महीने इन्हीं दिनों ${v}`,
    payCallsSub: (n: number) => `${n} ग्राहकों का बकाया`, quoteSub: "एक मिनट में बनाएँ", stock: "स्टॉक", stockSub: "कोई भी आइटम खोजें", garment: "टैग वाला स्टॉक", garmentSub: "टैग स्कैन, ब्रांड वार, पुराना स्टॉक",
    customers: "ग्राहक", customersSub: "लेजर, बकाया, WhatsApp", old: (v: string) => `${v} · 40 दिन से पुराना`,
    receipts: (n: number) => `${n} रसीदें`, lastBill: "आख़िरी इनवॉइस", topDues: "सबसे बड़े बकाया", noInvoice: "इस साल कोई इनवॉइस नहीं",
  },
};

type HomeData = {
  today: string; last_entry: string | null; sales_today: number; sales_last_week_day: number; invoices_today: number;
  month_so_far: number; last_month_same_days: number; collected_today: number; receipts_today: number;
  to_collect: number; owing_count: number; old_dues: number;
  top_dues: { code: number; name: string; station: string | null; balance: number; last_date: string | null }[];
};

export type HomeGo = "followups" | "orders" | "customers" | "stock" | "garment";

export function OwnerHome({ shop, name, lang, onLang, onGo, onCustomer, garment }: { shop: string; name: string; lang: Lang; onLang: () => void; onGo: (k: HomeGo) => void; onCustomer: (code: number) => void; garment?: boolean }) {
  const s = t(lang); const h = H[lang];
  const [d, setD] = useState<HomeData | null>(null); const [linked, setLinked] = useState(true); const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const cid = await companyId();
    if (!cid) { setLinked(false); return; }
    const { data } = await supabase.rpc("owner_home", { p_company: cid });
    if (data) setD(data as HomeData);
  }, []);
  useEffect(() => { void load(); }, [load]);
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
        {d ? <Text style={{ fontSize: 13, color: c.tealPale, marginTop: 6, fontFamily: font(lang) }}>
          {d.invoices_today > 0 ? [h.vsWeek(d.invoices_today), d.sales_last_week_day > 0 ? h.lastWeek(rupees(d.sales_last_week_day)) : null].filter(Boolean).join(" · ")
            : d.last_entry && d.last_entry < d.today ? h.lastInv(day(d.last_entry, true)) : h.noneToday}
        </Text> : null}
        {d && monthBar > 0 ? <>
          <View style={{ height: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)", marginTop: 14 }}><View style={{ width: `${Math.max(2, Math.round((d.month_so_far / monthBar) * 100))}%`, height: 6, borderRadius: 999, backgroundColor: c.orange }} /></View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6, gap: 8 }}>
            <Text style={{ fontSize: 12, color: c.tealTint, fontFamily: font(lang) }}>{h.month(lakh(d.month_so_far))}</Text>
            {d.last_month_same_days > 0 ? <Text style={{ fontSize: 12, color: c.tealTint, fontFamily: font(lang) }}>{h.lastMonth(lakh(d.last_month_same_days))}</Text> : null}
          </View>
        </> : null}
        {!linked ? <SampleBar lang={lang} /> : null}
      </Header>
      <SectionTitle text={s.shopWork} lang={lang} />
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        <Tile tone="teal" title={s.payCalls} sub={d ? h.payCallsSub(d.owing_count) : " "} icon={<IconPhone />} lang={lang} onPress={() => onGo("followups")} />
        <Tile tone="orange" title={s.newQuote} sub={h.quoteSub} icon={<IconDoc />} lang={lang} onPress={() => onGo("orders")} />
      </View>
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

export function StaffHome({ shop, name, lang, onLang, onGo, garment }: { shop: string; name: string; lang: Lang; onLang: () => void; onGo: (k: HomeGo) => void; garment?: boolean }) {
  const s = t(lang); const h = H[lang];
  const call = (n: string, g: string, a: string, d: string) => (
    <Row key={n} lang={lang} title={n} sub={g} right={<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View style={{ alignItems: "flex-end" }}><Text style={{ fontFamily: font("en", 800), color: c.ink }}>{a}</Text><Text style={{ fontSize: 11, color: c.warn, fontFamily: font(lang, 700) }}>{d}</Text></View>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center" }}><IconPhone size={18} /></View></View>} />
  );
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={`${s.staff.toUpperCase()} · ${shop.toUpperCase()}`} title={name} lang={lang} right={<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><LangButton lang={lang} onToggle={onLang} /><Avatar name={name} /></View>}>
        <Text style={{ marginTop: 18, fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.tealTint, fontFamily: font(lang, 800) }}>{s.yourCalls}</Text>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 4 }}>
          <Text style={{ fontSize: 40, color: c.white, fontFamily: font("en", 900), lineHeight: 44 }}>7</Text>
          <Text style={{ fontSize: 16, color: c.tealPale, fontFamily: font(lang, 700) }}>{s.ofDone}</Text>
        </View>
        <View style={{ height: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)", marginTop: 14 }}><View style={{ width: "28%", height: 6, borderRadius: 999, backgroundColor: c.orange }} /></View>
        <Text style={{ fontSize: 12, color: c.tealTint, marginTop: 6, fontFamily: font(lang) }}>{s.callsLeft}</Text>
        <SampleBar lang={lang} />
      </Header>
      <SectionTitle text={s.myWork} lang={lang} />
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        <Tile tone="teal" title={s.myTasks} sub={s.myTasksSub} icon={<IconCheck />} lang={lang} />
        <Tile tone="orange" title={h.stock} sub={h.stockSub} icon={<IconBox />} lang={lang} onPress={() => onGo("stock")} />
      </View>
      {garment ? <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        <Tile tone="white" title={h.garment} sub={h.garmentSub} icon={<IconTag color={c.teal} size={18} />} lang={lang} onPress={() => onGo("garment")} />
      </View> : null}
      <Card>
        <CardHead title={s.callNext} right={s.all18} lang={lang} />
        {call("Verma Traders", "Jaora route · last call 9 Dec", "₹84,200", "52 days")}
        {call("Gupta Electricals", "Retail · promised today", "₹46,750", "44 days")}
        {call("Shree Ram Hardware", "Neemuch route", "₹31,900", "41 days")}
      </Card>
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
