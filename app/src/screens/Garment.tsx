// Garment pack: every tagged piece (barcode) — scan a tag, stock by Brand → Style → D.no., old stock, supplier sell-through.
// Reads only through the garment_* server functions; cost comes back for the owner only.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Modal, Pressable, RefreshControl, Text, View } from "react-native";
import { supabase } from "../api";
import { Card, CardHead, PageScroll, Row } from "../blocks";
import { IconChevron, IconScan, IconX } from "../icons";
import { Empty, Loading, SearchBox, Seg } from "../kit";
import { useBarSpace } from "../nav";
import { companyId, day, daysSince, lakh, rupees } from "../shop";
import { c, font, type Lang } from "../theme";
import { BackHeader } from "./Team";

const T = {
  en: {
    label: "GARMENT", title: "Tagged stock", search: "Barcode or design number", scan: "Scan a tag", pieces: "pieces in stock", tagValue: "At tag price",
    costValue: "At cost", costNote: "Opening stock has no cost in this year's Busy", sold30: "Sold in 30 days", by: (l: string) => `By ${l}`,
    old: "Old stock", oldSub: "Pieces lying unsold", suppliers: "Suppliers", suppliersSub: "Bought vs sold", off: "Garment pack is not on for you",
    offSub: "Ask the owner, or add the Garment pack from Busy Link.", none: "Nothing found", noneSub: "Check the barcode, or try the design number.",
    notFound: (b: string) => `No piece with barcode ${b}`, inStock: "In stock", soldOn: (d: string) => `Sold ${d}`, gone: "Not in stock",
    item: "Item", barcode: "Barcode", godown: "Godown", cameIn: "Came in", from: "From", opening: "Opening stock (before 1 April)", cost: "Cost", margin: "Margin on tag",
    soldAt: "Sold at", soldTo: "Sold to", days: (n: number) => `${n} days`, daysIn: "In stock for", pcs: (n: number) => `${n} pcs`, oldest: "oldest",
    over: (n: number) => `Over ${n} days`, bought: "bought", sold: "sold", stockNow: "in stock", sellDays: (n: number) => `sells in ~${n} days`,
    since: "Since 1 April", last90: "Last 90 days", camNo: "Camera not allowed", camAsk: "Allow camera", camOld: "Update the app to scan with the camera",
    camHint: "Point at the barcode on the tag", all: "All", purchase: "Purchase", sale: "Sale",
  },
  hi: {
    label: "गारमेंट", title: "टैग वाला स्टॉक", search: "बारकोड या डिज़ाइन नंबर", scan: "टैग स्कैन करें", pieces: "पीस स्टॉक में", tagValue: "टैग रेट पर",
    costValue: "लागत पर", costNote: "शुरुआती स्टॉक की लागत इस साल के Busy में नहीं", sold30: "30 दिन में बिके", by: (l: string) => `${l} वार`,
    old: "पुराना स्टॉक", oldSub: "जो पीस नहीं बिके", suppliers: "सप्लायर", suppliersSub: "ख़रीदे बनाम बिके", off: "गारमेंट पैक आपके लिए चालू नहीं",
    offSub: "मालिक से पूछें, या Busy Link से गारमेंट पैक जोड़ें।", none: "कुछ नहीं मिला", noneSub: "बारकोड जाँचें या डिज़ाइन नंबर डालें।",
    notFound: (b: string) => `बारकोड ${b} का कोई पीस नहीं`, inStock: "स्टॉक में", soldOn: (d: string) => `${d} को बिका`, gone: "स्टॉक में नहीं",
    item: "आइटम", barcode: "बारकोड", godown: "गोदाम", cameIn: "आया", from: "किससे", opening: "शुरुआती स्टॉक (1 अप्रैल से पहले)", cost: "लागत", margin: "टैग पर मार्जिन",
    soldAt: "बिका", soldTo: "किसे", days: (n: number) => `${n} दिन`, daysIn: "स्टॉक में", pcs: (n: number) => `${n} पीस`, oldest: "सबसे पुराना",
    over: (n: number) => `${n} दिन से ज़्यादा`, bought: "ख़रीदे", sold: "बिके", stockNow: "स्टॉक में", sellDays: (n: number) => `~${n} दिन में बिकते`,
    since: "1 अप्रैल से", last90: "पिछले 90 दिन", camNo: "कैमरा की अनुमति नहीं", camAsk: "कैमरा चालू करें", camOld: "कैमरे से स्कैन के लिए ऐप अपडेट करें",
    camHint: "टैग के बारकोड पर कैमरा रखें", all: "सभी", purchase: "ख़रीद", sale: "बिक्री",
  },
};

type Home = { off?: boolean; labels: Record<string, string>; pieces: number; tag_value: number; cost_value: number | null; old90: number; old180: number; sold30: number; sold30_value: number };
type Group = { name: string; pieces: number; tag_value: number; cost_value: number | null; sold30: number; oldest: string | null };
type Piece = { bcn: string; p1: string | null; p2: string | null; p3: string | null; tag_price: number | null; cost: number | null; qty: number; in_date: string | null; sold_date: string | null; sold_rate: number | null; item_name: string | null };
type PieceFull = Piece & { in_type: number | null; godown: string | null; supplier: string | null; buyer: string | null; sold_count: number };
type Filter = { p1?: string; p2?: string; p3?: string; old?: number; party?: number; title: string };
type V = { k: "home" } | { k: "groups"; level: 1 | 2 | 3; p1?: string; p2?: string } | { k: "pieces"; f: Filter } | { k: "piece"; bcn: string } | { k: "old" } | { k: "suppliers" };

export function GarmentFlow({ lang, onBack }: { lang: Lang; onBack: () => void }) {
  const [stack, setStack] = useState<V[]>([{ k: "home" }]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const go = (v: V) => setStack((s) => [...s, v]);
  const back = () => (stack.length > 1 ? setStack((s) => s.slice(0, -1)) : onBack());
  const v = stack[stack.length - 1];
  const L = (n: number) => labels[String(n)] || ["", "Brand", "Style", "D.no."][n];
  if (v.k === "groups") return <Groups lang={lang} level={v.level} p1={v.p1} p2={v.p2} label={L} onBack={back}
    onOpen={(name) => v.level === 3 ? go({ k: "pieces", f: { p1: v.p1, p2: v.p2, p3: name, title: name } })
      : go({ k: "groups", level: (v.level + 1) as 2 | 3, p1: v.level === 1 ? name : v.p1, p2: v.level === 2 ? name : undefined })}
    onAll={() => go({ k: "pieces", f: { p1: v.p1, p2: v.p2, title: [v.p1, v.p2].filter(Boolean).join(" · ") || T[lang].all } })} />;
  if (v.k === "pieces") return <Pieces lang={lang} f={v.f} label={L} onBack={back} onOpen={(bcn) => go({ k: "piece", bcn })} />;
  if (v.k === "piece") return <PieceCard lang={lang} bcn={v.bcn} label={L} onBack={back} />;
  if (v.k === "old") return <OldStock lang={lang} onBack={back} onOpen={(party, days, name) => go({ k: "pieces", f: { party, old: days, title: name } })} />;
  if (v.k === "suppliers") return <Suppliers lang={lang} onBack={back} />;
  return <GarmentHome lang={lang} label={L} onLabels={setLabels} onBack={onBack} go={go} />;
}

function GarmentHome({ lang, label, onLabels, onBack, go }: { lang: Lang; label: (n: number) => string; onLabels: (l: Record<string, string>) => void; onBack: () => void; go: (v: V) => void }) {
  const s = T[lang];
  const [h, setH] = useState<Home | null>(null); const [q, setQ] = useState(""); const [hits, setHits] = useState<Piece[] | null>(null);
  const [scan, setScan] = useState(false); const [miss, setMiss] = useState<string | null>(null); const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const cid = await companyId(); if (!cid) return;
    const { data } = await supabase.rpc("garment_home", { p_company: cid });
    if (data) { setH(data as Home); onLabels((data as Home).labels ?? {}); }
  }, [onLabels]);
  useEffect(() => { void load(); }, [load]);
  // typing: search; a barcode gun or the camera: open the piece straight away
  useEffect(() => {
    const t = q.trim(); setMiss(null);
    if (t.length < 2) { setHits(null); return; }
    const my = ++seq.current;
    const timer = setTimeout(async () => {
      const cid = await companyId(); if (!cid) return;
      const { data } = await supabase.rpc("garment_pieces", { p_company: cid, p_q: t });
      if (my === seq.current) setHits((data ?? []) as Piece[]);
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);
  const openCode = async (code: string) => {
    const t = code.trim(); if (!t) return;
    const cid = await companyId(); if (!cid) return;
    const { data } = await supabase.rpc("garment_piece", { p_company: cid, p_bcn: t });
    if (data) { setQ(""); go({ k: "piece", bcn: (data as PieceFull).bcn }); } else { setQ(t); setMiss(t); }
  };
  if (h?.off) return <View style={{ flex: 1, backgroundColor: c.page }}><BackHeader label={s.label} title={s.title} lang={lang} onBack={onBack} /><Empty title={s.off} sub={s.offSub} lang={lang} /></View>;
  const tile = (title: string, sub: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.hairline, backgroundColor: pressed ? c.page : c.white })}>
      <View style={{ flex: 1 }}><Text style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{title}</Text><Text style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>{sub}</Text></View>
      <IconChevron color={c.muted} size={18} />
    </Pressable>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.label} title={s.title} lang={lang} onBack={onBack} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 14, marginTop: -6, flexDirection: "row", gap: 10, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}><SearchBox value={q} onChange={setQ} placeholder={s.search} lang={lang} onSubmit={() => void openCode(q)} /></View>
        <Pressable accessibilityLabel={s.scan} onPress={() => setScan(true)} style={({ pressed }) => ({ width: 46, height: 46, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}><IconScan /></Pressable>
      </View>
      {q.trim().length >= 2 ? (
        hits === null ? <Loading /> : <PieceList lang={lang} rows={hits} label={label} onOpen={(bcn) => go({ k: "piece", bcn })}
          empty={<Empty title={miss ? s.notFound(miss) : s.none} sub={s.noneSub} lang={lang} />} />
      ) : (
        <PageScroll style={{ flex: 1 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />}>
          {!h ? <Loading /> : <>
            <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 14 }}>
              <Stat value={h.pieces.toLocaleString("en-IN")} label={s.pieces} lang={lang} />
              <Stat value={lakh(h.tag_value)} label={s.tagValue} lang={lang} />
            </View>
            <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
              {h.cost_value != null ? <Stat value={lakh(h.cost_value)} label={s.costValue} sub={s.costNote} lang={lang} /> : null}
              <Stat value={h.sold30.toLocaleString("en-IN")} label={s.sold30} sub={h.sold30 ? lakh(h.sold30_value) : undefined} lang={lang} />
            </View>
            <Card>
              {tile(s.by(label(1)), `${label(1)} → ${label(2)} → ${label(3)}`, () => go({ k: "groups", level: 1 }))}
              {tile(s.old, `${s.over(90)}: ${s.pcs(h.old90)} · ${s.over(180)}: ${s.pcs(h.old180)}`, () => go({ k: "old" }))}
              {tile(s.suppliers, s.suppliersSub, () => go({ k: "suppliers" }))}
            </Card>
          </>}
        </PageScroll>
      )}
      <Scanner open={scan} lang={lang} onClose={() => setScan(false)} onCode={(code) => { setScan(false); void openCode(code); }} />
    </View>
  );
}

function Stat({ value, label, sub, lang }: { value: string; label: string; sub?: string; lang: Lang }) {
  return (
    <View style={{ flex: 1, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14 }}>
      <Text style={{ fontSize: 22, color: c.teal, fontFamily: font("en", 900) }}>{value}</Text>
      <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{label}</Text>
      {sub ? <Text style={{ fontSize: 11, color: c.muted, marginTop: 4, fontFamily: font(lang) }}>{sub}</Text> : null}
    </View>
  );
}

function Groups({ lang, level, p1, p2, label, onBack, onOpen, onAll }: { lang: Lang; level: 1 | 2 | 3; p1?: string; p2?: string; label: (n: number) => string; onBack: () => void; onOpen: (name: string) => void; onAll: () => void }) {
  const s = T[lang]; const pb = useBarSpace();
  const [rows, setRows] = useState<Group[] | null>(null);
  useEffect(() => { void (async () => {
    const cid = await companyId(); if (!cid) return;
    const { data } = await supabase.rpc("garment_groups", { p_company: cid, p_level: level, p_p1: p1 ?? null, p_p2: p2 ?? null });
    setRows((data ?? []) as Group[]);
  })(); }, [level, p1, p2]);
  const crumb = [p1 && `${label(1)} ${p1}`, p2 && `${label(2)} ${p2}`].filter(Boolean).join(" · ");
  const total = (rows ?? []).reduce((a, r) => a + r.pieces, 0);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={crumb ? crumb.toUpperCase() : s.label} title={s.by(label(level))} sub={rows ? (rows.length >= 300 ? `300+ ${label(level)}` : `${s.pcs(total)} · ${rows.length} ${label(level)}`) : undefined} lang={lang} onBack={onBack} />
      {rows === null ? <Loading /> : (
        <FlatList data={rows} keyExtractor={(r) => r.name} contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
          ListHeaderComponent={level > 1 ? <Pressable onPress={onAll} style={{ marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.borderTeal, backgroundColor: c.white }}>
            <Text style={{ color: c.teal, fontFamily: font(lang, 800), fontSize: 14 }}>{s.all}{rows.length < 300 ? ` · ${s.pcs(total)}` : ""} ›</Text></Pressable> : null}
          ListEmptyComponent={<Empty title={s.none} lang={lang} />}
          renderItem={({ item: r, index }) => {
            const age = daysSince(r.oldest);
            return (
              <Pressable onPress={() => onOpen(r.name)} style={({ pressed }) => listRow(index, rows.length, pressed)}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{r.name}</Text>
                  <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>
                    {[lakh(r.tag_value), r.cost_value ? `${s.cost} ${lakh(r.cost_value)}` : null, r.sold30 ? `${s.sold} ${r.sold30} / 30d` : null].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontSize: 16, color: c.ink, fontFamily: font("en", 800) }}>{r.pieces}</Text>
                  {age != null ? <Text style={{ fontSize: 11, color: age > 180 ? c.warn : c.muted, fontFamily: font(lang, 700) }}>{s.oldest} {s.days(age)}</Text> : null}
                </View>
              </Pressable>
            );
          }} />
      )}
    </View>
  );
}

const listRow = (index: number, n: number, pressed: boolean) => ({
  marginHorizontal: 16, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: pressed ? c.page : c.white, borderWidth: 1, borderColor: c.border,
  borderTopWidth: index === 0 ? 1 : 0, borderTopLeftRadius: index === 0 ? 14 : 0, borderTopRightRadius: index === 0 ? 14 : 0,
  borderBottomLeftRadius: index === n - 1 ? 14 : 0, borderBottomRightRadius: index === n - 1 ? 14 : 0, flexDirection: "row" as const, alignItems: "center" as const, gap: 10,
});

function PieceList({ lang, rows, label, onOpen, empty }: { lang: Lang; rows: Piece[]; label: (n: number) => string; onOpen: (bcn: string) => void; empty?: React.ReactElement }) {
  const s = T[lang]; const pb = useBarSpace();
  return (
    <FlatList data={rows} keyExtractor={(r) => r.bcn} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
      ListEmptyComponent={empty ?? <Empty title={s.none} lang={lang} />}
      renderItem={({ item: r, index }) => {
        const age = daysSince(r.in_date); const inStock = Number(r.qty) > 0;
        return (
          <Pressable onPress={() => onOpen(r.bcn)} style={({ pressed }) => listRow(index, rows.length, pressed)}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 800) }}>{r.bcn}</Text>
              <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>
                {[r.p1 && `${label(1)} ${r.p1}`, r.p2 && `${label(2)} ${r.p2}`, r.p3 && `${label(3)} ${r.p3}`].filter(Boolean).join(" · ") || r.item_name}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={{ fontSize: 15, color: c.ink, fontFamily: font("en", 800) }}>{r.tag_price ? rupees(r.tag_price) : "—"}</Text>
              {inStock ? (age != null ? <Text style={{ fontSize: 11, color: age > 180 ? c.warn : c.muted, fontFamily: font(lang, 700) }}>{s.days(age)}</Text> : null)
                : <Text style={{ fontSize: 11, color: c.good, fontFamily: font(lang, 700) }}>{r.sold_date ? s.soldOn(day(r.sold_date)) : s.gone}</Text>}
            </View>
          </Pressable>
        );
      }} />
  );
}

function Pieces({ lang, f, label, onBack, onOpen }: { lang: Lang; f: Filter; label: (n: number) => string; onBack: () => void; onOpen: (bcn: string) => void }) {
  const s = T[lang];
  const [rows, setRows] = useState<Piece[] | null>(null);
  useEffect(() => { void (async () => {
    const cid = await companyId(); if (!cid) return;
    const { data } = await supabase.rpc("garment_pieces", { p_company: cid, p_p1: f.p1 ?? null, p_p2: f.p2 ?? null, p_p3: f.p3 ?? null, p_old: f.old ?? null, p_party: f.party ?? null });
    setRows((data ?? []) as Piece[]);
  })(); }, [f]);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.label} title={f.title} sub={rows ? `${s.pcs(rows.length)}${rows.length >= 200 ? "+" : ""} · ${lakh(rows.reduce((a, r) => a + Number(r.tag_price ?? 0), 0))}` : undefined} lang={lang} onBack={onBack} />
      {rows === null ? <Loading /> : <PieceList lang={lang} rows={rows} label={label} onOpen={onOpen} />}
    </View>
  );
}

function PieceCard({ lang, bcn, label, onBack }: { lang: Lang; bcn: string; label: (n: number) => string; onBack: () => void }) {
  const s = T[lang];
  const [p, setP] = useState<PieceFull | null | undefined>(undefined);
  useEffect(() => { void (async () => {
    const cid = await companyId(); if (!cid) return;
    const { data } = await supabase.rpc("garment_piece", { p_company: cid, p_bcn: bcn });
    setP((data as PieceFull) ?? null);
  })(); }, [bcn]);
  if (p === undefined) return <View style={{ flex: 1, backgroundColor: c.page }}><BackHeader label={s.label} title={bcn} lang={lang} onBack={onBack} /><Loading /></View>;
  if (p === null) return <View style={{ flex: 1, backgroundColor: c.page }}><BackHeader label={s.label} title={bcn} lang={lang} onBack={onBack} /><Empty title={s.notFound(bcn)} lang={lang} /></View>;
  const inStock = Number(p.qty) > 0; const age = daysSince(p.in_date);
  const margin = p.cost && p.tag_price ? Math.round(((p.tag_price - p.cost) / p.tag_price) * 1000) / 10 : null;
  const val = (v: string, color: string = c.ink) => <Text style={{ fontFamily: font(lang, 800), color, fontSize: 14, maxWidth: 210, textAlign: "right" }}>{v}</Text>;
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.barcode.toUpperCase()} title={p.bcn} sub={p.item_name ?? undefined} lang={lang} onBack={onBack} />
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 14 }}>
        <View style={{ flex: 1, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14 }}>
          <Text style={{ fontSize: 26, color: c.teal, fontFamily: font("en", 900) }}>{p.tag_price ? rupees(p.tag_price) : "—"}</Text>
          <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{s.tagValue}</Text>
        </View>
        <View style={{ flex: 1, backgroundColor: inStock ? c.tealSoft : c.page, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14, justifyContent: "center" }}>
          <Text style={{ fontSize: 17, color: inStock ? c.teal : c.good, fontFamily: font(lang, 900) }}>{inStock ? s.inStock : p.sold_date ? s.soldOn(day(p.sold_date, true)) : s.gone}</Text>
          {inStock && age != null ? <Text style={{ fontSize: 13, color: age > 180 ? c.warn : c.muted, fontFamily: font(lang, 700) }}>{s.daysIn} {s.days(age)}</Text> : null}
        </View>
      </View>
      <Card>
        {[1, 2, 3].map((n) => { const v = [p.p1, p.p2, p.p3][n - 1]; return v ? <Row key={n} lang={lang} title={label(n)} right={val(v)} /> : null; })}
        {p.godown ? <Row lang={lang} title={s.godown} right={val(p.godown)} /> : null}
      </Card>
      <Card>
        <CardHead title={s.purchase} lang={lang} />
        <Row lang={lang} title={s.cameIn} right={val(p.in_type === 1 ? "—" : day(p.in_date, true))} />
        <Row lang={lang} title={s.from} right={val(p.in_type === 1 ? s.opening : p.supplier ?? "—")} />
        {p.cost != null || p.in_type === 2 ? <Row lang={lang} title={s.cost} right={val(p.cost ? rupees(p.cost) : "—")} /> : null}
        {margin != null ? <Row lang={lang} title={s.margin} right={val(`${margin}%`, margin < 0 ? c.warn : c.good)} /> : null}
      </Card>
      {p.sold_date ? (
        <Card>
          <CardHead title={s.sale} lang={lang} />
          <Row lang={lang} title={day(p.sold_date, true)} right={val(p.sold_rate ? rupees(p.sold_rate) : "—")} />
          {p.buyer ? <Row lang={lang} title={s.soldTo} right={val(p.buyer)} /> : null}
        </Card>
      ) : null}
    </PageScroll>
  );
}

function OldStock({ lang, onBack, onOpen }: { lang: Lang; onBack: () => void; onOpen: (party: number | undefined, days: number, name: string) => void }) {
  const s = T[lang]; const pb = useBarSpace();
  const [days, setDays] = useState<"90" | "180" | "365">("90");
  const [rows, setRows] = useState<{ party: number | null; name: string; pieces: number; tag_value: number; cost_value: number | null; oldest: string | null }[] | null>(null);
  useEffect(() => { setRows(null); void (async () => {
    const cid = await companyId(); if (!cid) return;
    const { data } = await supabase.rpc("garment_old", { p_company: cid, p_days: Number(days) });
    setRows((data ?? []) as never);
  })(); }, [days]);
  const total = (rows ?? []).reduce((a, r) => a + r.pieces, 0); const value = (rows ?? []).reduce((a, r) => a + Number(r.tag_value), 0);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.label} title={s.old} sub={rows ? `${s.pcs(total)} · ${lakh(value)}` : undefined} lang={lang} onBack={onBack} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 14, marginTop: -6 }}>
        <Seg items={[["90", s.over(90)], ["180", s.over(180)], ["365", s.over(365)]]} value={days} onChange={setDays} lang={lang} />
      </View>
      {rows === null ? <Loading /> : (
        <FlatList data={rows} keyExtractor={(r) => `${r.party}|${r.name}`} contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
          ListEmptyComponent={<Empty title={s.none} lang={lang} />}
          renderItem={({ item: r, index }) => (
            <Pressable disabled={r.party == null} onPress={() => onOpen(r.party ?? undefined, Number(days), r.name)} style={({ pressed }) => listRow(index, rows.length, pressed)}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 800) }}>{r.name === "Opening stock" ? s.opening : r.name}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>
                  {[lakh(r.tag_value), r.cost_value ? `${s.cost} ${lakh(r.cost_value)}` : null].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Text style={{ fontSize: 16, color: c.ink, fontFamily: font("en", 800) }}>{r.pieces}</Text>
            </Pressable>
          )} />
      )}
    </View>
  );
}

function Suppliers({ lang, onBack }: { lang: Lang; onBack: () => void }) {
  const s = T[lang]; const pb = useBarSpace();
  const [from, setFrom] = useState<"fy" | "90">("fy");
  const [rows, setRows] = useState<{ party: number; name: string; bought: number; sold: number; in_stock: number; days_to_sell: number | null; stock_tag_value: number }[] | null>(null);
  useEffect(() => { setRows(null); void (async () => {
    const cid = await companyId(); if (!cid) return;
    const now = new Date(); const fy = new Date(now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1, 3, 1);
    const d = from === "fy" ? fy : new Date(now.getTime() - 90 * 864e5);
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const { data } = await supabase.rpc("garment_suppliers", { p_company: cid, p_from: iso });
    setRows((data ?? []) as never);
  })(); }, [from]);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.label} title={s.suppliers} sub={s.suppliersSub} lang={lang} onBack={onBack} />
      <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingBottom: 14, marginTop: -6 }}>
        <Seg items={[["fy", s.since], ["90", s.last90]]} value={from} onChange={setFrom} lang={lang} />
      </View>
      {rows === null ? <Loading /> : (
        <FlatList data={rows} keyExtractor={(r) => String(r.party)} contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
          ListEmptyComponent={<Empty title={s.none} lang={lang} />}
          renderItem={({ item: r, index }) => {
            const pct = r.bought ? Math.round((r.sold / r.bought) * 100) : 0;
            return (
              <View style={listRow(index, rows.length, false)}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 800) }}>{r.name}</Text>
                  <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 2, fontFamily: font(lang) }}>
                    {[`${r.bought} ${s.bought}`, `${r.sold} ${s.sold}`, `${r.in_stock} ${s.stockNow}`].join(" · ")}
                  </Text>
                  <View style={{ height: 5, borderRadius: 999, backgroundColor: c.hairline, marginTop: 8 }}><View style={{ width: `${Math.min(100, pct)}%`, height: 5, borderRadius: 999, backgroundColor: pct >= 60 ? c.good : pct >= 30 ? c.orange : c.warn }} /></View>
                </View>
                <View style={{ alignItems: "flex-end", minWidth: 64 }}>
                  <Text style={{ fontSize: 17, color: c.ink, fontFamily: font("en", 900) }}>{pct}%</Text>
                  {r.days_to_sell != null ? <Text style={{ fontSize: 11, color: c.muted, fontFamily: font(lang, 700) }}>{s.sellDays(r.days_to_sell)}</Text> : null}
                </View>
              </View>
            );
          }} />
      )}
    </View>
  );
}

// Camera scanner. expo-camera is only in APKs from 0.2.0 on, so it is loaded carefully: older apps say "update the app".
let cam: any = null;
try { cam = require("expo-camera"); } catch { cam = null; }

function Scanner({ open, lang, onClose, onCode }: { open: boolean; lang: Lang; onClose: () => void; onCode: (code: string) => void }) {
  const s = T[lang];
  const [ok, setOk] = useState<boolean | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (!open) return; done.current = false;
    if (!cam?.Camera?.getCameraPermissionsAsync) { setOk(null); return; }
    void cam.Camera.getCameraPermissionsAsync().then((r: any) => (r.granted ? setOk(true) : cam.Camera.requestCameraPermissionsAsync().then((x: any) => setOk(!!x.granted)))).catch(() => setOk(false));
  }, [open]);
  const View2 = cam?.CameraView;
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {View2 && ok ? (
          <View2 style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["code128", "code39", "code93", "ean13", "ean8", "upc_a", "qr", "codabar", "itf14"] }}
            onBarcodeScanned={(e: { data: string }) => { if (done.current || !e?.data) return; done.current = true; onCode(String(e.data)); }} />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
            <Text style={{ color: "#fff", fontSize: 16, textAlign: "center", fontFamily: font(lang, 700) }}>{!View2 ? s.camOld : ok === false ? s.camNo : ""}</Text>
          </View>
        )}
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 40, alignItems: "center", gap: 16 }}>
          <Text style={{ color: "#fff", fontSize: 14, fontFamily: font(lang, 700) }}>{s.camHint}</Text>
          <Pressable accessibilityLabel="Close" onPress={onClose} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" }}><IconX size={24} /></Pressable>
        </View>
        <View pointerEvents="none" style={{ position: "absolute", top: "35%", left: "12%", right: "12%", height: 140, borderWidth: 2, borderColor: c.orange, borderRadius: 16 }} />
      </View>
    </Modal>
  );
}
