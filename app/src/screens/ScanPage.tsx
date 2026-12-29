// Scan tags onto an invoice, one at a time (decided by Shishir, 22 Dec 2026).
// A small camera window reads ONE tag and stops. Its details show below; nothing is added until "Add to invoice" is pressed.
// The camera starts again only on "Scan next". The invoice's list builds up on the same screen.
import React, { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { IconBack, IconScan, IconX } from "../icons";
import { ScanWindow } from "../scanner";
import { rupees } from "../shop";
import { c, font, type Lang } from "../theme";

export type Piece = { bcn: string | null; item_code: number | null; item_name: string | null; unit: string | null; gst_rate: number | null; tag_price: number | null; sale_rate: number | null; mrp: number | null; p1?: string | null; p2?: string | null; p3?: string | null };
export type Found = { state: "ok" | "sold" | "twice" | "none" | "net" | "needtag"; code: string; piece?: Piece; sold?: string };
export const pieceRate = (p: Piece) => Number(p.tag_price ?? p.sale_rate ?? p.mrp ?? 0);

const T = {
  en: { title: "Scan tags", hint: "Bring one tag inside the window", look: "Checking…", next: "Scan next", start: "Scan a tag", add: "Add to invoice", anyway: "Add anyway", skip: "Skip",
    tag: "Tag", stock: "In stock", sold: (d: string) => `Already sold${d ? " on " + d : ""}`, twice: "Already on this invoice", needtag: "This is the item's own barcode. Its pieces have tags: scan the tag.", none: "This tag is not in Busy", net: "Couldn't check. See the internet and scan again.",
    noRate: "No price on the tag. You can type it on the invoice.", list: (n: number) => `On this invoice · ${n}`, empty: "Pieces you add show here.", done: "Done, back to invoice", remove: "Remove" },
  hi: { title: "टैग स्कैन करें", hint: "एक टैग खिड़की के अंदर लाएँ", look: "देख रहे हैं…", next: "अगला स्कैन", start: "टैग स्कैन करें", add: "बिल में जोड़ें", anyway: "फिर भी जोड़ें", skip: "छोड़ें",
    tag: "टैग", stock: "स्टॉक में है", sold: (d: string) => `पहले ही बिक चुका${d ? " (" + d + ")" : ""}`, twice: "इस बिल में पहले से है", needtag: "यह आइटम का अपना बारकोड है। इसके पीस पर टैग हैं: टैग स्कैन करें।", none: "यह टैग Busy में नहीं है", net: "जाँच नहीं हो पाई। इंटरनेट देखें और फिर स्कैन करें।",
    noRate: "टैग पर रेट नहीं। बिल में लिख सकते हैं।", list: (n: number) => `इस बिल में · ${n}`, empty: "जो पीस जोड़ेंगे, यहाँ दिखेंगे।", done: "हो गया, बिल पर वापस", remove: "हटाएँ" },
};

type Row = { item_name: string; rate: number; qty: number; discount_pct: number; bcn?: string | null };
type Props = { open: boolean; lang: Lang; rows: Row[]; total: number; find: (code: string) => Promise<Found>; onAdd: (p: Piece) => void; onRemove: (i: number) => void; onClose: () => void };

export function ScanPage(p: Props) {
  return (
    <Modal visible={p.open} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={p.onClose}>
      <SafeAreaProvider>{p.open ? <Body {...p} /> : null}</SafeAreaProvider>
    </Modal>
  );
}

function Body({ lang, rows, total, find, onAdd, onRemove, onClose }: Props) {
  const s = T[lang]; const { top, bottom } = useSafeAreaInsets();
  const [mode, setMode] = useState<"scan" | "look" | "stop">("scan");
  const [got, setGot] = useState<Found | null>(null);
  const alive = React.useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  async function read(code: string) {
    setMode("look"); setGot(null);
    const f = await find(code).catch((): Found => ({ state: "net", code }));
    if (alive.current) { setGot(f); setMode("stop"); }
  }
  const next = () => { setGot(null); setMode("scan"); };
  const pc = got?.piece; const rate = pc ? pieceRate(pc) : 0;
  const can = !!pc && (got!.state === "ok" || got!.state === "sold");
  const bad = got && got.state !== "ok";
  const note = !got ? "" : got.state === "sold" ? s.sold(got.sold ?? "") : got.state === "ok" ? (pc?.bcn ? s.stock : "") : s[got.state];
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <View style={{ backgroundColor: c.teal, paddingTop: top + 8, paddingBottom: 12, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Pressable accessibilityLabel="Back" onPress={onClose} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" }}><IconBack /></Pressable>
        <Text style={{ flex: 1, fontSize: 19, color: c.white, fontFamily: font(lang, 800) }}>{s.title}</Text>
        <Text style={{ fontSize: 16, color: c.white, fontFamily: font("en", 800) }}>{rupees(total)}</Text>
      </View>
      <View style={{ margin: 16, marginBottom: 8, height: 180, borderRadius: 16, overflow: "hidden", backgroundColor: "#16211F" }}>
        <ScanWindow on={mode === "scan"} lang={lang} onCode={(x) => void read(x)} />
        {mode === "stop" ? (
          <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(11,30,27,0.86)", alignItems: "center", justifyContent: "center" }}>
            {!can ? <Pressable accessibilityRole="button" onPress={next}
              style={({ pressed }) => ({ height: 54, paddingHorizontal: 26, borderRadius: 14, backgroundColor: c.white, flexDirection: "row", gap: 10, alignItems: "center", opacity: pressed ? 0.85 : 1 })}>
              <IconScan size={22} color={c.teal} /><Text style={{ fontSize: 16, color: c.teal, fontFamily: font(lang, 800) }}>{rows.length || got ? s.next : s.start}</Text></Pressable>
              : <Text style={{ fontSize: 17, color: c.white, fontFamily: font("en", 700) }}>{got!.code}</Text>}
          </View>
        ) : null}
      </View>
      {mode !== "stop" ? <Text style={{ textAlign: "center", fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{mode === "look" ? s.look : s.hint}</Text> : null}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingTop: 8, gap: 12 }}>
        {got ? (
          <View style={{ backgroundColor: c.white, borderRadius: 16, borderWidth: 1.5, borderColor: bad ? c.warn : c.teal, padding: 14, gap: 4 }}>
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
              <Text style={{ flex: 1, fontSize: 16, color: c.ink, fontFamily: font(lang, 800) }}>{pc?.item_name ?? got.code}</Text>
              {pc ? <Text style={{ fontSize: 18, color: c.ink, fontFamily: font("en", 800) }}>{rate ? rupees(rate) : "–"}</Text> : null}
            </View>
            {pc ? <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{[pc.bcn ? `${s.tag} ${pc.bcn}` : null, pc.p1, pc.p2, pc.p3].filter((x) => x && x !== "--").join(" · ")}</Text> : null}
            {note ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: bad ? c.warn : c.teal, fontFamily: font(lang, 700) }}>{note}</Text> : null}
            {can && !rate ? <Text style={{ fontSize: 13, color: c.warn, fontFamily: font(lang, 700) }}>{s.noRate}</Text> : null}
            {can ? (
              <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
                <Pressable accessibilityRole="button" onPress={() => setGot(null)}
                  style={({ pressed }) => ({ flex: 1, height: 50, borderRadius: 12, borderWidth: 1, borderColor: c.borderTeal, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}>
                  <Text style={{ fontSize: 15, color: c.teal, fontFamily: font(lang, 800) }}>{s.skip}</Text></Pressable>
                <Pressable accessibilityRole="button" onPress={() => { onAdd(pc!); setGot(null); }}
                  style={({ pressed }) => ({ flex: 2, height: 50, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
                  <Text style={{ fontSize: 15, color: c.white, fontFamily: font(lang, 800) }}>{got.state === "sold" ? s.anyway : s.add}</Text></Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={{ backgroundColor: c.white, borderRadius: 16, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14 }}>
          <Text style={{ paddingVertical: 12, fontSize: 14, color: c.ink, fontFamily: font(lang, 800) }}>{s.list(rows.length)}</Text>
          {rows.length ? rows.map((l, i) => ({ l, i })).reverse().map(({ l, i }) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderColor: c.hairline, minHeight: 52, paddingVertical: 6 }}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{l.item_name}</Text>
                {l.bcn ? <Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.tag} {l.bcn}</Text> : null}
              </View>
              <Text style={{ fontSize: 14, color: c.ink, fontFamily: font("en", 800) }}>{rupees(Math.round(l.qty * l.rate * (1 - l.discount_pct / 100)))}</Text>
              <Pressable accessibilityLabel={s.remove} onPress={() => onRemove(i)} hitSlop={6} style={{ width: 40, height: 44, alignItems: "center", justifyContent: "center" }}><IconX color={c.muted} size={18} /></Pressable>
            </View>
          )) : <Text style={{ paddingBottom: 14, fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{s.empty}</Text>}
        </View>
      </ScrollView>
      <View style={{ padding: 16, paddingTop: 10, paddingBottom: 14 + bottom, backgroundColor: c.white, borderTopWidth: 1, borderColor: c.border }}>
        <Pressable accessibilityRole="button" onPress={onClose}
          style={({ pressed }) => ({ height: 52, borderRadius: 14, backgroundColor: c.teal, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
          <Text style={{ fontSize: 16, color: c.white, fontFamily: font(lang, 800) }}>{s.done}</Text></Pressable>
      </View>
    </View>
  );
}
