// Quotations (Sales pack): list → S1 customer + date → S2–S5 one fixed entry box above the keyboard
// stepping Item → Qty → Rate → Disc % (the keyboard never closes between steps) → saved quotation → share.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Dimensions, FlatList, Keyboard, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { supabase } from "../api";
import { Card, CardHead, Chip, Header, PageScroll, Row, TopAmount, UnderTop } from "../blocks";
import { IconChat, IconDoc, IconPlus, IconScan, IconX } from "../icons";
import { Btn, Empty, Loading, SearchBox, Seg } from "../kit";
import { PageStack, useBack, useBarSpace, useReturn } from "../nav";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { esc, PDF_CSS, sharePdf } from "../pdf";
import { cleanMobile, companyId, customerGroups, day, keeper, lakh, lastSeen, phoneOf, rupees, todayIso, whatsapp, words, type Party } from "../shop";
import { c, font, type Lang } from "../theme";
import { ErrorLine } from "../ui";
import { BackHeader } from "./Team";
import { Ask } from "../ask";
import { pieceRate, ScanPage, type Found, type Piece } from "./ScanPage";
import { itemByCode } from "./Stock";

const T = {
  en: {
    label: "QUOTATIONS", title: "Quotations", search: "Search customer or number", newQ: "New quotation", none: "No quotations yet",
    noneSub: "Make one in under a minute: pick the customer, then type items one after another.", noPack: "Quotations are not in your packs",
    noPackSub: "Ask your owner to give you the Sales pack.", draft: "Saved in app", inBusy: "In Busy", cancelled: "Cancelled",
    s1: "NEW QUOTATION · CUSTOMER", pickCust: "Who is it for?", findCust: "Search customer, mobile or town", orNew: "Not in Busy? Type the name",
    newCust: (n: string) => `New customer “${n}”`, newTag: "New customer, not in Busy", mobile: "Mobile (for WhatsApp)", date: "Date", today: "Today", next: "Next: add items",
    entry: "NEW QUOTATION", editing: "EDIT QUOTATION", items: (n: number) => `${n} ${n === 1 ? "item" : "items"}`, total: "Total",
    stepItem: "Item", stepQty: "Qty", stepRate: "Rate", stepDisc: "Disc %", typeItem: "Item or code", noItem: "Not in Busy",
    stock: "Stock", lastRate: (r: string, d: string, mine: boolean) => `${mine ? "Their last rate" : "Last sold to another customer at"} ${r}${d}`, busyRate: "Busy rate",
    needRate: "Enter the rate for this item.", nextStep: "Next ›", addLine: "Add", update: "Update", save: "Save quotation", saving: "Saving…", needLine: "Add at least one item.", net: "Couldn't save. Check the internet and try again.",
    tapToEdit: "Tap an item to change it", removeLine: "Remove", noLines: "Items you add show here.",
    view: "QUOTATION", share: "WhatsApp", pdf: "PDF", edit: "Edit", another: "New quotation", gstNote: "Rates include GST.",
    waHead: (shop: string, no: string, d: string) => `*${shop}*\nQuotation ${no} · ${d}`, waTo: (n: string) => `To: ${n}`, waTotal: (t: string) => `*Total: ${t}* (incl. GST)`,
    waValid: (d: string) => `Valid till ${d}.`, waEnd: "Thank you for your enquiry.",
    disc: "disc", qty: "Qty", rate: "Rate", amount: "Amount", back: "Back", change: "Change", validTill: (d: string) => `valid till ${d}`,
    hintItem: "Pick item", hintQty: "1", hintRate: "₹", hintDisc: "0%", beforeGst: "Before GST", gst: (r: string) => `GST${r}`, saveQ: (t: string) => `Save ${t}`,
    note: "Note for customer", addNote: "Add", notePh: "e.g. Delivery in 3 days, prices for cash", rateTheirs: "Rate: their last rate", rateLast: "Rate: last sold at", rateBusy: "Rate: Busy sale rate", rateTyped: "Rate: typed by you",
    incl: (g: string) => `GST ${g}% incl.`, pdfTitle: (n: string) => `Quotation ${n}`,
  },
  hi: {
    label: "कोटेशन", title: "कोटेशन", search: "ग्राहक या नंबर खोजें", newQ: "नया कोटेशन", none: "अभी कोई कोटेशन नहीं",
    noneSub: "एक मिनट में बनाएँ: ग्राहक चुनें, फिर एक के बाद एक आइटम लिखें।", noPack: "कोटेशन आपके पैक में नहीं",
    noPackSub: "मालिक से फ़ोन पर बिक्री पैक माँगें।", draft: "ऐप में सेव", inBusy: "Busy में", cancelled: "रद्द",
    s1: "नया कोटेशन · ग्राहक", pickCust: "किसके लिए है?", findCust: "ग्राहक, मोबाइल या शहर खोजें", orNew: "Busy में नहीं? नाम लिखें",
    newCust: (n: string) => `नया ग्राहक “${n}”`, newTag: "नया ग्राहक, Busy में नहीं", mobile: "मोबाइल (WhatsApp के लिए)", date: "तारीख", today: "आज", next: "आगे: आइटम जोड़ें",
    entry: "नया कोटेशन", editing: "कोटेशन बदलें", items: (n: number) => `${n} आइटम`, total: "कुल",
    stepItem: "आइटम", stepQty: "मात्रा", stepRate: "रेट", stepDisc: "छूट %", typeItem: "आइटम का नाम या कोड लिखें", noItem: "Busy में नहीं है",
    stock: "स्टॉक", lastRate: (r: string, d: string, mine: boolean) => `${mine ? "इनका पिछला रेट" : "किसी और को पिछली बिक्री"} ${r}${d}`, busyRate: "Busy रेट",
    needRate: "इस आइटम का रेट डालें।", nextStep: "आगे ›", addLine: "जोड़ें", update: "बदलें", save: "कोटेशन सेव करें", saving: "सेव हो रहा…", needLine: "कम से कम एक आइटम जोड़ें।", net: "सेव नहीं हुआ। इंटरनेट देखें और फिर कोशिश करें।",
    tapToEdit: "बदलने के लिए आइटम पर टैप करें", removeLine: "हटाएँ", noLines: "जोड़े गए आइटम यहाँ दिखेंगे।",
    view: "कोटेशन", share: "WhatsApp", pdf: "PDF", edit: "बदलें", another: "नया कोटेशन", gstNote: "रेट में GST शामिल है।",
    waHead: (shop: string, no: string, d: string) => `*${shop}*\nकोटेशन ${no} · ${d}`, waTo: (n: string) => `प्रति: ${n}`, waTotal: (t: string) => `*कुल: ${t}* (GST सहित)`,
    waValid: (d: string) => `${d} तक मान्य।`, waEnd: "पूछताछ के लिए धन्यवाद।",
    disc: "छूट", qty: "मात्रा", rate: "रेट", amount: "रकम", back: "वापस", change: "बदलें", validTill: (d: string) => `${d} तक मान्य`,
    hintItem: "आइटम चुनें", hintQty: "1", hintRate: "₹", hintDisc: "0%", beforeGst: "GST से पहले", gst: (r: string) => `GST${r}`, saveQ: (t: string) => `सेव ${t}`,
    note: "ग्राहक के लिए नोट", addNote: "जोड़ें", notePh: "जैसे 3 दिन में डिलीवरी, नकद के दाम", rateTheirs: "रेट: इनका पिछला रेट", rateLast: "रेट: पिछली बिक्री", rateBusy: "रेट: Busy बिक्री रेट", rateTyped: "रेट: आपने लिखा",
    incl: (g: string) => `GST ${g}% सहित`, pdfTitle: (n: string) => `कोटेशन ${n}`,
  },
};

// One flow, three kinds: quotation (Sales pack), sales invoice (Billing pack, prints a receipt at once),
// purchase entry (Barcode pack, prints barcode tags at once). Only the words and a few steps differ.
export type Kind = "quotation" | "invoice" | "purchase";
type Words = typeof T.en;
const O: Record<Exclude<Kind, "quotation">, Record<Lang, Partial<Words> & Record<string, unknown>>> = {
  invoice: {
    en: { label: "INVOICES", title: "Invoices", search: "Search customer or invoice no.", newQ: "New invoice", none: "No invoices yet",
      noneSub: "Pick the customer, scan tags or type items, save, then print on the shop printer.", noPack: "Invoices are not in your packs", noPackSub: "Ask your owner to give you the Billing pack.",
      s1: "NEW INVOICE · CUSTOMER", pickCust: "Who is buying?", entry: "NEW INVOICE", editing: "EDIT INVOICE", view: "INVOICE", another: "New invoice",
      saveQ: (t: string) => `Save ${t}`, pdfTitle: (n: string) => `Invoice ${n}`, waEnd: "Thank you. Please visit again.",
      waHead: (shop: string, no: string, d: string) => `*${shop}*\nInvoice ${no} · ${d}`, draft: "Not printed", queued: "Saved · not in Busy yet",
      howPaid: "How did they pay?", cash: "Cash", upi: "UPI", card: "Card", credit: "Credit", creditNeedsBusy: "Credit needs a customer from Busy. Pick one, or take cash / UPI.",
      printing: "Sending to the shop printer…", printed: "Printed", printFail: "Didn't print", printWait: "Waiting for the shop computer. It prints when Busy Link is on.",
      printAgain: "Print again", saving: "Saving and printing…",
      scan: "Scan tags" },
    hi: { label: "बिल", title: "बिल", search: "ग्राहक या बिल नंबर खोजें", newQ: "नया बिल", none: "अभी कोई बिल नहीं",
      noneSub: "ग्राहक चुनें, टैग स्कैन करें या आइटम लिखें, सेव करें, फिर दुकान के प्रिंटर पर प्रिंट करें।", noPack: "बिल आपके पैक में नहीं", noPackSub: "मालिक से बिलिंग पैक माँगें।",
      s1: "नया बिल · ग्राहक", pickCust: "कौन ख़रीद रहा है?", entry: "नया बिल", editing: "बिल बदलें", view: "बिल", another: "नया बिल",
      saveQ: (t: string) => `सेव ${t}`, pdfTitle: (n: string) => `बिल ${n}`, waEnd: "धन्यवाद। फिर पधारें।",
      waHead: (shop: string, no: string, d: string) => `*${shop}*\nबिल ${no} · ${d}`, draft: "प्रिंट नहीं हुआ", queued: "सेव · अभी Busy में नहीं",
      howPaid: "पैसे कैसे दिए?", cash: "नकद", upi: "UPI", card: "कार्ड", credit: "उधार", creditNeedsBusy: "उधार के लिए Busy का ग्राहक चुनें, या नकद / UPI लें।",
      printing: "दुकान के प्रिंटर पर भेज रहे हैं…", printed: "छप गया", printFail: "नहीं छपा", printWait: "दुकान का कंप्यूटर बंद है। Busy Link चालू होते ही छपेगा।",
      printAgain: "फिर से प्रिंट", saving: "सेव और प्रिंट हो रहा…",
      scan: "टैग स्कैन करें" },
  },
  purchase: {
    en: { label: "PURCHASE", title: "Purchase entry", search: "Search supplier or number", newQ: "New purchase", none: "No purchases yet",
      noneSub: "Pick the supplier, type each item with brand, style and tag price, save, then print the tags.", noPack: "Purchase entry is not in your packs", noPackSub: "Ask your owner to give you the Barcode pack.",
      s1: "NEW PURCHASE · SUPPLIER", pickCust: "Which supplier?", findCust: "Search supplier name or town", orNew: "Type the supplier's name", newCust: (n: string) => `“${n}” is not in Busy. Add this supplier in Busy first.`, newTag: "New supplier, not in Busy",
      mobile: "Supplier bill no. (optional)", note: "Note", notePh: "e.g. Lot from Surat", entry: "NEW PURCHASE", editing: "EDIT PURCHASE", view: "PURCHASE", another: "New purchase",
      stepRate: "Cost", stepDisc: "Tag ₹", hintRate: "₹ cost", hintDisc: "₹ tag", needRate: "Enter the cost price.", rateBusy: "Cost: Busy purchase rate", rateTyped: "Cost: typed by you",
      saveQ: (t: string) => `Save ${t}`, pdfTitle: (n: string) => `Purchase ${n}`, draft: "Not saved", queued: "Saved · not in Busy yet",
      brand: "Brand", style: "Style", design: "Design", more: "Brand · style", tags: (n: number) => `${n} ${n === 1 ? "tag" : "tags"}`,
      printing: "Sending tags to the tag printer…", printed: "Tags printed", printFail: "Tags didn't print", printWait: "Waiting for the shop computer. Tags print when Busy Link is on.",
      printAgain: "Print tags again", saving: "Saving and printing tags…", testTags: "Test tags: the barcode number will match Busy once purchases are written into Busy." },
    hi: { label: "ख़रीद", title: "ख़रीद एंट्री", search: "सप्लायर या नंबर खोजें", newQ: "नई ख़रीद", none: "अभी कोई ख़रीद नहीं",
      noneSub: "सप्लायर चुनें, हर आइटम ब्रांड, स्टाइल और टैग रेट के साथ लिखें, सेव करें, फिर टैग प्रिंट करें।", noPack: "ख़रीद एंट्री आपके पैक में नहीं", noPackSub: "मालिक से बारकोड पैक माँगें।",
      s1: "नई ख़रीद · सप्लायर", pickCust: "कौन सा सप्लायर?", findCust: "सप्लायर का नाम या शहर खोजें", orNew: "सप्लायर का नाम लिखें", newCust: (n: string) => `“${n}” Busy में नहीं है। पहले Busy में यह सप्लायर बनाएँ।`, newTag: "नया सप्लायर, Busy में नहीं",
      mobile: "सप्लायर बिल नंबर (चाहें तो)", note: "नोट", notePh: "जैसे सूरत से आया लॉट", entry: "नई ख़रीद", editing: "ख़रीद बदलें", view: "ख़रीद", another: "नई ख़रीद",
      stepRate: "लागत", stepDisc: "टैग ₹", hintRate: "₹ लागत", hintDisc: "₹ टैग", needRate: "लागत रेट डालें।", rateBusy: "लागत: Busy ख़रीद रेट", rateTyped: "लागत: आपने लिखा",
      saveQ: (t: string) => `सेव ${t}`, pdfTitle: (n: string) => `ख़रीद ${n}`, draft: "सेव नहीं", queued: "सेव · अभी Busy में नहीं",
      brand: "ब्रांड", style: "स्टाइल", design: "डिज़ाइन", more: "ब्रांड · स्टाइल", tags: (n: number) => `${n} टैग`,
      printing: "टैग प्रिंटर पर भेज रहे हैं…", printed: "टैग छप गए", printFail: "टैग नहीं छपे", printWait: "दुकान का कंप्यूटर बंद है। Busy Link चालू होते ही टैग छपेंगे।",
      printAgain: "टैग फिर से प्रिंट", saving: "सेव और टैग प्रिंट हो रहे…", testTags: "टेस्ट टैग: ख़रीद Busy में जाने लगेगी तब बारकोड नंबर Busy से मिलेगा।" },
  },
};
type W = Words & { queued?: string; howPaid?: string; cash?: string; upi?: string; card?: string; credit?: string; creditNeedsBusy?: string; printing?: string; printed?: string; printFail?: string; printWait?: string; printAgain?: string;
  brand?: string; style?: string; design?: string; more?: string; tags?: (n: number) => string; testTags?: string;
  scan?: string };
const words_ = (kind: Kind, lang: Lang): W => (kind === "quotation" ? T[lang] : { ...T[lang], ...(O[kind][lang] as Partial<W>) }) as W;

export type Line = { item_code: number | null; item_name: string; unit: string | null; qty: number; rate: number; rate_from_busy: number | null; discount_pct: number; gst_rate: number | null;
  p1?: string | null; p2?: string | null; p3?: string | null; tag_price?: number | null; labels?: number | null; bcn?: string | null };
type Doc = { id: string; app_no: string | null; party_code: number | null; party_name: string; party_mobile: string | null; doc_date: string; status: string; total: number | null; created_at: string; notes?: string | null; valid_days?: number | null; busy_vch_no?: string | null; busy_error?: string | null };
type Cust = { code: number | null; name: string; mobile: string | null };
type V = { k: "list" } | { k: "party"; first?: boolean; edit?: Doc & { lines: Line[] } } | { k: "entry"; first?: boolean; cust: Cust; date: string; lines: Line[]; id?: string; no?: string | null; notes?: string | null } | { k: "view"; id: string };

// Each line is rounded to whole rupees and the total is the sum of the lines, so they always agree (the server does the same).
const amountOf = (l: Line) => Math.round(l.qty * l.rate * (1 - l.discount_pct / 100));
const totalOf = (ls: Line[]) => ls.reduce((a, l) => a + amountOf(l), 0);
// Rates include GST: the part that is GST, line by line.
const gstOf = (ls: Line[]) => Math.round(ls.reduce((a, l) => a + (l.gst_rate ? amountOf(l) - amountOf(l) / (1 + Number(l.gst_rate) / 100) : 0), 0) * 100) / 100;
const VALID_DAYS = 7;
const plusDays = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const paise = (n: number) => "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (s: string) => { const n = Number(s.replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : 0; };
const fmtQty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, ""));

// Three ways in: Saved bills (a list with tabs for the kinds this person has), Create (startNew: straight to "who is it for?"),
// and a quotation for a customer already open (start). `first` marks the page it opened on: back from there leaves (onBack).
export function QuotesFlow({ lang, shop, allowed, start, startNew, onFull, kinds, kind: kind0 = kinds?.[0] ?? "quotation", onBack }: { lang: Lang; shop: string; allowed: boolean; start?: Party | null; startNew?: boolean; onFull: (on: boolean) => void; kinds?: Kind[]; kind?: Kind; onBack?: () => void }) {
  const [kind, setKind] = useState<Kind>(kind0);
  const [v, setV] = useState<V>(start ? { k: "entry", first: true, cust: { code: start.code, name: start.name, mobile: phoneOf(start) }, date: todayIso(), lines: [] } : startNew ? { k: "party", first: true } : { k: "list" });
  useEffect(() => { onFull(v.k === "entry" || v.k === "party"); return () => onFull(false); }, [v.k, onFull]);
  const leave = (first?: boolean) => (first && onBack ? onBack() : setV({ k: "list" }));
  const s = words_(kind, lang);
  if (!allowed) return <View style={{ flex: 1, backgroundColor: c.page }}><Header label={s.label} title={s.title} lang={lang} /><Empty title={s.noPack} sub={s.noPackSub} lang={lang} /></View>;
  if (v.k === "party") return <PartyStep kind={kind} lang={lang} edit={v.edit} onBack={() => (v.edit ? setV({ k: "entry", first: v.first, cust: { code: v.edit.party_code, name: v.edit.party_name, mobile: v.edit.party_mobile }, date: v.edit.doc_date, lines: v.edit.lines, id: v.edit.id || undefined, no: v.edit.app_no, notes: v.edit.notes }) : leave(v.first))}
    onNext={(cust, date) => setV({ k: "entry", first: v.first, cust, date, lines: v.edit?.lines ?? [], id: v.edit?.id || undefined, no: v.edit?.app_no, notes: v.edit?.notes })} />;
  if (v.k === "entry") return <Entry kind={kind} shop={shop} lang={lang} init={v} onBack={() => (v.id ? setV({ k: "view", id: v.id }) : leave(v.first))}
    onParty={(lines, notes) => setV({ k: "party", first: v.first, edit: { id: v.id ?? "", app_no: v.no ?? null, party_code: v.cust.code, party_name: v.cust.name, party_mobile: v.cust.mobile, doc_date: v.date, status: "draft", total: null, created_at: "", notes, lines } })}
    onSaved={(id) => setV({ k: "view", id })} />;
  const pages = [{ key: "list", el: <QuoteList key={kind} kind={kind} kinds={kinds} onKind={setKind} lang={lang} onBack={onBack} onNew={() => setV({ k: "party" })} onOpen={(id) => setV({ k: "view", id })} /> as React.ReactNode }];
  if (v.k === "view") pages.push({ key: v.id, el: <QuoteView kind={kind} id={v.id} lang={lang} shop={shop} onBack={() => setV({ k: "list" })} onNew={() => setV({ k: "party" })}
    onEdit={(d) => setV({ k: "entry", cust: { code: d.party_code, name: d.party_name, mobile: d.party_mobile }, date: d.doc_date, lines: d.lines, id: d.id, no: d.app_no, notes: d.notes })} /> });
  return <PageStack pages={pages} />;
}

export const KIND_TAB: Record<Lang, Record<Kind, string>> = { en: { invoice: "Invoices", quotation: "Quotations", purchase: "Purchases" }, hi: { invoice: "बिल", quotation: "कोटेशन", purchase: "ख़रीद" } };
function QuoteList({ kind, kinds, onKind, lang, onNew, onOpen, onBack }: { kind: Kind; kinds?: Kind[]; onKind: (k: Kind) => void; lang: Lang; onNew: () => void; onOpen: (id: string) => void; onBack?: () => void }) {
  const s = words_(kind, lang); const pb = useBarSpace();
  const [q, setQ] = useState(""); const [rows, setRows] = useState<Doc[] | null>(() => lastSeen<Doc[]>(`docs:${kind}`)); const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const keep = keeper();
    let r = supabase.from("documents").select("id,app_no,party_code,party_name,party_mobile,doc_date,status,total,created_at,busy_vch_no,busy_error").eq("kind", kind);
    for (const w of words(q)) r = r.or(`party_name.ilike.%${w}%,app_no.ilike.%${w}%`);
    const { data } = await r.order("created_at", { ascending: false }).limit(60);
    if (!q && data) keep(`docs:${kind}`, data);
    setRows((data ?? []) as Doc[]);
  }, [q, kind]);
  useEffect(() => { const t = setTimeout(() => void load(), q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  // purchases: tags with Busy's numbers wait here until staff print them all together
  const [held, setHeld] = useState<{ purchases: number; tags: number } | null>(null); const [sure, setSure] = useState(false); const [sent, setSent] = useState<string | null>(null);
  const loadHeld = useCallback(async () => { if (kind !== "purchase") return; const { data } = await supabase.rpc("held_tags"); setHeld((data as { purchases: number; tags: number } | null) ?? null); }, [kind]);
  useEffect(() => { void loadHeld(); const t = setInterval(() => void loadHeld(), 15000); return () => clearInterval(t); }, [loadHeld]);
  useReturn(() => { void load(); void loadHeld(); });
  async function printHeld() {
    const { data, error } = await supabase.rpc("print_held_tags"); setSure(false);
    const n = (data as { purchases?: number } | null)?.purchases ?? 0;
    setSent(error ? (lang === "hi" ? "नहीं भेज पाए। फिर कोशिश करें।" : "Could not send. Try again.") : lang === "hi" ? `${n} ख़रीद के टैग प्रिंटर पर भेजे।` : `Tags of ${n} ${n === 1 ? "purchase" : "purchases"} sent to the tag printer.`);
    void loadHeld();
  }
  const heldBar = kind === "purchase" && ((held && held.tags > 0) || sent) ? (
    <View style={{ marginHorizontal: 16, marginTop: 10, marginBottom: 4, padding: 14, borderRadius: 14, backgroundColor: c.white, borderWidth: 1, borderColor: c.borderTeal, gap: 10 }}>
      {held && held.tags > 0 ? <>
        <Text style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 800) }}>{lang === "hi" ? `${held.tags} टैग छपने बाकी · ${held.purchases} ख़रीद` : `${held.tags} tags waiting · ${held.purchases} ${held.purchases === 1 ? "purchase" : "purchases"}`}</Text>
        {sure ? <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn text={lang === "hi" ? `हाँ, ${held.tags} टैग छापें` : `Yes, print ${held.tags} tags`} onPress={() => void printHeld()} lang={lang} style={{ flex: 1.6 }} />
          <Btn tone="line" text={lang === "hi" ? "नहीं" : "No"} onPress={() => setSure(false)} lang={lang} style={{ flex: 1 }} />
        </View> : <Btn text={lang === "hi" ? "सब टैग छापें" : "Print all tags"} onPress={() => { setSent(null); setSure(true); }} lang={lang} />}
      </> : null}
      {sent ? <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{sent}</Text> : null}
    </View>) : null;
  const status = (d: Doc) => d.status === "cancelled" ? <Chip text={s.cancelled} tone="grey" lang={lang} /> : d.status === "draft" ? <Chip text={s.draft} tone="orange" lang={lang} />
    : d.status === "queued" && d.busy_error ? <Chip text={lang === "hi" ? "Busy में नहीं गया" : "Did not reach Busy"} tone="orange" lang={lang} />
    : d.status === "queued" && s.queued ? <Chip text={s.queued} tone="teal" lang={lang} /> : <Chip text={d.busy_vch_no ? `${s.inBusy} · ${d.busy_vch_no}` : s.inBusy} tone="teal" lang={lang} />;
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={s.label} title={kinds ? (lang === "hi" ? "सेव किए बिल" : "Saved bills") : s.title} onBack={onBack} lang={lang}><SearchBox value={q} onChange={setQ} placeholder={s.search} lang={lang} /></Header>
      <UnderTop>
        {kinds && kinds.length > 1 ? <View style={{ marginBottom: 10 }}><Seg items={kinds.map((k) => [k, KIND_TAB[lang][k]] as [Kind, string])} value={kind} onChange={onKind} lang={lang} onTeal={false} /></View> : null}
        <Btn text={s.newQ} icon={<IconPlus size={18} />} onPress={onNew} lang={lang} />
      </UnderTop>
      {rows === null ? <Loading /> : (
        <FlatList data={rows} keyExtractor={(d) => d.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: pb, paddingTop: 8 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} colors={[c.teal]} />}
          ListHeaderComponent={heldBar}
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

function PartyStep({ kind, lang, edit, onBack, onNext }: { kind: Kind; lang: Lang; edit?: Doc & { lines: Line[] }; onBack: () => void; onNext: (cust: Cust, date: string) => void }) {
  const s = words_(kind, lang); const buy = kind === "purchase";
  const [q, setQ] = useState(""); const [rows, setRows] = useState<Party[]>([]); const [none, setNone] = useState("");   // the typed supplier Busy does not have
  const [cust, setCust] = useState<Cust | null>(edit ? { code: edit.party_code, name: edit.party_name, mobile: edit.party_mobile } : null);
  const [mobile, setMobile] = useState(edit?.party_mobile ?? ""); const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) { setRows([]); return; }
      // suppliers: any Busy account. customers: the customer groups with their dues first, then any other Busy account (a shop also sells to its suppliers)
      const cid = await companyId(), groups = buy ? [] : await customerGroups();
      const find = <T extends { or: (f: string) => T }>(r: T) => { for (const w of words(q)) { const d = w.replace(/\D/g, ""); r = d.length >= 4 && d.length === w.length ? r.or(`mobile.ilike.%${d}%,whatsapp.ilike.%${d}%`) : r.or(`name.ilike.%${w}%,station.ilike.%${w}%`); } return r; };
      const inList = `(${groups.map((g) => `"${g.replace(/"/g, "")}"`).join(",")})`;
      const main = buy ? supabase.from("busy_accounts").select("code,name,group_name,mobile,whatsapp,station").eq("company_id", cid ?? "").not("retired", "is", true)
        : supabase.from("busy_dues").select("code,name,group_name,mobile,whatsapp,station,balance,last_date").eq("company_id", cid ?? "").in("group_name", groups);
      const [a, b] = await Promise.all([find(main).order("name").limit(25),
        buy ? Promise.resolve({ data: [] as unknown[] }) : find(supabase.from("busy_accounts").select("code,name,group_name,mobile,whatsapp,station").eq("company_id", cid ?? "").not("retired", "is", true).not("group_name", "in", inList)).order("name").limit(10)]);
      setRows([...((a.data ?? []) as Party[]), ...((b.data ?? []) as Party[]).map((x) => ({ ...x, balance: 0, last_date: null, other: true }))] as Party[]);
      setNone(!a.error && !(a.data ?? []).length ? q : "");
    }, 220);
    return () => clearTimeout(t);
  }, [q]);
  function next() {
    if (!cust) return;
    if (buy) { onNext({ ...cust, mobile: mobile.trim() || null }, edit?.doc_date || todayIso()); return; }
    const m = mobile.trim() ? cleanMobile(mobile) : null;
    if (mobile.trim() && !m) { setErr(lang === "hi" ? "10 अंक का मोबाइल नंबर डालें।" : "Enter a 10-digit mobile number."); return; }
    onNext({ ...cust, mobile: m }, edit?.doc_date || todayIso());
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <BackHeader label={s.s1} title={cust ? cust.name : s.pickCust} sub={`${s.date}: ${day(edit?.doc_date || todayIso(), true)}`} onBack={onBack} lang={lang}>
        {cust ? undefined : <SearchBox value={q} onChange={setQ} placeholder={s.findCust} lang={lang} autoFocus />}
      </BackHeader>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        {cust ? (
          <View style={{ margin: 16, gap: 12 }}>
            <View style={{ padding: 14, borderRadius: 14, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ flex: 1 }}><Text style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{cust.name}</Text>{cust.code == null ? <Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.newTag}</Text> : null}</View>
              <Pressable accessibilityLabel="Change" onPress={() => setCust(null)} style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}><IconX color={c.muted} size={18} /></Pressable>
            </View>
            <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang, 800) }}>{s.mobile}</Text>
            <TextInput value={mobile} onChangeText={(x) => { setMobile(x); setErr(null); }} keyboardType={buy ? "default" : "phone-pad"} maxLength={buy ? 30 : 14} placeholderTextColor={c.muted} placeholder={buy ? "e.g. 1452" : "98xxxxxxxx"}
              style={{ height: 50, borderRadius: 12, borderWidth: 1, borderColor: c.borderTeal, backgroundColor: c.white, paddingHorizontal: 14, fontSize: 18, color: c.ink, fontFamily: font("en", 700), outlineWidth: 0 }} />
            <ErrorLine text={err} lang={lang} />
            <Btn text={s.next} onPress={next} lang={lang} />
          </View>
        ) : (
          <View style={{ marginHorizontal: 16 }}>
            {buy ? <Text style={{ marginTop: 14, fontSize: 13, lineHeight: 19, color: q.trim() && none === q ? c.warn : c.muted, fontFamily: font(lang, q.trim() && none === q ? 700 : 400) }}>{q.trim() && none === q ? s.newCust(q.trim()) : s.orNew}</Text>
            : q.trim().length >= 2 ? (
              <Pressable onPress={() => { setCust({ code: null, name: q.trim(), mobile: null }); setMobile(""); }}
                style={{ marginTop: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: c.borderTeal, backgroundColor: c.white, flexDirection: "row", alignItems: "center", gap: 10 }}>
                <IconPlus color={c.teal} size={18} /><Text style={{ flex: 1, fontSize: 14, color: c.teal, fontFamily: font(lang, 800) }}>{s.newCust(q.trim())}</Text>
              </Pressable>
            ) : <Text style={{ marginTop: 14, fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{s.orNew}</Text>}
            {rows.length ? (
              <View style={{ marginTop: 12, borderRadius: 14, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: c.white }}>
                {rows.map((p, i) => (
                  <Pressable key={`${p.code}-${i}`} onPress={() => { setCust({ code: p.code, name: p.name, mobile: buy ? null : phoneOf(p) }); setMobile(buy ? "" : phoneOf(p) ?? ""); }}
                    style={({ pressed }) => ({ paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.hairline, backgroundColor: pressed ? c.page : c.white, flexDirection: "row", alignItems: "center", gap: 10 })}>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{p.name}</Text>
                      <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{[(p as Party & { other?: boolean }).other ? p.group_name : null, p.station, phoneOf(p)].filter(Boolean).join(" · ")}</Text>
                    </View>
                    {!buy && Number(p.balance) > 0.99 ? <Text style={{ fontSize: 12, color: c.muted, fontFamily: font("en", 700) }}>{lakh(Number(p.balance))}</Text> : null}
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

type Item = { code: number; name: string; alias: string | null; unit: string | null; sale_rate: number | null; mrp: number | null; gst_rate: number | null; stock?: number; tagged?: boolean };
type Step = "item" | "qty" | "rate" | "disc" | "p1" | "p2" | "p3";

// What the shop printer gets. Built the same way for the first print and for "Print again".
const PAY_L: Record<string, Record<Lang, string>> = { cash: { en: "Cash", hi: "नकद" }, upi: { en: "UPI", hi: "UPI" }, card: { en: "Card", hi: "कार्ड" }, credit: { en: "Credit", hi: "उधार" } };
async function shopDetails(fallback: string) {
  const { data } = await supabase.from("client_settings").select("shop_name,address").maybeSingle();
  const st = (data ?? {}) as { shop_name?: string | null; address?: string | null };
  return { name: st.shop_name || fallback, address: st.address || null };
}
async function printPayload(kind: Kind, shop: string, d: { app_no: string | null; doc_date: string; party_name: string; party_mobile: string | null; pay_mode?: string | null }, lines: Line[], copy = false) {
  const sh = await shopDetails(shop);
  if (kind === "purchase") {
    const code = (d.app_no ?? "").replace(/[^0-9A-Z]/gi, "");
    return { shop: sh.name, shop_short: sh.name.slice(0, 24),
      labels: lines.map((l, i) => ({ bcn: `${code}-${i + 1}`, name: l.item_name, p1: l.p1 ?? null, p2: l.p2 ?? null, p3: l.p3 ?? null, price: l.tag_price ?? null, count: Math.max(1, Math.round(l.labels ?? l.qty)) })) };
  }
  const { data: me } = await supabase.rpc("my_profile");
  const now = new Date();
  return { copy, shop: sh, made_by: (me as { name?: string } | null)?.name ?? null,
    doc: { app_no: d.app_no, date_text: `${day(d.doc_date, true)}, ${now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`, party_name: d.party_name, party_mobile: d.party_mobile,
      total: totalOf(lines), tax_total: gstOf(lines), pay_mode: d.pay_mode ?? null, pay_mode_text: d.pay_mode ? PAY_L[d.pay_mode]?.en ?? d.pay_mode : null },
    lines: lines.map((l) => ({ item_name: l.item_name, qty: l.qty, unit: l.unit, rate: l.rate, discount_pct: l.discount_pct })) };
}
// What the pop-ups after "Save" say, per kind.
const Q: Record<Lang, { save: Record<Kind, string>; sub: (who: string, n: number, t: string) => string; yes: string; back: string; pick: string; saved: (no: string) => string; print: string; printTags: (n: number) => string; on: string; onTags: string; doPrint: string; notNow: string; printNow: Record<Kind, string>; fail: string }> = {
  en: { save: { quotation: "Save this quotation?", invoice: "Save this invoice?", purchase: "Save this purchase?" }, sub: (w, n, t) => `${w} · ${n} ${n === 1 ? "item" : "items"} · ${t}`, yes: "Save", back: "Go back",
    pick: "Pick how they paid.", saved: (no) => `Saved ${no}`, print: "Print it now?", printTags: (n) => `Print ${n} ${n === 1 ? "tag" : "tags"} now?`, on: "On the shop printer", onTags: "On the tag printer", doPrint: "Print", notNow: "Not now",
    printNow: { quotation: "Print", invoice: "Print", purchase: "Print tags" }, fail: "Couldn't send to the printer. Check the internet and try again." },
  hi: { save: { quotation: "यह कोटेशन सेव करें?", invoice: "यह बिल सेव करें?", purchase: "यह ख़रीद सेव करें?" }, sub: (w, n, t) => `${w} · ${n} आइटम · ${t}`, yes: "सेव", back: "वापस",
    pick: "पैसे कैसे दिए, चुनें।", saved: (no) => `${no} सेव हो गया`, print: "अभी प्रिंट करें?", printTags: (n) => `${n} टैग अभी प्रिंट करें?`, on: "दुकान के प्रिंटर पर", onTags: "टैग प्रिंटर पर", doPrint: "प्रिंट", notNow: "अभी नहीं",
    printNow: { quotation: "प्रिंट", invoice: "प्रिंट", purchase: "टैग प्रिंट" }, fail: "प्रिंटर तक नहीं पहुँचा। इंटरनेट देखें और फिर कोशिश करें।" },
};
// documents saved a moment ago: their screen opens with the "Print it now?" question
const askPrint = new Set<string>();
// the print job of a document just saved, so its screen can show "Printed" / "Didn't print"
const lastJob = new Map<string, number>();

// Keyboard height, worked out so it is right whether or not the window itself shrank for the keyboard.
function useKeyboardPad() {
  const [pad, setPad] = useState(0); const full = useRef(0); const now = useRef(0);
  useEffect(() => {
    const a = Keyboard.addListener("keyboardDidShow", (e) => {
      // The app draws to the very bottom of the screen (edge to edge), so measure from the keyboard's top edge
      // to the bottom of the screen. Its reported height leaves out the phone's own button strip, which cut the box.
      setTimeout(() => {
        const shrank = full.current - now.current > 80;
        const fromTop = Dimensions.get("screen").height - e.endCoordinates.screenY;
        setPad(shrank ? 0 : Math.max(e.endCoordinates.height, fromTop));
      }, 30);
    });
    const b = Keyboard.addListener("keyboardDidHide", () => setPad(0));
    return () => { a.remove(); b.remove(); };
  }, []);
  const onLayout = (h: number) => { now.current = h; if (h > full.current) full.current = h; };
  return { pad, onLayout };
}

const NO_SEARCH: Record<Lang, string> = { en: "Could not search Busy's items. Check the internet and type again.", hi: "Busy के आइटम नहीं खोज पाए। इंटरनेट देखें और फिर लिखें।" };
const TAG_SAY: Record<Lang, Record<Found["state"], (d: string) => string>> = {
  en: { ok: () => "Tap to add this piece", sold: (d) => `Already sold${d ? " on " + d : ""}`, twice: () => "Already on this invoice", none: () => "No such tag in Busy", net: () => "Couldn't check. See the internet and try again.", needtag: () => "This is the item's barcode, not a tag" },
  hi: { ok: () => "जोड़ने के लिए दबाएँ", sold: (d) => `पहले ही बिक चुका${d ? " (" + d + ")" : ""}`, twice: () => "इस बिल में पहले से है", none: () => "Busy में ऐसा टैग नहीं", net: () => "जाँच नहीं हो पाई। इंटरनेट देखें, फिर कोशिश करें।", needtag: () => "यह आइटम का बारकोड है, टैग नहीं" },
};
function Entry({ kind, shop, lang, init, onBack: goBack, onSaved, onParty }: { kind: Kind; shop: string; lang: Lang; init: { cust: Cust; date: string; lines: Line[]; id?: string; no?: string | null; notes?: string | null }; onBack: () => void; onSaved: (id: string) => void; onParty: (lines: Line[], notes: string | null) => void }) {
  const s = words_(kind, lang); const { bottom } = useSafeAreaInsets();
  const buy = kind === "purchase"; const sale = kind === "invoice";
  const [p1, setP1] = useState(""); const [p2, setP2] = useState(""); const [p3, setP3] = useState("");
  const [asking, setAsking] = useState(false); const [pay, setPay] = useState<string | null>(null);
  const savedId = useRef<string | null>(init.id ?? null); // a retry after a failed save changes the same document, never makes a second one
  const [scanOpen, setScanOpen] = useState(false);
  const linesRef = useRef<Line[]>([]);
  const [notes, setNotes] = useState(init.notes ?? ""); const [noteOpen, setNoteOpen] = useState(!!init.notes);
  const [rateFrom, setRateFrom] = useState<string | null>(null);
  // leaving with typed items asks first: they are not saved anywhere yet
  const onBack = () => {
    if (init.id ? lines === init.lines : !lines.length) { goBack(); return; }
    Alert.alert(lang === "hi" ? "बिना सेव किए बाहर जाएँ?" : "Leave without saving?", lang === "hi" ? "जो आइटम आपने डाले हैं वे हट जाएँगे।" : "The items you added will be lost.",
      [{ text: lang === "hi" ? "यहीं रहें" : "Stay here", style: "cancel" }, { text: lang === "hi" ? "बाहर जाएँ" : "Leave", style: "destructive", onPress: goBack }]);
  };
  useBack(true, onBack);
  const [lines, setLines] = useState<Line[]>(init.lines);
  const [step, setStep] = useState<Step>("item");
  const [text, setText] = useState("");
  const [item, setItem] = useState<Item | null>(null);
  const [qty, setQty] = useState(""); const [rate, setRate] = useState(""); const [disc, setDisc] = useState("");
  const [hint, setHint] = useState<string | null>(null); const [busyRate, setBusyRate] = useState<number | null>(null);
  const [found, setFound] = useState<Item[]>([]); const [foundFor, setFoundFor] = useState(""); const [findErr, setFindErr] = useState(false); /* foundFor = the typed text these results belong to */ const [editAt, setEditAt] = useState<number | null>(null);
  // an item with tags was picked: the box now takes a tag number (or the scan button) until the piece is added
  const [tagFor, setTagFor] = useState<Item | null>(null); const [tagHit, setTagHit] = useState<Found | null>(null);
  const [saving, setSaving] = useState(false); const [err, setErr] = useState<string | null>(null); const [boxErr, setBoxErr] = useState<string | null>(null);
  const input = useRef<TextInput>(null); const listRef = useRef<ScrollView>(null);
  const { pad, onLayout } = useKeyboardPad();
  const cidRef = useRef<string | null>(null);
  useEffect(() => { void companyId().then((x) => { cidRef.current = x; }); }, []);
  // a slow answer about one item must never change the rate of the next one, nor a rate already typed
  const pickNo = useRef(0); const rateNow = useRef(""); rateNow.current = rate;

  // item search while typing
  useEffect(() => {
    if (step !== "item") return;
    const ws = words(text);
    if (!ws.length) { setFound([]); setTagHit(null); return; }
    let live = true;
    const t = setTimeout(async () => {
      if (tagFor) { const hit = await findTag(text.trim()); if (live) { setFound([]); setTagHit(hit); setFindErr(false); setFoundFor(text); } return; }
      const cid = await companyId(); if (!cid) { if (live) setFound([]); return; }
      let r = supabase.from("busy_items").select("code,name,alias,unit,sale_rate,mrp,gst_rate").eq("company_id", cid).not("retired", "is", true);
      for (const w of ws) r = r.or(`name.ilike.%${w}%,alias.ilike.%${w}%,print_name.ilike.%${w}%`);
      const { data, error } = await r.order("name").limit(12);
      const its = (data ?? []) as Item[];
      if (its.length) {
        const { data: st } = await supabase.from("busy_stock").select("item_code,godown_code,qty").eq("company_id", cid).in("item_code", its.map((i) => i.code));
        // Busy keeps a godown-0 row = all godowns together; use it when present, else add the godowns up (as on the Stock page)
        const m = new Map<number, number>(); const all = new Set((st ?? []).filter((x) => x.godown_code === 0).map((x) => x.item_code as number));
        (st ?? []).forEach((x) => { const k = x.item_code as number; if (!all.has(k) || x.godown_code === 0) m.set(k, (m.get(k) ?? 0) + Number(x.qty)); });
        its.forEach((i) => { i.stock = m.get(i.code); });
        if (sale) { const { data: tg } = await supabase.rpc("tagged_items", { p_company: cid, p_codes: its.map((i) => i.code) }); its.forEach((i) => { i.tagged = ((tg ?? []) as number[]).includes(i.code); }); }
      }
      // no such item: maybe a tag number typed by hand
      let hit: Found | null = null;
      if (sale && !its.length && !error && ws.length === 1 && text.trim().length >= 4) { const h = await findTag(text.trim()); if (h.state !== "none" && h.state !== "net") hit = h; }
      if (live) { setTagHit(hit); setFound(its); setFoundFor(text); setFindErr(!!error); }
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [text, step, tagFor]); // eslint-disable-line react-hooks/exhaustive-deps

  const focus = () => setTimeout(() => input.current?.focus(), 30);
  async function pickItem(it: Item) {
    if (sale && it.tagged) { setTagFor(it); setFound([]); setTagHit(null); setText(""); setBoxErr(null); focus(); return; }
    const me = ++pickNo.current;
    setItem(it); setFound([]); setStep("qty"); setText(""); setQty(""); setHint(null);
    if (buy) {
      // purchase: tag price from Busy's sale rate / MRP. The cost is locked in the database: only the owner gets it, through item_costs; staff type it.
      setBusyRate(null); setRate(""); setRateFrom(null);
      const tag = it.sale_rate ?? it.mrp ?? null; setDisc(tag ? String(tag) : "");
      setP1(""); setP2(""); setP3(""); focus();
      const cid = cidRef.current; if (!cid) return;
      const { data } = await supabase.rpc("item_costs", { p_company: cid, p_codes: [it.code] });
      const cost = Number((data as Record<string, number> | null)?.[String(it.code)] ?? 0);
      if (me !== pickNo.current) return;
      if (cost > 0) { setBusyRate(cost); setRate((x) => x || String(cost)); setRateFrom(s.rateBusy); }
      return;
    }
    const base = it.sale_rate || it.mrp || null; setBusyRate(base);
    setRate(base ? String(base) : ""); setDisc(""); setRateFrom(base ? s.rateBusy : null);
    focus();
    if (cidRef.current) {
      const { data } = await supabase.rpc("last_sale_rate", { p_company: cidRef.current, p_item: it.code, p_party: init.cust.code });
      const lr = data as { rate?: number; disc?: number; date?: string; mine?: boolean } | null;
      if (me !== pickNo.current) return;
      // Only this customer's own last rate is filled in. Another customer's rate is shown, never used
      // (a fan billed by mistake at 357 came up as the price for everyone, 30 Dec 2026) unless Busy has no price at all.
      if (lr && lr.rate && (lr.mine || !base) && rateNow.current === (base ? String(base) : "")) {
        setRate(String(lr.rate)); setDisc(lr.disc ? String(lr.disc) : ""); setRateFrom(lr.mine ? s.rateTheirs : s.rateLast);
      }
      if (lr && lr.rate) setHint(s.lastRate(rupees(lr.rate), lr.disc ? ` − ${lr.disc}%` : "", !!lr.mine) + ` · ${day(lr.date)}`);
    }
  }
  linesRef.current = lines;
  function addPiece(pc: Piece) {
    const rate = pieceRate(pc);
    setLines((l) => [...l, { item_code: pc.item_code, item_name: pc.item_name ?? String(pc.bcn), unit: pc.unit, qty: 1, rate,
      rate_from_busy: rate || null, discount_pct: 0, gst_rate: pc.gst_rate, bcn: pc.bcn, p1: pc.p1 ?? null, p2: pc.p2 ?? null, p3: pc.p3 ?? null }]);
  }
  const tagOther = (h: Found | null) => !!(tagFor && h?.piece && h.piece.item_code !== tagFor.code);
  function addTag() {
    const h = tagHit; if (!h) return;
    if (h.state !== "ok" || tagOther(h) || !h.piece) return;
    if (!(pieceRate(h.piece) > 0)) { setBoxErr(lang === "hi" ? "इस टैग पर रेट नहीं है।" : "This tag has no price in Busy."); return; }
    addPiece(h.piece); setText(""); setTagHit(null); setFound([]); setBoxErr(null); focus();
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  }
  // looks one scanned tag up; adding it is the person's choice on the scan screen
  async function findTag(code: string): Promise<Found> {
    if (linesRef.current.some((l) => l.bcn && l.bcn.toUpperCase() === code.toUpperCase())) return { state: "twice", code };
    const cid = cidRef.current ?? (await companyId());
    if (!cid) return { state: "net", code };
    const { data, error } = await supabase.rpc("invoice_piece", { p_company: cid, p_bcn: code });
    if (error) return { state: "net", code };
    const pc = data as (Piece & { qty: number; sold_count: number; sold_date: string | null }) | null;
    if (pc) return Number(pc.qty) <= 0 && Number(pc.sold_count) > 0 ? { state: "sold", code, piece: pc, sold: pc.sold_date ? day(pc.sold_date) : "" } : { state: "ok", code, piece: pc };
    // not a tagged piece: maybe the item's own barcode (alias)
    const icode = await itemByCode(code);
    if (icode == null) return { state: "none", code };
    const [{ data: it }, tg] = await Promise.all([supabase.from("busy_items").select("code,name,unit,sale_rate,mrp,gst_rate").eq("company_id", cid).eq("code", icode).maybeSingle(),
      supabase.rpc("tagged_items", { p_company: cid, p_codes: [icode] })]);
    if (tg.error) return { state: "net", code };
    if (((tg.data ?? []) as number[]).includes(icode)) return { state: "needtag", code };
    return it ? { state: "ok", code, piece: { bcn: null, item_code: it.code, item_name: it.name, unit: it.unit, gst_rate: it.gst_rate, tag_price: null, sale_rate: it.sale_rate, mrp: it.mrp } } : { state: "none", code };
  }
  function reset() { pickNo.current++; setBoxErr(null); setTagFor(null); setTagHit(null); setItem(null); setStep("item"); setText(""); setQty(""); setRate(""); setDisc(""); setP1(""); setP2(""); setP3(""); setHint(null); setEditAt(null); setFound([]); typedOn.current = ""; focus(); }
  function commit() {
    if (!item) return;
    if (!(num(rate) > 0)) { setStep("rate"); setBoxErr(s.needRate); focus(); return; }
    const q = !buy && editAt != null && lines[editAt]?.bcn ? 1 : num(qty) || 1; const r = num(rate); /* one tag is one piece */ const d = buy ? 0 : Math.min(100, num(disc));
    const ln: Line = { item_code: item.code || null, item_name: item.name, unit: item.unit, qty: q, rate: r, rate_from_busy: busyRate, discount_pct: d, gst_rate: item.gst_rate,
      ...(buy ? { tag_price: num(disc) || null, p1: p1.trim() || null, p2: p2.trim() || null, p3: p3.trim() || null, labels: Math.max(1, Math.round(q)) } : {}),
      // a scanned piece keeps its tag number and details when its line is changed
      ...(!buy && editAt != null && lines[editAt]?.bcn ? { bcn: lines[editAt].bcn, p1: lines[editAt].p1, p2: lines[editAt].p2, p3: lines[editAt].p3 } : {}) };
    setLines((ls) => editAt != null ? ls.map((x, i) => (i === editAt ? ln : x)) : [...ls, ln]);
    reset();
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  }
  function submit() {
    if (step === "item") { if (foundFor !== text) return; if (tagHit && text.trim()) { addTag(); return; } if (tagFor) return; if (found[0]) void pickItem(found[0]); else if (text.trim()) setBoxErr(findErr ? NO_SEARCH[lang] : s.noItem); return; }
    if (step === "qty") { if (!num(qty)) setQty("1"); setStep("rate"); return; }
    if (step === "rate") { if (!(num(rate) > 0)) { setBoxErr(s.needRate); return; } setStep("disc"); return; }
    if (buy && step === "disc") { setStep("p1"); return; }
    if (step === "p1") { setStep("p2"); return; }
    if (step === "p2") { setStep("p3"); return; }
    commit();
  }
  function editLine(i: number) {
    const l = lines[i]; pickNo.current++;
    setItem({ code: l.item_code ?? 0, name: l.item_name, alias: null, unit: l.unit, sale_rate: l.rate_from_busy, mrp: null, gst_rate: l.gst_rate });
    setBusyRate(l.rate_from_busy); setQty(fmtQty(l.qty)); setRate(String(l.rate));
    if (buy) { setDisc(l.tag_price ? String(l.tag_price) : ""); setP1(l.p1 ?? ""); setP2(l.p2 ?? ""); setP3(l.p3 ?? ""); } else setDisc(l.discount_pct ? String(l.discount_pct) : "");
    setTagFor(null); setEditAt(i); setStep(sale && l.bcn ? "rate" : "qty"); setHint(null); focus();
  }
  // The keyboard stays open between steps, so the number already in the box is never "selected":
  // the first digit typed on a fresh step replaces it (Busy's rate 1450 + typing 100 = 100, not 1450100). Backspace edits it as usual.
  const typedOn = useRef("");
  function overtype(x: string) {
    const key = `${step}|${item?.code ?? item?.name ?? ""}|${editAt ?? ""}`; const first = typedOn.current !== key; typedOn.current = key;
    const was = step === "item" || isP ? "" : String(val ?? "");
    return first && was && x.length === was.length + 1 && x.startsWith(was) ? x.slice(was.length) : x;
  }
  // "Save" only asks; the pop-up's own Save button does the work. Nothing is ever printed from here.
  function askSave() {
    Keyboard.dismiss();
    if (!lines.length) { setErr(s.needLine); return; }
    if (sale && lines.some((l) => !(l.rate > 0))) { setErr(s.needRate); return; }
    setErr(null); setAsking(true);
  }
  async function save() {
    if (saving) return;
    const payMode = sale ? pay : null;
    if (sale && !payMode) { setErr(Q[lang].pick); return; }
    if (payMode === "credit" && init.cust.code == null) { setErr(s.creditNeedsBusy ?? null); return; }
    setSaving(true); setErr(null);
    const doc = { id: savedId.current, company_id: cidRef.current, kind, party_code: init.cust.code, party_name: init.cust.name,
      party_mobile: buy ? null : init.cust.mobile, doc_date: init.date, notes: notes.trim() || null, valid_days: VALID_DAYS };
    const { data, error } = await supabase.rpc("save_document", { p_doc: doc, p_lines: lines });
    const miss = error && /(item|supplier|party)_not_in_busy: (.*)/.exec(error.message);
    if (miss) { setSaving(false); setErr(lang === "hi" ? `“${miss[2]}” Busy में नहीं है। पहले Busy में बनाएँ, या यहाँ से हटाएँ।` : `“${miss[2]}” is not in Busy. Add it in Busy first, or take it off this bill.`); return; }
    if (error || !data) { setSaving(false); setErr(s.net); return; }
    const saved = data as { id: string; app_no: string }; savedId.current = saved.id;
    if (kind !== "quotation") {
      const x = await supabase.rpc("save_doc_extra", { p_id: saved.id, p_doc: { pay_mode: payMode, supplier_bill_no: buy ? init.cust.mobile : null }, p_lines: lines });
      const fin = x.error ? x : await supabase.rpc("finish_document", { p_id: saved.id, p_print: null });
      const nt = fin.error && /needs_tag: (.*)/.exec(fin.error.message);
      if (nt) { setSaving(false); setErr(lang === "hi" ? `“${nt[1]}” पर टैग है। इसे हटाएँ और इसका टैग स्कैन करें।` : `“${nt[1]}” has tags. Take it off and scan its tag instead.`); return; }
      if (fin.error) { setSaving(false); setErr(s.net); return; }
      // a purchase that goes into Busy gets its tags from Busy: they are printed later, all together, from the purchase list
      if (!(fin.data as { busy_tags?: boolean } | null)?.busy_tags) askPrint.add(saved.id);
    }
    setSaving(false); setAsking(false);
    onSaved(saved.id);
  }
  const total = totalOf(lines);
  const pv = { p1, p2, p3 }[step as "p1"];
  const val = step === "p1" || step === "p2" || step === "p3" ? pv : { item: text, qty, rate, disc }[step as "item"];
  const setVal = { item: setText, qty: setQty, rate: setRate, disc: setDisc, p1: setP1, p2: setP2, p3: setP3 }[step];
  const pText = [p1, p2, p3].filter((x) => x.trim()).join(" · ");
  const steps: [Step, string, string, string][] = buy
    ? [["item", s.stepItem, item?.name ?? "", s.hintItem], ["qty", s.stepQty, qty, s.hintQty], ["rate", s.stepRate, rate ? "₹" + rate : "", s.hintRate], ["disc", s.stepDisc, disc ? "₹" + disc : "", s.hintDisc], ["p1", s.more ?? "", pText, "—"]]
    : [["item", s.stepItem, item?.name ?? "", s.hintItem], ["qty", s.stepQty, qty, s.hintQty], ["rate", s.stepRate, rate ? "₹" + rate : "", s.hintRate], ["disc", s.stepDisc, disc ? disc + "%" : "", s.hintDisc]];
  const isP = step === "p1" || step === "p2" || step === "p3";
  const lastStep = buy ? step === "p3" : step === "disc";
  const lineAmt = item ? Math.round((num(qty) || 1) * num(rate) * (1 - (buy ? 0 : Math.min(100, num(disc))) / 100)) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: c.page }} onLayout={(e) => onLayout(e.nativeEvent.layout.height)}>
      <Header label={`${init.id ? s.editing : s.entry}${init.no ? " · " + init.no : ""}`} title={init.cust.name} sub={(buy ? [init.cust.mobile ? `Bill ${init.cust.mobile}` : null, day(init.date)] : [init.cust.mobile, day(init.date), kind === "quotation" ? s.validTill(day(plusDays(init.date, VALID_DAYS))) : null]).filter(Boolean).join(" · ")} onBack={onBack} lang={lang}
        right={<Pressable onPress={() => onParty(lines, notes.trim() || null)} hitSlop={12}><Text allowFontScaling={false} style={{ fontSize: 13, color: c.orangeOnTeal, fontFamily: font(lang, 800) }}>{s.change}</Text></Pressable>}>
        <TopAmount lang={lang} value={rupees(total)} note={`${init.id ? s.editing : s.entry}${init.no ? " · " + init.no : ""}\n${s.items(lines.length)}`} />
      </Header>

      <ScrollView ref={listRef} style={{ flex: 1 }} keyboardShouldPersistTaps="always" contentContainerStyle={{ paddingVertical: 10 }}>
        {lines.length === 0 ? <Text style={{ margin: 16, fontSize: 13, color: c.muted, textAlign: "center", fontFamily: font(lang) }}>{s.noLines}</Text> : (
          <View style={{ marginHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.white, overflow: "hidden" }}>
            {lines.map((l, i) => (
              <Pressable key={i} onPress={() => editLine(i)} style={{ paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.hairline, backgroundColor: editAt === i ? c.orangeSoft : c.white, flexDirection: "row", gap: 10, alignItems: "center" }}>
                <Text style={{ width: 20, fontSize: 12, color: c.muted, fontFamily: font("en", 700) }}>{i + 1}</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{l.item_name}</Text>
                  <Text style={{ fontSize: 12, color: c.muted, fontFamily: font("en", 400) }}>{fmtQty(l.qty)}{l.unit ? " " + l.unit : ""} × {rupees(l.rate)}{l.discount_pct ? ` · ${l.discount_pct}% off` : ""}{buy && l.tag_price ? ` · tag ${rupees(l.tag_price)}` : ""}{!buy && l.gst_rate ? ` · ${s.incl(String(Number(l.gst_rate)))}` : ""}</Text>
                  {!buy && l.bcn ? <Text numberOfLines={2} style={{ fontSize: 12, color: c.teal, fontFamily: font(lang, 700) }}>{[`Tag ${l.bcn}`, l.p1, l.p2, l.p3].filter(Boolean).join(" · ")}</Text> : null}
                  {buy && (l.p1 || l.p2 || l.p3) ? <Text numberOfLines={2} style={{ fontSize: 12, color: c.teal, fontFamily: font(lang, 700) }}>{[l.p1, l.p2, l.p3].filter(Boolean).join(" · ")}</Text> : null}
                </View>
                <Text style={{ fontSize: 14, color: c.ink, fontFamily: font("en", 800) }}>{rupees(amountOf(l))}</Text>
                {editAt === i ? <Pressable accessibilityLabel={s.removeLine} onPress={() => { setLines((ls) => ls.filter((_, j) => j !== i)); reset(); }} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}><IconX color={c.warn} size={18} /></Pressable> : null}
              </Pressable>
            ))}
          </View>
        )}
        {lines.length ? (
          <View style={{ marginHorizontal: 12, marginTop: 10, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.white, paddingVertical: 4 }}>
            {gstOf(lines) > 0 ? <>
              <View style={{ flexDirection: "row", paddingHorizontal: 12, paddingVertical: 7 }}><Text style={{ flex: 1, fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{s.beforeGst}</Text><Text style={{ fontSize: 13, color: c.ink, fontFamily: font("en", 700) }}>{paise(total - gstOf(lines))}</Text></View>
              <View style={{ flexDirection: "row", paddingHorizontal: 12, paddingVertical: 7 }}><Text style={{ flex: 1, fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{s.gst("")}</Text><Text style={{ fontSize: 13, color: c.ink, fontFamily: font("en", 700) }}>{paise(gstOf(lines))}</Text></View>
            </> : null}
            <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: gstOf(lines) > 0 ? 1 : 0, borderTopColor: c.hairline }}>
              <Text style={{ flex: 1, fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{s.total} · {s.items(lines.length)}</Text>
              <Text style={{ fontSize: 17, color: c.ink, fontFamily: font("en", 900) }}>{rupees(total)}</Text>
            </View>
          </View>
        ) : null}
        <View style={{ marginHorizontal: 12, marginTop: 10, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.white, paddingHorizontal: 12, paddingVertical: noteOpen ? 8 : 12 }}>
          {noteOpen ? (
            <TextInput value={notes} onChangeText={setNotes} placeholder={s.notePh} placeholderTextColor={c.muted} multiline
              style={{ minHeight: 40, fontSize: 14, color: c.ink, fontFamily: font(lang), outlineWidth: 0, textAlignVertical: "top" }} />
          ) : (
            <Text onPress={() => setNoteOpen(true)} style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{s.note} · <Text style={{ color: c.teal, fontFamily: font(lang, 800) }}>{s.addNote}</Text></Text>
          )}
        </View>
        {lines.length ? <Text style={{ marginTop: 8, fontSize: 12, color: c.muted, textAlign: "center", fontFamily: font(lang) }}>{s.tapToEdit}{buy ? "" : " · " + s.gstNote}</Text> : null}
        <ErrorLine text={err} lang={lang} />
      </ScrollView>

      {/* item suggestions sit just above the entry box */}
      {step === "item" && text.trim() ? (
        <View style={{ maxHeight: 260, flexShrink: 1, marginHorizontal: 8, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.white, overflow: "hidden", elevation: 4 }}>
          <ScrollView keyboardShouldPersistTaps="always">
            {tagHit && foundFor === text ? (() => {
              const h = tagHit, pc = h.piece, other = tagOther(h), can = h.state === "ok" && !other;
              const why = other ? (lang === "hi" ? `यह टैग ${pc?.item_name} का है, ${tagFor?.name} का नहीं।` : `This tag is ${pc?.item_name}, not ${tagFor?.name}.`) : TAG_SAY[lang][h.state](h.sold ?? "");
              return (
                <Pressable disabled={!can} onPress={addTag} style={({ pressed }) => ({ paddingHorizontal: 12, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: can ? c.tealSoft : c.white, opacity: pressed ? 0.85 : 1 })}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{pc?.item_name ?? h.code}</Text>
                    {pc ? <Text style={{ fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{[pc.bcn ? `${lang === "hi" ? "टैग" : "Tag"} ${pc.bcn}` : null, pc.p1, pc.p2, pc.p3].filter((x) => x && x !== "--").join(" · ")}</Text> : null}
                    <Text style={{ fontSize: 12, color: can ? c.teal : c.warn, fontFamily: font(lang, 700) }}>{why}</Text>
                  </View>
                  {pc ? <Text style={{ fontSize: 14, color: c.ink, fontFamily: font("en", 800) }}>{pieceRate(pc) ? rupees(pieceRate(pc)) : "–"}</Text> : null}
                </Pressable>
              );
            })() : tagFor || found.length === 0 ? (
              <View style={{ padding: 12, gap: 4 }}>
                {tagFor || foundFor !== text ? <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>…</Text> : findErr ? <Text style={{ fontSize: 13, color: c.warn, fontFamily: font(lang, 700) }}>{NO_SEARCH[lang]}</Text> : <>
                  <Text style={{ fontSize: 14, color: c.warn, fontFamily: font(lang, 800) }}>{s.noItem}</Text>
                  <Text style={{ fontSize: 13, lineHeight: 19, color: c.muted, fontFamily: font(lang) }}>{lang === "hi" ? "स्पेलिंग जाँचें। नया आइटम हो तो पहले Busy में बनाएँ, Busy Link चालू हो तो करीब 15 मिनट में यहाँ आ जाएगा।" : "Check the spelling. If it is a new item, add it in Busy first: it comes here in about 15 minutes while Busy Link is running."}</Text>
                </>}
              </View>
            ) : found.map((it, i) => (
              <Pressable key={it.code} onPress={() => void pickItem(it)} style={({ pressed }) => ({ paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.hairline, backgroundColor: pressed || i === 0 ? c.tealSoft : c.white, flexDirection: "row", alignItems: "center", gap: 10 })}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{it.name}</Text>
                  <Text style={{ fontSize: 12, color: it.stock != null && it.stock <= 0 ? c.warn : c.muted, fontFamily: font(lang) }}>{s.stock} {it.stock != null ? fmtQty(it.stock) : "—"}{it.unit ? " " + it.unit : ""}{it.tagged ? <Text style={{ color: c.teal, fontFamily: font(lang, 700) }}>{lang === "hi" ? " · टैग वाला" : " · has tags"}</Text> : null}</Text>
                </View>
                <Text style={{ fontSize: 14, color: c.ink, fontFamily: font("en", 800) }}>{it.sale_rate || it.mrp ? rupees(it.sale_rate ?? it.mrp ?? 0) : ""}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* the one fixed entry box, pinned above the keyboard */}
      <View style={{ backgroundColor: c.white, borderTopWidth: 1, borderTopColor: c.border, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10 + (pad || bottom), elevation: 12 }}>
        {tagFor ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, borderRadius: 10, backgroundColor: c.tealSoft, paddingLeft: 12 }}>
            <View style={{ flex: 1, minWidth: 0, paddingVertical: 6 }}>
              <Text numberOfLines={1} style={{ fontSize: 13, color: c.ink, fontFamily: font(lang, 800) }}>{tagFor.name}</Text>
              <Text style={{ fontSize: 12, color: c.teal, fontFamily: font(lang, 700) }}>{lang === "hi" ? "इस पर टैग है। स्कैन करें या टैग नंबर लिखें।" : "This item has tags. Scan one, or type its number."}</Text>
            </View>
            <Pressable accessibilityLabel="Cancel" onPress={reset} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><IconX color={c.muted} size={18} /></Pressable>
          </View>
        ) : step === "item" && text.trim() ? null /* while typing a name the list needs the room; Qty / Rate / Disc come back once an item is picked */ : <View style={{ flexDirection: "row", gap: 6 }}>
          {steps.map(([k, label, v, ph]) => {
            const on = k === step || (k === "p1" && isP); const ok = k === "item" || !!item;
            return (
              <Pressable key={k} disabled={!ok} onPress={() => { setStep(k); focus(); }}
                style={{ flex: k === "item" ? 1.6 : 1, minHeight: 44, borderRadius: 10, paddingHorizontal: 8, justifyContent: "center", backgroundColor: on ? c.teal : c.page, borderWidth: 1, borderColor: on ? c.teal : c.border, opacity: ok ? 1 : 0.5 }}>
                <Text style={{ fontSize: 10, color: on ? c.tealPale : c.muted, fontFamily: font(lang, 800) }}>{label}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: v ? (on ? c.white : c.ink) : on ? c.tealPale : c.muted, fontFamily: font(v ? "en" : lang, v ? 700 : 400) }}>{v || ph}</Text>
              </Pressable>
            );
          })}
        </View>}
        {boxErr ? <Text style={{ marginTop: 6, fontSize: 12, color: c.warn, fontFamily: font(lang, 700) }}>{boxErr}</Text>
          : hint && step !== "item" ? <Text style={{ marginTop: 6, fontSize: 12, color: c.teal, fontFamily: font(lang, 700) }}>{hint}</Text>
          : isP ? <Text style={{ marginTop: 6, fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{{ p1: s.brand, p2: s.style, p3: s.design }[step as "p1"]} · {lang === "hi" ? "खाली छोड़ सकते हैं" : "can be left empty"}</Text>
          : step === "rate" ? <Text style={{ marginTop: 6, fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{rate && rateFrom ? rateFrom : busyRate && num(rate) === Number(busyRate) ? (editAt != null && lines[editAt]?.bcn ? (lang === "hi" ? "रेट: टैग का रेट" : "Rate: from the tag") : s.rateBusy) : s.rateTyped}{busyRate && rateFrom !== s.rateBusy && num(rate) !== Number(busyRate) ? ` · ${s.busyRate} ${rupees(busyRate)}` : ""}</Text> : null}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8, alignItems: "center" }}>
          <TextInput ref={input} value={val} onChangeText={(x0) => { const x = overtype(x0); setVal(x); setErr(null); setBoxErr(null); if (step === "rate") setRateFrom(null); }} autoFocus={!init.lines.length}
            placeholder={tagFor ? (lang === "hi" ? "टैग नंबर" : "Tag number") : step === "item" ? s.typeItem : isP ? { p1: s.brand, p2: s.style, p3: s.design }[step as "p1"] : { qty: s.stepQty, rate: s.stepRate, disc: buy ? "₹" : "0" }[step as "qty"]} placeholderTextColor={c.muted}
            keyboardType={step === "item" || isP ? "default" : "decimal-pad"} returnKeyType={lastStep ? "done" : "next"}
            blurOnSubmit={false} submitBehavior="submit" onSubmitEditing={submit} autoCorrect={false} selectTextOnFocus={step !== "item" && !isP}
            style={{ flex: 1, minWidth: 0, height: 48, borderRadius: 12, borderWidth: 2, borderColor: c.orange, backgroundColor: c.white, paddingHorizontal: 14, paddingVertical: 0, fontSize: val ? 17 : 15, color: c.ink, fontFamily: font(step === "item" || isP ? lang : "en", val ? 700 : 400), outlineWidth: 0 }} />
          {item ? (
            <Pressable accessibilityRole="button" onPress={lastStep ? commit : submit}
              style={({ pressed }) => ({ height: 48, minWidth: 86, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
              <Text style={{ fontSize: 14, color: c.white, fontFamily: font(lang, 800) }}>{lastStep ? (editAt != null ? s.update : s.addLine) : s.nextStep}</Text>
              {lineAmt > 0 ? <Text style={{ fontSize: 11, color: c.white, fontFamily: font("en", 700) }}>{rupees(lineAmt)}</Text> : null}
            </Pressable>
          ) : null}
          {item ? <Pressable accessibilityLabel="Cancel" onPress={reset} style={{ width: 40, height: 48, alignItems: "center", justifyContent: "center" }}><IconX color={c.muted} size={20} /></Pressable> : null}
          {sale && !item && step === "item" ? (
            <Pressable accessibilityLabel={s.scan} onPress={() => { Keyboard.dismiss(); setErr(null); setScanOpen(true); }}
              style={({ pressed }) => ({ width: 48, height: 48, borderRadius: 12, backgroundColor: c.teal, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
              <IconScan size={22} />
            </Pressable>
          ) : null}
          {!item && !text.trim() && lines.length ? (
            <Pressable accessibilityRole="button" onPress={askSave} disabled={saving}
              style={({ pressed }) => ({ height: 48, paddingHorizontal: 14, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center", opacity: saving ? 0.6 : pressed ? 0.85 : 1 })}>
              <Text style={{ fontSize: 14, color: c.white, fontFamily: font(lang, 800) }}>{saving ? s.saving : s.saveQ(rupees(total))}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {sale ? <ScanPage open={scanOpen} lang={lang} rows={lines} total={total} find={findTag} onAdd={addPiece} onRemove={(i) => setLines((l) => l.filter((_, j) => j !== i))} onClose={() => { setScanOpen(false); setEditAt(null); setTagFor(null); setTagHit(null); setText(""); }} /> : null}
      <Ask open={asking} lang={lang} title={Q[lang].save[kind]} sub={Q[lang].sub(init.cust.name, lines.length, rupees(total))} yes={saving ? s.saving : Q[lang].yes} no={Q[lang].back}
        busy={saving} error={err} onNo={() => { setErr(null); setAsking(false); }} onYes={() => void save()}>
        {sale ? <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{s.howPaid}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(["cash", "upi", "card", "credit"] as const).map((m) => { const on = pay === m; return (
              <Pressable key={m} accessibilityRole="radio" accessibilityState={{ selected: on }} disabled={saving} onPress={() => { setPay(m); setErr(null); }}
                style={{ flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: on ? c.teal : c.borderTeal, backgroundColor: on ? c.teal : c.white, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 14, color: on ? c.white : c.teal, fontFamily: font(lang, 800) }}>{s[m] as string}</Text>
              </Pressable>); })}
          </View></View> : null}
      </Ask>
    </View>
  );
}

function QuoteView({ kind, id, lang, shop, onBack, onNew, onEdit }: { kind: Kind; id: string; lang: Lang; shop: string; onBack: () => void; onNew: () => void; onEdit: (d: Doc & { lines: Line[] }) => void }) {
  const s = words_(kind, lang); const quote = kind === "quotation"; const buy = kind === "purchase";
  const [job, setJob] = useState<number | null>(lastJob.get(id) ?? null);
  const [askP, setAskP] = useState(() => askPrint.delete(id)); const [sending, setSending] = useState(false); const [pErr, setPErr] = useState<string | null>(null);
  // an older invoice / purchase: show how its last print went
  useEffect(() => {
    if (quote || lastJob.has(id)) return;
    void supabase.from("print_jobs").select("id").eq("document_id", id).order("id", { ascending: false }).limit(1).then(({ data }) => { const j = data?.[0]?.id; if (j) setJob((x) => x ?? Number(j)); });
  }, [id, quote]);
  const [ps, setPs] = useState<{ status: string; error?: string | null; tool_seen?: string | null } | null>(null);
  const [extra, setExtra] = useState<{ pay_mode?: string | null; supplier_bill_no?: string | null }>({});
  // follow the print: queued → printing → done / failed (checks every 3 s for 2 minutes)
  useEffect(() => {
    if (!job) return;
    let n = 0; let stop = false;
    const tick = async () => {
      const { data } = await supabase.rpc("print_status", { p_job: job });
      if (stop) return;
      const st = data as { status: string; error?: string | null; tool_seen?: string | null } | null;
      setPs(st);
      if (st && (st.status === "done" || st.status === "failed")) return;
      if (++n < 40) setTimeout(() => void tick(), 3000);
    };
    void tick();
    return () => { stop = true; };
  }, [job]);
  const [d, setD] = useState<(Doc & { lines: Line[] }) | null>(null); const [pdfBusy, setPdfBusy] = useState(false);
  useEffect(() => {
    void (async () => {
      let a = await supabase.from("documents").select("id,app_no,party_code,party_name,party_mobile,doc_date,status,total,created_at,notes,valid_days,busy_vch_no,busy_error").eq("id", id).maybeSingle();
      if (a.error) a = await supabase.from("documents").select("id,app_no,party_code,party_name,party_mobile,doc_date,status,total,created_at,notes").eq("id", id).maybeSingle() as typeof a;
      const b = await supabase.from("document_lines").select(quote ? "item_code,item_name,unit,qty,rate,rate_from_busy,discount_pct,gst_rate,line_no" : "item_code,item_name,unit,qty,rate,rate_from_busy,discount_pct,gst_rate,line_no,p1,p2,p3,tag_price,labels").eq("document_id", id).order("line_no");
      if (!quote) { const x = await supabase.from("documents").select("pay_mode,supplier_bill_no").eq("id", id).maybeSingle(); if (x.data) setExtra(x.data as typeof extra); }
      if (a.data) setD({ ...(a.data as Doc), lines: ((b.data ?? []) as unknown as (Line & { line_no: number })[]).map(({ line_no: _n, ...l }) => ({ ...l, qty: Number(l.qty), rate: Number(l.rate), discount_pct: Number(l.discount_pct), tag_price: l.tag_price != null ? Number(l.tag_price) : null, labels: l.labels != null ? Number(l.labels) : null })) });
    })();
  }, [id]);
  if (!d) return <View style={{ flex: 1, backgroundColor: c.page }}><BackHeader label={s.view} title=" " onBack={onBack} lang={lang} /><Loading /></View>;
  const total = totalOf(d.lines); const gst = gstOf(d.lines);
  const valid = plusDays(d.doc_date, d.valid_days ?? VALID_DAYS);
  async function print() {
    if (!d || sending) return;
    setSending(true); setPErr(null);
    const pl = await printPayload(kind, shop, { ...d, pay_mode: extra.pay_mode }, d.lines, ps?.status === "done"); // "copy" only after a real first print
    const { data, error } = await supabase.rpc("reprint_document", { p_id: d.id, p_print: pl });
    setSending(false);
    const j = (data as { print_job?: number } | null)?.print_job;
    if (error && /tags_after_busy/.test(error.message)) { setPErr(lang === "hi" ? "टैग Busy में जाने के बाद बनेंगे। ख़रीद सूची से सब टैग एक साथ छापें।" : "Tags are made after this purchase is in Busy. Print all tags together from the purchase list."); setAskP(false); return; }
    if (error || !j) { setPErr(Q[lang].fail); return; }
    lastJob.set(d.id, j); setPs(null); setJob(j); setAskP(false);
  }
  const nTags = d.lines.reduce((a, l) => a + Math.max(1, Math.round(l.labels ?? l.qty)), 0);
  const pState = ps?.status === "done" ? s.printed : ps?.status === "failed" ? `${s.printFail}${ps.error ? ": " + ps.error : ""}`
    : ps && ps.tool_seen && Date.now() - new Date(ps.tool_seen).getTime() > 5 * 60000 ? s.printWait : s.printing;
  const lineText = (l: Line) => `${fmtQty(l.qty)}${l.unit ? " " + l.unit : ""} × ${rupees(l.rate)}${l.discount_pct ? ` · ${l.discount_pct}% off` : ""}`;
  function share() {
    if (!d) return;
    const out = [s.waHead(shop, d.app_no ?? "", day(d.doc_date, true)), s.waTo(d.party_name), "",
      ...d.lines.map((l, i) => `${i + 1}. ${l.item_name}\n${lineText(l)} = *${rupees(amountOf(l))}*`),
      "", s.waTotal(rupees(total)), ...(d.notes ? [d.notes] : []), ...(quote ? [s.waValid(day(valid, true))] : []), s.waEnd];
    void whatsapp(cleanMobile(d.party_mobile), out.join("\n"));
  }
  async function pdf() {
    if (!d) return;
    setPdfBusy(true);
    const rows = d.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.item_name)}</td><td class="r">${esc(fmtQty(l.qty))}${l.unit ? " " + esc(l.unit) : ""}</td><td class="r">${esc(rupees(l.rate))}</td><td class="r">${l.discount_pct ? esc(l.discount_pct) + "%" : ""}</td><td class="r">${l.gst_rate ? esc(Number(l.gst_rate)) + "%" : ""}</td><td class="r b">${esc(rupees(amountOf(l)))}</td></tr>`).join("");
    const html = `<html><head><meta charset="utf-8"><style>${PDF_CSS}</style></head><body>
      <div class="top"><div class="shop">${esc(shop)}</div><div class="kind">${quote ? "Quotation" : buy ? "Purchase" : "Invoice"}</div></div>
      <div class="box"><div><div class="muted">To</div><div class="b" style="font-size:12pt">${esc(d.party_name)}</div>${d.party_mobile ? `<div>${esc(d.party_mobile)}</div>` : ""}</div>
        <div style="text-align:right"><div><span class="muted">No.</span> <b>${esc(d.app_no ?? "")}</b></div><div><span class="muted">Date</span> ${esc(day(d.doc_date, true))}</div>${quote ? `<div><span class="muted">Valid till</span> ${esc(day(valid, true))}</div>` : ""}</div></div>
      <table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Disc</th><th class="r">GST</th><th class="r">Amount</th></tr></thead><tbody>${rows}
        ${gst > 0 ? `<tr><td></td><td colspan="5" class="r muted">Before GST</td><td class="r">${esc(paise(total - gst))}</td></tr><tr><td></td><td colspan="5" class="r muted">GST</td><td class="r">${esc(paise(gst))}</td></tr>` : ""}
        <tr class="tot"><td></td><td colspan="5" class="r">Total (rates include GST)</td><td class="r">${esc(rupees(total))}</td></tr></tbody></table>
      ${d.notes ? `<div class="foot"><b>Note:</b> ${esc(d.notes)}</div>` : ""}<div class="foot">${quote ? "Thank you for your enquiry." : "Thank you."}</div></body></html>`;
    try { await sharePdf(html, s.pdfTitle(d.app_no ?? "")); } finally { setPdfBusy(false); }
  }
  return (
    <PageScroll top={<BackHeader label={s.view} title={d.party_name} sub={[d.app_no, d.party_mobile, day(d.doc_date, true)].filter(Boolean).join(" · ")} onBack={onBack} lang={lang}>
        <TopAmount lang={lang} value={rupees(total)} note={[s.items(d.lines.length), [extra.supplier_bill_no ? `Bill ${extra.supplier_bill_no}` : null, quote ? s.validTill(day(valid, true)) : null, extra.pay_mode ? PAY_L[extra.pay_mode]?.[lang] : null].filter(Boolean).join(" · ")].filter(Boolean).join("\n")} />
      </BackHeader>} style={{ flex: 1, backgroundColor: c.page }}>
        <View style={{ flexDirection: "row", gap: 8, marginHorizontal: 16, marginTop: 14 }}>
          {!buy ? <Btn text={s.share} icon={<IconChat size={18} />} onPress={share} lang={lang} style={d.status === "draft" ? { flex: 1.6, paddingHorizontal: 8 } : { flex: 1.2 }} /> : null}
          <Btn tone="line" text={s.pdf} icon={<IconDoc color={c.teal} size={18} />} onPress={() => void pdf()} busy={pdfBusy} lang={lang} style={{ flex: 1 }} />
          {d.status === "draft" ? <Btn tone="line" text={s.edit} onPress={() => onEdit(d)} lang={lang} style={{ flex: 1 }} /> : null}
        </View>
      {!quote ? (
        <View style={{ marginHorizontal: 16, marginTop: 12, padding: 14, borderRadius: 14, backgroundColor: c.white, borderWidth: 1, borderColor: ps?.status === "failed" ? c.warn : c.border, flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ps?.status === "done" ? "#1D9E75" : ps?.status === "failed" ? c.warn : c.orange }} />
          <Text style={{ flex: 1, fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{pErr ? pErr : job ? pState : buy ? s.tags?.(nTags) : s.queued}</Text>
          <Pressable accessibilityRole="button" disabled={sending} onPress={() => (job ? void print() : setAskP(true))} style={({ pressed }) => ({ paddingHorizontal: 12, height: 38, borderRadius: 10, borderWidth: 1, borderColor: c.borderTeal, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}>
            <Text style={{ fontSize: 13, color: c.teal, fontFamily: font(lang, 800) }}>{job ? s.printAgain : Q[lang].printNow[kind]}</Text>
          </Pressable>
        </View>
      ) : null}
      {buy ? <Text style={{ marginHorizontal: 16, marginTop: 8, fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.testTags}</Text> : null}
      <Card>
        <CardHead title={s.items(d.lines.length)} lang={lang} />
        {d.lines.map((l, i) => (
          <Row key={i} lang={lang} title={l.item_name} sub={`${lineText(l)}${buy && l.tag_price ? ` · tag ${rupees(l.tag_price)}` : ""}${buy && (l.p1 || l.p2 || l.p3) ? ` · ${[l.p1, l.p2, l.p3].filter(Boolean).join(" ")}` : ""}${!buy && l.gst_rate ? ` · ${s.incl(String(Number(l.gst_rate)))}` : ""}`}
            right={<Text style={{ fontSize: 14, color: c.ink, fontFamily: font("en", 800) }}>{rupees(amountOf(l))}</Text>} />
        ))}
        {gst > 0 ? <Row lang={lang} title={s.beforeGst} right={<Text style={{ fontSize: 13, color: c.ink, fontFamily: font("en", 700) }}>{paise(total - gst)}</Text>} /> : null}
        {gst > 0 ? <Row lang={lang} title={s.gst("")} right={<Text style={{ fontSize: 13, color: c.ink, fontFamily: font("en", 700) }}>{paise(gst)}</Text>} /> : null}
        <Row lang={lang} title={s.total} right={<Text style={{ fontSize: 16, color: c.ink, fontFamily: font("en", 900) }}>{rupees(total)}</Text>} />
      </Card>
      {d.notes ? <Card><CardHead title={s.note} lang={lang} /><Text style={{ paddingHorizontal: 14, paddingBottom: 14, fontSize: 14, color: c.ink, fontFamily: font(lang) }}>{d.notes}</Text></Card> : null}
      {!buy ? <Text style={{ marginHorizontal: 16, marginTop: 8, fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{s.gstNote}</Text> : null}
      <Btn tone="line" text={s.another} icon={<IconDoc size={18} color={c.teal} />} onPress={onNew} lang={lang} style={{ marginHorizontal: 16, marginTop: 14 }} />
      <Ask open={askP && !quote} lang={lang} title={Q[lang].saved(d.app_no ?? "")} sub={`${buy ? Q[lang].printTags(nTags) : Q[lang].print} ${buy ? Q[lang].onTags : Q[lang].on}`} yes={Q[lang].doPrint} no={Q[lang].notNow}
        busy={sending} error={pErr} onNo={() => { setAskP(false); setPErr(null); }} onYes={() => void print()} />
    </PageScroll>
  );
}
