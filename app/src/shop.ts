// Shop data helpers shared by Customers, Follow-ups and Quotations.
import { Linking } from "react-native";
import { supabase } from "./api";
import { allowTrip } from "./lock";

export type Party = { code: number; name: string; group_name: string | null; mobile: string | null; whatsapp: string | null; station: string | null; balance: number; last_date: string | null };
export type Ageing = { balance: number; buckets: { d0: number; d31: number; d61: number; d91: number }; oldest: string | null; from_last_year?: number };
export type LedgerRow = { date: string; type: number; no: string | null; dr: number; cr: number; bal: number };
export type Ledger = { opening: number; closing: number; rows: LedgerRow[] };

// The shop's Busy company: the one copied most recently.
let companyCache: string | null = null;
export async function companyId(): Promise<string | null> {
  if (companyCache) return companyCache;
  const r = round, id = await findCompany();
  if (r === round) companyCache = id;
  return id;
}
async function findCompany(): Promise<string | null> {
  // the company Busy Link copied most recently (a shop that changed its Busy data folder has older copies too)
  const { data: co } = await supabase.from("client_busy_companies").select("id,last_sync").not("last_sync", "is", null).order("last_sync", { ascending: false }).limit(1);
  let id = (co?.[0]?.id as string) ?? null;
  if (!id) {
    const { data } = await supabase.from("busy_accounts").select("company_id").limit(1);
    id = (data?.[0]?.company_id as string) ?? null;
  }
  return id;
}
export function forgetCompany() { companyCache = null; debtorGroups = null; kept.clear(); round++; }

// The last list each screen showed, so a tab opens with it at once and refreshes quietly. Only in memory, and dropped when
// the person signs out, locks or changes (forgetCompany); an answer that arrives after that is not kept.
const kept = new Map<string, unknown>(); let round = 0;
export function lastSeen<T>(key: string): T | null { return (kept.get(key) as T | undefined) ?? null; }
export function keeper() { const r = round; return (key: string, v: unknown) => { if (r === round) kept.set(key, v); }; }

// Account groups under "Sundry Debtors" (the shop's customers), worked out once.
let debtorGroups: string[] | null = null;
export async function customerGroups(): Promise<string[]> {
  if (debtorGroups) return debtorGroups;
  const r = round;
  const { data } = await supabase.from("busy_accounts").select("group_name").eq("company_id", (await companyId()) ?? "").ilike("route", "%Sundry Debtors%").limit(1000);
  const set = new Set<string>(["Sundry Debtors"]);
  (data ?? []).forEach((x) => x.group_name && set.add(x.group_name as string));
  if (r === round) debtorGroups = [...set];
  return [...set];
}

// Every word typed must appear somewhere in the name, any order (the JCM HQ search rule).
export function words(q: string) { return q.replace(/[,()%*\\"]/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 5); }

export const VCH: Record<number, { en: string; hi: string }> = {
  2: { en: "Purchase", hi: "खरीद" }, 3: { en: "Sales return", hi: "बिक्री वापसी" }, 9: { en: "Invoice", hi: "इनवॉइस" },
  14: { en: "Receipt", hi: "रसीद" }, 15: { en: "Contra", hi: "कॉन्ट्रा" }, 16: { en: "Journal", hi: "जर्नल" },
  17: { en: "Debit note", hi: "डेबिट नोट" }, 18: { en: "Credit note", hi: "क्रेडिट नोट" }, 19: { en: "Payment", hi: "भुगतान" },
};

export const rupees = (n: number | null | undefined, sign = false) => {
  const v = Number(n ?? 0); const a = Math.abs(v);
  const t = "₹" + a.toLocaleString("en-IN", { maximumFractionDigits: a < 100 ? 2 : 0 });
  return sign ? `${t} ${v < 0 ? "Cr" : "Dr"}` : (v < 0 ? "−" : "") + t;
};
export const lakh = (n: number) => {
  const a = Math.abs(n); const s = n < 0 ? "−" : "";
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(2)} L`;
  return rupees(n);
};
export const day = (d: string | null | undefined, year = false) =>
  d ? new Date(d + (d.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-IN", year ? { day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" }) : "—";
export const dayOf = (ts: string | null | undefined) => (ts ? new Date(ts).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—");
export const daysSince = (d: string | null | undefined) => (d ? Math.floor((Date.now() - new Date(d + "T00:00:00").getTime()) / 864e5) : null);
export const todayIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
export const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

export const cleanMobile = (m: string | null | undefined) => {
  const d = String(m ?? "").replace(/\D/g, "");
  const t = d.length > 10 ? d.slice(-10) : d;
  return /^[6-9]\d{9}$/.test(t) ? t : null;
};
export const phoneOf = (p: { whatsapp?: string | null; mobile?: string | null }) => cleanMobile(p.whatsapp) ?? cleanMobile(p.mobile);
export const call = (m: string) => { allowTrip(); return Linking.openURL(`tel:${m}`); };
export const whatsapp = (m: string | null, text: string) => { allowTrip(); return Linking.openURL(m ? `https://wa.me/91${m}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`); };
