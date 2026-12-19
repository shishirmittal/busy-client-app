// Busy's tables → the app's rows. Same for SQL Server and MS Access (Busy uses the same tables in both).
// Notes from JCM HQ and the Roopvarsha sample:
//   Master1: 1 account group, 2 account, 5 item group, 6 item, 8 unit, 11 godown, 21 voucher series
//   Tran1 = voucher header (MasterCode1 = party), Tran2 RecType 1 = account postings (Value1, Dr negative),
//   Tran2 RecType 2 = item lines (D1 qty, D4 list rate incl. tax, D9 disc %, Value3 taxable, D11 tax, CM2 unit)
//   Folio1 D1 = opening balance (Dr negative), DailySum latest D1 = stock per item + godown.
const crypto = require("crypto");

const ITEM_TYPES = [2, 3, 9, 12, 26, 17, 18];         // vouchers that carry item lines
const NO_LEDGER = [4, 8, 10, 11, 12, 13, 26, 61];    // orders, quotations, stock journals: no money moves
const KEEP_TYPES = [2, 3, 9, 12, 14, 15, 16, 17, 18, 19, 26];

const hash = (o) => crypto.createHash("sha1").update(JSON.stringify(o)).digest("base64").slice(0, 20);
const num = (v) => (v == null || v === "" ? null : Math.round(Number(v) * 100) / 100);
const str = (v) => (v == null ? null : String(v).trim() || null);
const day = (d) => { if (!d) return null; const x = d instanceof Date ? d : new Date(d); return isNaN(x) ? null : x.toISOString().slice(0, 10); };
const mobile = (...vals) => { for (const v of vals) { const d = String(v || "").replace(/\D/g, ""); const m = d.length >= 10 ? d.slice(-10) : ""; if (/^[6-9]\d{9}$/.test(m)) return m; } return null; };

async function readMasters(r, fy) {
  const m = await r.rows("Master1", ["Code", "MasterType", "ParentGrp", "Name", "Alias", "PrintName", "CM1", "D2", "D3", "D4", "HSNCode", "BlockedMaster", "DeactiveMaster"], { MasterType: [1, 2, 5, 6, 8, 11, 21] });
  const by = new Map(m.map((x) => [Number(x.Code), x]));
  const addr = await r.rows("MasterAddressInfo", ["MasterCode", "Address1", "Address2", "Address3", "Address4", "Mobile", "WhatsAppNo", "TelNo", "GSTNo", "Station"]);
  const ad = new Map(addr.map((x) => [Number(x.MasterCode), x]));
  // full group path, top first: "Current Assets > Sundry Debtors > Retail"
  const path = (code) => { const out = []; let c = by.get(Number(code)); let n = 0; while (c && Number(c.MasterType) === 1 && n++ < 12) { out.unshift(str(c.Name)); c = by.get(Number(c.ParentGrp)); } return out.filter(Boolean).join(" > ") || null; };

  const KIND = { 1: "account", 5: "item", 11: "godown" };
  const groups = m.filter((x) => [1, 5, 11].includes(Number(x.MasterType))).map((x) => ({
    code: Number(x.Code), kind: KIND[Number(x.MasterType)], name: str(x.Name) || `Group ${x.Code}`, parent_code: Number(x.MasterType) === 11 ? null : Number(x.ParentGrp) || null }));

  const accounts = m.filter((x) => Number(x.MasterType) === 2).map((x) => {
    const a = ad.get(Number(x.Code)) || {}; const g = by.get(Number(x.ParentGrp));
    return {
      code: Number(x.Code), name: str(x.Name) || `Account ${x.Code}`, group_code: Number(x.ParentGrp) || null,
      group_name: g ? str(g.Name) : null, route: g ? path(g.Code) : null,   // route = full group path
      mobile: mobile(a.Mobile, a.TelNo), whatsapp: mobile(a.WhatsAppNo), gstin: str(a.GSTNo),
      address: [a.Address1, a.Address2, a.Address3, a.Address4].map(str).filter(Boolean).join(", ") || null, station: str(a.Station),
      retired: !!(x.BlockedMaster || x.DeactiveMaster) || /^XXXX/i.test(String(x.Name || "")),
    };
  });

  // GST % per item from its newest sale line
  const gst = new Map();
  for (const g of await r.rows("VchGSTSumItemWise", ["ItemCode", "TaxRate", "TaxRate1", "VchDate"], { VchType: [9] }))
    { const k = Number(g.ItemCode); const p = gst.get(k); if (!p || new Date(g.VchDate) >= new Date(p.d)) gst.set(k, { d: g.VchDate, r: Number(g.TaxRate || 0) + Number(g.TaxRate1 || 0) }); }

  const items = m.filter((x) => Number(x.MasterType) === 6).map((x) => ({
    code: Number(x.Code), name: str(x.Name) || `Item ${x.Code}`, print_name: str(x.PrintName), alias: str(x.Alias),
    unit: by.get(Number(x.CM1)) ? str(by.get(Number(x.CM1)).Name) : null, group_code: Number(x.ParentGrp) || null,
    purchase_rate: num(x.D2) || null, sale_rate: num(x.D3) || null, mrp: num(x.D4) || null,
    gst_rate: gst.has(Number(x.Code)) ? gst.get(Number(x.Code)).r : null, hsn: str(x.HSNCode),
    retired: !!(x.BlockedMaster || x.DeactiveMaster) || /^XXXX/i.test(String(x.Name || "")),
  }));
  const itemSet = new Set(items.map((x) => x.code));

  const stock = (await r.latestStock()).filter((s) => itemSet.has(Number(s.MasterCode1)))
    .map((s) => ({ item_code: Number(s.MasterCode1), godown_code: Number(s.MasterCode2) || 0, qty: Math.round(Number(s.D1 || 0) * 1000) / 1000 }));

  // opening balances: Folio1 D1, Dr stored negative → we keep "+ = they owe us"
  const acctSet = new Set(accounts.map((x) => x.code)); const op = new Map();
  for (const f of await r.rows("Folio1", ["MasterCode", "D1"])) { const k = Number(f.MasterCode); if (acctSet.has(k)) op.set(k, (op.get(k) || 0) + Number(f.D1 || 0)); }
  const openings = [...op].filter(([, v]) => Math.abs(v) >= 0.005).map(([k, v]) => ({ fy, account_code: k, balance: num(-v) }));

  const series = new Map(m.filter((x) => Number(x.MasterType) === 21).map((x) => [Number(x.Code), str(x.Name)]));
  const units = new Map(m.filter((x) => Number(x.MasterType) === 8).map((x) => [Number(x.Code), str(x.Name)]));
  const debtors = new Set(accounts.filter((a) => /debtor/i.test(a.route || "")).map((a) => a.code));
  return { groups, accounts, items, stock, openings, series, units, debtors };
}

// voucher headers only (cheap): used to see which vouchers are new, changed or gone
async function readHeads(r) {
  const t1 = await r.rows("Tran1", ["VchCode", "VchType", "Date", "VchNo", "VchSeriesCode", "MasterCode1", "VchAmtBaseCur", "Cancelled", "VchCancelled", "ModificationTime", "CreationTime", "CreatedBy"], { VchType: KEEP_TYPES });
  return t1.map((x) => ({ x, h: hash([x.VchType, day(x.Date), x.VchNo, x.MasterCode1, num(x.VchAmtBaseCur), !!(x.Cancelled || x.VchCancelled), String(x.ModificationTime || ""), String(x.CreationTime || "")]) }));
}

// full vouchers for the given codes (chunks keep SQL IN-lists small)
async function readVouchers(r, heads, ctx) {
  const codes = heads.map((h) => Number(h.x.VchCode));
  const t2 = []; const bd = [];
  for (let i = 0; i < codes.length; i += 800) {
    const part = codes.slice(i, i + 800);
    t2.push(...await r.rows("Tran2", ["VchCode", "RecType", "SrNo", "MasterCode1", "Value1", "Value3", "D1", "D4", "D9", "D11", "CM2"], { VchCode: part, RecType: [1, 2] }));
    bd.push(...await r.rows("BillingDet", ["VchCode", "PartyName", "Address1", "Address2", "MobileNo", "GSTNo"], { VchCode: part }));
  }
  const lines = new Map(); for (const l of t2) { const k = Number(l.VchCode); if (!lines.has(k)) lines.set(k, []); lines.get(k).push(l); }
  const bill = new Map(bd.map((b) => [Number(b.VchCode), b]));
  // which way round: in sales, the debtor side is a debit. Busy stores debit as negative; check, never assume.
  if (ctx.drSign == null) {
    let s = 0; for (const h of heads) if (Number(h.x.VchType) === 9) for (const l of lines.get(Number(h.x.VchCode)) || []) if (Number(l.RecType) === 1 && ctx.debtors.has(Number(l.MasterCode1))) s += Number(l.Value1 || 0);
    ctx.drSign = s > 0 ? 1 : -1;
  }
  return heads.map(({ x }) => {
    const code = Number(x.VchCode); const type = Number(x.VchType); const ls = lines.get(code) || []; const b = bill.get(code);
    const cancelled = !!(x.Cancelled || x.VchCancelled); const vchNo = str(x.VchNo) || String(code); const date = day(x.Date);
    const v = {
      vch_code: code, vch_type: type, series: ctx.series.get(Number(x.VchSeriesCode)) || null, vch_no: vchNo, vch_date: date,
      party_code: Number(x.MasterCode1) || null, amount: num(Math.abs(Number(x.VchAmtBaseCur || 0))), made_by: str(x.CreatedBy), cancelled,
      billing: b && (str(b.PartyName) || str(b.MobileNo)) ? { name: str(b.PartyName), mobile: mobile(b.MobileNo), gstin: str(b.GSTNo), address: [b.Address1, b.Address2].map(str).filter(Boolean).join(", ") || null } : null,
      lines: [], ledger: [],
    };
    if (ITEM_TYPES.includes(type)) v.lines = ls.filter((l) => Number(l.RecType) === 2).sort((a, c) => a.SrNo - c.SrNo).map((l, i) => ({
      line_no: i + 1, item_code: Number(l.MasterCode1) || null, qty: Math.abs(Number(l.D1 || 0)), unit: ctx.units.get(Number(l.CM2)) || null,
      rate: num(l.D4), discount_pct: num(l.D9) || 0, amount: num(Math.abs(Number(l.Value3 || 0))), tax_amount: num(l.D11) || 0 }));
    if (!cancelled && !NO_LEDGER.includes(type)) v.ledger = ls.filter((l) => Number(l.RecType) === 1 && Number(l.Value1)).sort((a, c) => a.SrNo - c.SrNo).map((l, i) => {
      const val = Number(l.Value1) * ctx.drSign;   // + = debit
      return { line_no: i + 1, account_code: Number(l.MasterCode1), vch_date: date, vch_type: type, vch_no: vchNo, debit: val > 0 ? num(val) : 0, credit: val < 0 ? num(-val) : 0 };
    });
    return v;
  });
}


// Garment shops: every tagged piece (barcode) from ItemParamDet, rolled up to one row per barcode.
// A row per movement: Value1 +in / -out, D1 the rate of that movement, D4 the tag (sales) price, CM1 the party,
// MCCode the godown, C1..C3 the details (Brand, Style, D.no.). VchType 1 = opening, 2 purchase, 9 sale, 3 sales return.
async function readPieces(r) {
  let raw = [];
  try { raw = await r.rows("ItemParamDet", ["Date", "VchType", "VchCode", "ItemCode", "MCCode", "CM1", "Value1", "D1", "D4", "C1", "C2", "C3", "BCN"]); } catch { raw = []; }
  if (!raw || !raw.length) return { pieces: [], params: [] };
  let params = [];
  try {
    const cfg = await r.rows("Config", ["RecType", "C1", "C2", "C3"], { RecType: [58] });
    const c = (cfg || []).find((x) => str(x.C1) || str(x.C2) || str(x.C3));
    if (c) params = [c.C1, c.C2, c.C3].map((n, i) => ({ kind: "param", code: i + 1, name: str(n), parent_code: null })).filter((x) => x.name);
  } catch { params = []; }
  const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  raw.sort((a, b) => String(day(a.Date)).localeCompare(String(day(b.Date))) || Number(b.Value1) - Number(a.Value1));
  const by = new Map();
  for (const x of raw) {
    const bcn = str(x.BCN); if (!bcn) continue;
    let p = by.get(bcn);
    const q = Number(x.Value1 || 0), t = Number(x.VchType), d = day(x.Date);
    if (!p) { p = { bcn, item_code: Number(x.ItemCode) || null, godown_code: Number(x.MCCode) || null, p1: str(x.C1), p2: str(x.C2), p3: str(x.C3),
      tag_price: null, cost: null, qty: 0, in_date: null, in_type: null, in_party: null, sold_date: null, sold_rate: null, sold_party: null, sold_count: 0, last_date: null }; by.set(bcn, p); }
    p.qty += q; p.last_date = d;
    if (Number(x.D4) > 0) p.tag_price = num(x.D4);
    if (x.MCCode) p.godown_code = Number(x.MCCode);
    if (q > 0 && !p.in_date) { p.in_date = d; p.in_type = t; p.in_party = t === 2 ? Number(x.CM1) || null : null; }
    if (q > 0 && t === 2) { p.cost = num(x.D1) || p.cost; p.in_party = Number(x.CM1) || p.in_party; if (p.in_type === 1) { p.in_type = 2; p.in_date = d; } }
    if (q < 0 && t === 9) { p.sold_date = d; p.sold_rate = num(x.D1) || null; p.sold_party = Number(x.CM1) || null; p.sold_count += 1; }
    if (q > 0 && t === 3 && p.sold_count > 0) p.sold_count -= 1;
  }
  const pieces = [...by.values()].map((p) => ({ ...p, qty: Math.round(p.qty * 1000) / 1000 }));
  return { pieces, params };
}

module.exports = { readMasters, readHeads, readVouchers, readPieces, hash };
