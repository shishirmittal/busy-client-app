// Stock: search items (every word must match) → item card with stock per godown and rates.
// The purchase rate shows for the owner only; the server hides it from staff.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { supabase } from "../api";
import { Card, CardHead, PageScroll, Row } from "../blocks";
import { Empty, Loading, SearchBox } from "../kit";
import { PageStack, useBarSpace } from "../nav";
import { IconScan } from "../icons";
import { Scanner } from "../scanner";
import { pushRecent } from "../recent";
import { companyId, dayOf, rupees, words } from "../shop";
import { c, font, type Lang } from "../theme";
import { BackHeader } from "./Team";

const T = {
  en: {
    label: "STOCK", title: "Stock", search: "Search item name, code or alias", none: "No items found", noneSub: "Try fewer letters, or another word from the name.",
    notLinked: "Busy isn't linked yet", notLinkedSub: "Items appear here once Busy Link sends your Busy data.", start: "Type to find an item",
    startSub: "Every word you type must be in the name — any order.", inStock: "in stock", out: "Out of stock",
    item: "ITEM", godowns: "Stock by godown", total: "Total", rates: "Rates", sale: "Sale rate", mrp: "MRP", purchase: "Purchase rate",
    margin: "Margin", lastRate: "Last sold at", scan: "Scan a barcode", notFoundCode: (b: string) => `No item with barcode ${b}`, gst: "GST", hsn: "HSN", unit: "Unit", alias: "Alias", code: "Busy code", synced: "From Busy", noStock: "No stock entry in Busy",
  },
  hi: {
    label: "स्टॉक", title: "स्टॉक", search: "आइटम का नाम, कोड या alias खोजें", none: "कोई आइटम नहीं मिला", noneSub: "कम अक्षर या नाम का कोई और शब्द डालें।",
    notLinked: "Busy अभी जुड़ा नहीं", notLinkedSub: "Busy Link से डेटा आते ही आइटम यहाँ दिखेंगे।", start: "आइटम खोजने के लिए लिखें",
    startSub: "जो भी शब्द लिखें, वो नाम में होने चाहिए — किसी भी क्रम में।", inStock: "स्टॉक में", out: "स्टॉक ख़त्म",
    item: "आइटम", godowns: "गोदाम वार स्टॉक", total: "कुल", rates: "रेट", sale: "बिक्री रेट", mrp: "MRP", purchase: "ख़रीद रेट",
    margin: "मार्जिन", lastRate: "आख़िरी बिक्री रेट", scan: "बारकोड स्कैन करें", notFoundCode: (b: string) => `बारकोड ${b} का कोई आइटम नहीं`, gst: "GST", hsn: "HSN", unit: "यूनिट", alias: "Alias", code: "Busy कोड", synced: "Busy से", noStock: "Busy में स्टॉक एंट्री नहीं",
  },
};

type Item = { code: number; name: string; alias: string | null; unit: string | null; sale_rate: number | null; mrp: number | null; gst_rate: number | null; hsn: string | null; synced_at: string | null };
type StockRow = { item_code: number; godown_code: number; qty: number };

const qtyText = (n: number) => Number(n).toLocaleString("en-IN", { maximumFractionDigits: 3 });
// Busy keeps a godown-0 row = all godowns together; use it when present, else add the godowns up.
const totalOf = (rows: StockRow[]) => {
  const all = rows.find((r) => r.godown_code === 0);
  return all ? Number(all.qty) : rows.reduce((a, r) => a + Number(r.qty), 0);
};

export function StockFlow({ lang, owner, onBack, canScan, startScan }: { lang: Lang; owner: boolean; onBack?: () => void; canScan: boolean; startScan?: boolean }) {
  const [open, setOpen] = useState<{ code: number; name?: string } | null>(null);
  const pages = [{ key: "list", el: <StockList lang={lang} onBack={onBack} onOpen={(code, name) => setOpen({ code, name })} canScan={canScan} startScan={startScan} /> as React.ReactNode }];
  if (open) pages.push({ key: `i${open.code}`, el: <ItemCard code={open.code} name={open.name} lang={lang} owner={owner} onBack={() => setOpen(null)} /> });
  return <PageStack pages={pages} />;
}

// A scanned code: the item whose alias, print name or name is exactly that code.
export async function itemByCode(code: string): Promise<number | null> {
  const cid = await companyId(); const t = code.trim();
  if (!cid || !t) return null;
  const clean = t.replace(/[,()%*\\"]/g, "");
  const { data } = await supabase.from("busy_items").select("code").eq("company_id", cid)
    .or(`alias.eq.${clean},print_name.eq.${clean},name.eq.${clean}`).limit(1);
  if (data?.[0]) return Number(data[0].code);
  if (/^\d+$/.test(clean)) {
    const r = await supabase.from("busy_items").select("code").eq("company_id", cid).eq("code", Number(clean)).limit(1);
    if (r.data?.[0]) return Number(r.data[0].code);
  }
  return null;
}

function StockList({ lang, onBack, onOpen, canScan, startScan }: { lang: Lang; onBack?: () => void; onOpen: (code: number, name?: string) => void; canScan: boolean; startScan?: boolean }) {
  const s = T[lang]; const pb = useBarSpace();
  const [q, setQ] = useState(""); const [rows, setRows] = useState<(Item & { stock: number | null })[] | null>([]);
  const [linked, setLinked] = useState(true); const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);
  const [scan, setScan] = useState(!!startScan && canScan); const [miss, setMiss] = useState<string | null>(null);
  async function scanned(code: string) {
    setScan(false); setMiss(null);
    const it = await itemByCode(code);
    if (it != null) onOpen(it); else { setQ(code); setMiss(code); }
  }
  const load = useCallback(async () => {
    const my = ++seq.current;
    const ws = words(q);
    if (!ws.length) { setRows([]); return; }
    setRows((r) => r ?? null);
    const cid = await companyId();
    if (!cid) { setLinked(false); setRows([]); return; }
    let r = supabase.from("busy_items").select("code,name,alias,unit,sale_rate,mrp,gst_rate,hsn,synced_at").eq("company_id", cid).not("retired", "is", true);
    for (const w of ws) r = r.or(`name.ilike.%${w}%,alias.ilike.%${w}%,print_name.ilike.%${w}%`);
    const { data } = await r.order("name").limit(60);
    const items = (data ?? []) as Item[];
    const { data: st } = items.length ? await supabase.from("busy_stock").select("item_code,godown_code,qty").eq("company_id", cid).in("item_code", items.map((i) => i.code)) : { data: [] };
    const by = new Map<number, StockRow[]>();
    ((st ?? []) as StockRow[]).forEach((x) => by.set(x.item_code, [...(by.get(x.item_code) ?? []), x]));
    if (my === seq.current) setRows(items.map((i) => ({ ...i, stock: by.has(i.code) ? totalOf(by.get(i.code)!) : null })));
  }, [q]);
  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);

  const typed = words(q).length > 0;
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.label} title={s.title} lang={lang} onBack={onBack} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 14, marginTop: -6, flexDirection: "row", gap: 10, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}><SearchBox value={q} onChange={(v) => { setQ(v); setMiss(null); }} placeholder={s.search} lang={lang} autoFocus={!startScan} onSubmit={() => q.trim() && void scanned(q)} /></View>
        {canScan ? <Pressable accessibilityLabel={s.scan} onPress={() => setScan(true)} style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}><IconScan /></Pressable> : null}
      </View>
      {miss ? <Text style={{ marginHorizontal: 16, marginTop: 10, color: c.warn, fontSize: 13, fontFamily: font(lang, 700) }}>{s.notFoundCode(miss)}</Text> : null}
      <Scanner open={scan} lang={lang} onClose={() => setScan(false)} onCode={(code) => void scanned(code)} />
      {rows === null ? <Loading /> : !linked ? <Empty title={s.notLinked} sub={s.notLinkedSub} lang={lang} />
        : !typed ? <Empty title={s.start} sub={s.startSub} lang={lang} /> : (
        <FlatList data={rows} keyExtractor={(r) => String(r.code)} keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />}
          contentContainerStyle={{ paddingBottom: pb, paddingTop: 4 }}
          ListEmptyComponent={<Empty title={s.none} sub={s.noneSub} lang={lang} />}
          renderItem={({ item: r, index }) => {
            const out = r.stock != null && r.stock <= 0;
            return (
              <Pressable onPress={() => onOpen(r.code, r.name)} style={({ pressed }) => ({ marginHorizontal: 16, marginTop: index === 0 ? 8 : 0, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: pressed ? c.page : c.white, borderWidth: 1, borderColor: c.border, borderTopWidth: index === 0 ? 1 : 0, borderTopLeftRadius: index === 0 ? 14 : 0, borderTopRightRadius: index === 0 ? 14 : 0, borderBottomLeftRadius: index === rows.length - 1 ? 14 : 0, borderBottomRightRadius: index === rows.length - 1 ? 14 : 0, flexDirection: "row", alignItems: "center", gap: 10 })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{r.name}</Text>
                  {r.alias || r.sale_rate || r.mrp ? <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>
                    {[r.alias, r.sale_rate ? `${s.sale} ${rupees(r.sale_rate)}` : r.mrp ? `${s.mrp} ${rupees(r.mrp)}` : null].filter(Boolean).join(" · ")}
                  </Text> : null}
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  {r.stock == null ? null
                    : out ? <Text style={{ fontSize: 12, color: c.warn, fontFamily: font(lang, 800) }}>{s.out}</Text>
                    : <><Text style={{ fontSize: 16, color: c.ink, fontFamily: font("en", 800) }}>{qtyText(r.stock)}</Text>
                      <Text style={{ fontSize: 11, color: c.muted, fontFamily: font(lang, 700) }}>{r.unit || s.inStock}</Text></>}
                </View>
              </Pressable>
            );
          }} />
      )}
    </View>
  );
}

function ItemCard({ code, name, lang, owner, onBack }: { code: number; name?: string; lang: Lang; owner: boolean; onBack: () => void }) {
  const s = T[lang];
  const [it, setIt] = useState<Item | null>(null); const [st, setSt] = useState<StockRow[]>([]);
  const [names, setNames] = useState<Map<number, string>>(new Map()); const [cost, setCost] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);
  useEffect(() => {
    void (async () => {
      const cid = await companyId(); if (!cid) return;
      const [a, b, g] = await Promise.all([
        supabase.from("busy_items").select("code,name,alias,unit,sale_rate,mrp,gst_rate,hsn,synced_at").eq("company_id", cid).eq("code", code).maybeSingle(),
        supabase.from("busy_stock").select("item_code,godown_code,qty").eq("company_id", cid).eq("item_code", code),
        supabase.from("busy_groups").select("code,name").eq("company_id", cid).eq("kind", "godown"),
      ]);
      setIt((a.data as Item) ?? null);
      if (a.data) { const x = a.data as Item; void pushRecent({ kind: "item", key: String(x.code), title: x.name, sub: x.alias ?? "", price: x.sale_rate ?? x.mrp ?? null }); }
      setSt([...new Map(((b.data ?? []) as StockRow[]).map((x) => [x.godown_code, x])).values()]);
      setNames(new Map(((g.data ?? []) as { code: number; name: string }[]).map((x) => [x.code, x.name])));
      const lr = await supabase.rpc("last_sale_rate", { p_company: cid, p_item: code });
      const lv = typeof lr.data === "number" ? lr.data : Number((lr.data as { rate?: number } | null)?.rate ?? 0);
      setLast(lv > 0 ? lv : null);
      if (owner) {
        const { data } = await supabase.rpc("item_costs", { p_company: cid, p_codes: [code] });
        const v = (data as Record<string, number> | null)?.[String(code)];
        setCost(v != null && Number(v) > 0 ? Number(v) : null);
      }
    })();
  }, [code, owner]);
  if (!it) return <View style={{ flex: 1, backgroundColor: c.page }}><BackHeader label={s.item} title={name || " "} lang={lang} onBack={onBack} /><Loading /></View>;
  const godowns = st.filter((r) => r.godown_code !== 0).sort((x, y) => Number(y.qty) - Number(x.qty));
  const total = st.length ? totalOf(st) : null;
  const rate = Number(it.sale_rate ?? 0);
  const mrp = Number(it.mrp ?? 0);
  const top: [number, string] | null = rate ? [rate, s.sale] : mrp ? [mrp, s.mrp] : last ? [last, s.lastRate] : null;
  const margin = owner && cost && rate ? Math.round(((rate - cost) / rate) * 1000) / 10 : null;
  const val = (v: string) => <Text style={{ fontFamily: font("en", 800), color: c.ink, fontSize: 14 }}>{v}</Text>;
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.item} title={it.name} sub={it.alias ?? undefined} lang={lang} onBack={onBack} />
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 14 }}>
        <View style={{ flex: 1, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14 }}>
          <Text style={{ fontSize: 24, color: total != null && total <= 0 ? c.warn : c.teal, fontFamily: font("en", 900) }}>{total == null ? "—" : qtyText(total)}</Text>
          <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{total == null ? s.noStock : `${it.unit ?? ""} ${s.inStock}`.trim()}</Text>
        </View>
        <View style={{ flex: 1, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14 }}>
          <Text style={{ fontSize: 24, color: c.teal, fontFamily: font("en", 900) }}>{top ? rupees(top[0]) : "—"}</Text>
          <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{top ? top[1] : s.sale}</Text>
        </View>
      </View>
      {godowns.length > 1 || (godowns.length === 1 && names.size > 1) ? (
        <Card>
          <CardHead title={s.godowns} lang={lang} />
          {godowns.map((g) => <Row key={g.godown_code} lang={lang} title={names.get(g.godown_code) ?? `#${g.godown_code}`} right={val(qtyText(g.qty))} />)}
        </Card>
      ) : null}
      <Card>
        <CardHead title={s.rates} lang={lang} />
        {rate ? <Row lang={lang} title={s.sale} right={val(rupees(rate))} /> : null}
        {mrp ? <Row lang={lang} title={s.mrp} right={val(rupees(mrp))} /> : null}
        {last ? <Row lang={lang} title={s.lastRate} right={val(rupees(last))} /> : null}
        {owner && cost ? <Row lang={lang} title={s.purchase} right={val(rupees(cost))} /> : null}
        {margin != null ? <Row lang={lang} title={s.margin} right={<Text style={{ fontFamily: font("en", 800), color: margin < 0 ? c.warn : c.good, fontSize: 14 }}>{margin}%</Text>} /> : null}
        {it.gst_rate != null && Number(it.gst_rate) > 0 ? <Row lang={lang} title={s.gst} right={val(`${Number(it.gst_rate)}%`)} /> : null}
        {it.hsn ? <Row lang={lang} title={s.hsn} right={val(it.hsn)} /> : null}
        <Row lang={lang} title={s.code} right={val(String(it.code))} />
        {it.synced_at ? <Row lang={lang} title={s.synced} right={<Text style={{ fontFamily: font(lang), color: c.muted, fontSize: 13 }}>{dayOf(it.synced_at)}</Text>} /> : null}
      </Card>
    </PageScroll>
  );
}
