// Works out every row Busy writes for one voucher: sale (9), sales return (3), purchase (2), purchase return (10).
// PURE: it reads through `src` and returns a list of changes; it never touches Busy itself.
// Every rule here comes from the recordings of 22 Dec 2026 (docs/busy-access-writing.md) and is replayed against them in test/replay.js.
//   src.rows(table, where) -> rows;  where = { Col: value | [values] };  src.max(table, col, where) -> number
const Z = "1899-12-30T00:00:00.000Z", Z19 = "1900-01-01T00:00:00.000Z";
const r2 = (n) => { const x = Math.round((Math.abs(n) + 1e-9) * 100) / 100; return n < 0 ? -x || 0 : x; };
// Busy's own rounding of a computed discount or tax: VB's Round (an exact half goes to the even paisa). 0 misses on 351 half-paisa cases.
const vb = (n) => { const y = n * 100, f = Math.floor(y); return (y - f === 0.5 ? (f % 2 ? f + 1 : f) : Math.round(y)) / 100; };
const day = (d) => `${String(d).slice(0, 10)}T00:00:00.000Z`;
const pad = (s) => String(s).padStart(25, " ");
const dmy = (d) => String(d).slice(0, 10).split("-").reverse().join("-");
const TYPES = {
  9: { name: "sale", side: "sale", stock: -1, party: -1 }, 3: { name: "sales return", side: "sale", stock: 1, party: 1 },
  2: { name: "purchase", side: "buy", stock: 1, party: 1 }, 10: { name: "purchase return", side: "buy", stock: -1, party: -1 },
};
class Refuse extends Error {}
const no = (m) => { throw new Refuse(m); };

async function one(src, t, w, what) { const r = await src.rows(t, w); if (!r.length) no(`${what} was not found in Busy.`); return r[0]; }

/* doc = { type, date, series, number, vchNo, billNo?, billDate?, party, stpt, godown, salesman?, billing?{name,address1,mobile,gstin,...}, of?{OF1..}, transport?, station?,
           lines:[{ item, pieces:[{bcn?,p1,p2,p3,price}], qty? (untagged), rate, disc? (%), less? (rupees a piece), tagPrice }], sundries:[{code, amount}], money:[{acc, amount, kind:'cash'|'upi'|'card'}], user, pc, now } */
async function plan(doc, src) {
  const T = TYPES[doc.type] || no("This kind of voucher is not handled.");
  const D = day(doc.date), ins = [], upd = [], V = pad(doc.vchNo), sale = T.side === "sale";
  if (!doc.lines || !doc.lines.length) no("There are no items.");
  if ((await src.rows("Tran1", { VchType: doc.type, VchSeriesCode: doc.series, VchNo: V })).length) no(`${doc.vchNo} is already in Busy.`);
  const party = await one(src, "Master1", { Code: doc.party, MasterType: 2 }, "The party");
  const addr = (await src.rows("MasterAddressInfo", { MasterCode: doc.party }))[0] || {};
  const st = await one(src, "Master1", { Code: doc.stpt, MasterType: sale ? 13 : 14 }, "The sale / purchase type");
  const inter = !!st.I1, incl = !!st.B13;
  const vc = (await src.max("Tran1", "VchCode")) + 1;
  const base = { VchCode: vc, VchType: doc.type, Date: D, VchNo: V, VchSeriesCode: doc.series };

  // items
  const L = []; let taxable = 0, tax1 = 0, tax2 = 0, gross = 0, qtyAll = 0;
  for (const [i, l] of doc.lines.entries()) {
    const it = await one(src, "Master1", { Code: l.item, MasterType: 6 }, `Item on line ${i + 1}`);
    const tc = (await src.rows("MasterSupport", { MasterCode: it.CM8, MasterType: 25 }))[0]; if (!tc) no(`${it.Name}: no GST rate in Busy.`);
    const tagged = (l.pieces || []).length > 0, q = tagged ? l.pieces.length : Number(l.qty) || 0; if (!(q > 0)) no(`${it.Name}: no pieces.`);
    if (!tagged && (await src.rows("ItemParamDet", { ItemCode: l.item })).length && !doc.allowSold) no(`${it.Name} is kept by tags in Busy: scan the tag.`);
    const rate = Number(l.rate); if (!(rate > 0)) no(`${it.Name}: the rate is missing.`);
    // the shop's discount: a % and, on top, rupees knocked off per piece (Busy shows it as "10PP+89AB")
    const pct = Number(l.disc || 0), less = Number(l.less || 0), d10 = r2(vb(rate * pct / 100) + less), d9 = less ? r2(d10 / rate * 100) : pct; if (d10 < 0 || d10 >= rate) no(`${it.Name}: the discount is more than the rate.`);
    const net = r2(rate - d10), amt = r2(net * q);
    const p1 = inter ? tc.D2 : tc.D1, p2 = inter ? 0 : tc.D8, all = p1 + p2;
    const t1 = incl ? vb(amt * p1 / (100 + all)) : r2(amt * p1 / 100), t2 = incl ? vb(amt * p2 / (100 + all)) : r2(amt * p2 / 100);
    const tx = incl ? r2(amt - t1 - t2) : amt;
    taxable += tx; tax1 += t1; tax2 += t2; gross += incl ? amt : r2(amt + t1 + t2); qtyAll += q;
    L.push({ pct, less, l, it, q, rate, d9, d10, net, amt, p1, p2, t1, t2, tx, n: i + 1 });
  }
  taxable = r2(taxable); tax1 = r2(tax1); tax2 = r2(tax2);
  // freight and the like, then round off
  const S = [];
  for (const s of doc.sundries || []) { const m = await one(src, "Master1", { Code: s.code, MasterType: 9 }, "The bill sundry"); S.push({ m, amount: r2(s.amount), add: !!m.I1 }); }
  const before = r2(gross + S.reduce((a, s) => a + (s.add ? s.amount : -s.amount), 0)), // a purchase may carry the supplier's own bill total: the difference goes to Rounded Off, never more than a rupee
    total = doc.type === 2 && doc.total != null ? r2(doc.total) : Math.floor(before + 0.5 + 1e-9), ro = r2(total - before);
  if (Math.abs(ro) >= 1) no(`The items come to ${before}, the supplier's total is ${total}: please check.`);
  if (ro) S.push({ m: await one(src, "Master1", { Code: ro > 0 ? doc.roundUp : doc.roundDown, MasterType: 9 }, "Rounded Off"), amount: Math.abs(ro), add: ro > 0 });

  // account lines: + is credit, - is debit
  const g = T.party, acc = [], put = (code, v) => { if (r2(v)) acc.push({ code, v: r2(v) }); };
  const money = (doc.money || []).map((m) => (m.amount === "all" ? { ...m, amount: total } : m)).filter((m) => m.amount > 0), paid = r2(money.reduce((a, m) => a + m.amount, 0));
  if (paid > total) no("More money than the bill."); if (paid && doc.type !== 9) no("Money is only taken on a sale.");
  for (const m of money) put(m.acc, g * m.amount);
  put(doc.party, g * (total - paid)); put(st.CM1, -g * taxable);
  const byAcc = new Map(); for (const s of S) byAcc.set(s.m.CM1, (byAcc.get(s.m.CM1) || 0) + (s.add ? -g : g) * s.amount);
  for (const [c, v] of byAcc) put(c, v);
  put(st.CM4, -g * tax1); if (!inter) put(st.CM7, -g * tax2);
  if (Math.abs(acc.reduce((a, x) => a + x.v, 0)) > 0.001) no("The voucher does not balance.");
  const cash = money.filter((m) => m.kind === "cash").map((m) => m.acc), hasCash = cash.length > 0;
  for (const a of acc) a.flow = hasCash && !cash.includes(a.code) ? a.v : 0;

  const regd = doc.billing && doc.billing.gstin !== undefined ? (doc.billing.gstin ? 1 : 0) : (party.I14 || 0), gstin = doc.billing && doc.billing.gstin !== undefined ? doc.billing.gstin : addr.GSTNo || "";
  const state = addr.StateCodeLong || doc.homeState, sm = await one(src, "Master1", { Code: state, MasterType: 56 }, "The party's state"), tin = doc.tinOf ? doc.tinOf(sm) : String(sm.C1 || "").trim();
  ins.push(["Tran1", { ...base, StockUpdationDate: D, MasterCode1: doc.party, MasterCode2: doc.godown, Stamp: 1, AutoVchNo: doc.number, CM1: doc.stpt, CM4: sale ? doc.salesman || 0 : 0, VchAmtBaseCur: total, VchSalePurcAmt: taxable, OrgVchAmtBaseCur: total,
    CreationTime: `1899-12-30T${doc.now.slice(11, 19)}.000Z`, POSEnabled: doc.type !== 2, InputType: sale ? 1 : 0, GSTRepBasis: doc.type === 9 ? 1 : 0, EInvAckDate: doc.type === 9 || doc.type === 10 ? Z19 : Z }]);

  let auto = doc.type === 2 ? await src.max("ItemParamDet", "AutoBCN") : 0;
  const mark = doc.type === 2 ? await barcodePattern(src) : null, tags = [];
  for (const x of L) {
    const { l, it, q } = x, s = T.stock, unit = it.CM1, sup = (await src.rows("MasterSupport", { MasterCode: l.item, MasterType: 6 })).find((r) => r.I1 === 501);
    const tag = l.tagPrice != null ? l.tagPrice : l.rate;
    ins.push(["Tran2", { ...base, RecType: 2, MasterCode1: l.item, MasterCode2: doc.godown, SrNo: x.n, Value1: s * q, Value2: s * q, Value3: s * x.tx, D1: s * q, D2: x.net, D3: x.net, D4: x.rate,
      D5: sale ? x.amt : incl ? x.amt : r2(x.amt + x.t1 + x.t2), D6: r2(x.tx / q), D8: 1, D9: x.d9, D10: x.d10, D11: r2(x.t1 + x.t2), D12: x.p1, D14: x.t1, D26: tag, D33: x.p2, D34: x.t2,
      CM1: doc.party, CM2: unit, CM3: it.CM2 || unit, CM4: doc.stpt, CM6: sale ? doc.salesman || 0 : 0, CM7: sale ? (x.d9 || /PP/.test(l.discText || "") ? (sup && sup.CM1) || doc.structure || 501 : 501) : 501, C1: l.discText != null ? l.discText : sale ? `${x.pct}PP${x.pct || x.less ? `+${x.less}AB` : ""}` : "0.00" }]);
    ins.push(["VchGSTSumItemWise", { VchCode: vc, ItemCode: l.item, ItemSrNo: x.n, PartyCode: doc.party, TaxCatCode: it.CM8, STPTCode: doc.stpt, VchNo: doc.type === 2 ? pad(doc.billNo || "") : V, VchSeriesCode: doc.series, VchDate: D, VchType: doc.type, HSNCode: it.HSNCode || "",
      PartyStateTinDigit: tin, PartyStateCode: state, BDStateTinDigit: tin, BDStateCode: state, POSStateTinDigit: tin, POSStateCode: state, TaxableAmt: x.tx, TaxRate: x.p1, TaxRate1: x.p2, TaxAmt: x.t1, TaxAmt1: x.t2, LocType: inter ? 1 : 0, ZeroTaxType: 3, ActualSaleAmt: x.tx,
      ItemMainQty: q, ItemAltQty: q, I1: sale ? 1 : 0, I2: doc.type === 3 ? 6 : 0, OrgVchNo: doc.type === 2 ? doc.vchNo : "", OrgVchDate: doc.type === 9 ? Z : doc.type === 2 ? day(doc.billDate || doc.date) : D, GSTRepBasis: doc.type === 9 ? 1 : 0, TypeOfDealer: regd, CM2: st.CM1, GSTIN: gstin }]);
    for (const [k, p] of (l.pieces || []).entries()) {
      let bcn = p.bcn, ab = 0, sr = k + 1;
      if (doc.type === 2) { ab = ++auto; bcn = mark.prefix + String(ab).padStart(mark.digits, "0"); tags.push({ bcn, item: l.item, name: it.Name, p1: p.p1, p2: p.p2, p3: p.p3, price: tag }); }
      else {
        const h = await src.rows("ItemParamDet", { BCN: bcn }); if (!h.length) no(`Tag ${bcn} is not in Busy.`);
        const left = h.reduce((a, r) => a + r.Value1, 0); if (T.stock < 0 && left < 1 && !doc.allowSold) no(`Tag ${bcn} is not in stock.`); if (h.some((r) => r.ItemCode !== l.item)) no(`Tag ${bcn} belongs to another item.`);
        if (l.pieces.length === 1) sr = h[0].SrNo;
      }
      const v = l.pieceRate != null ? l.pieceRate : l.rate;
      ins.push(["ItemParamDet", { VchCode: vc, VchType: doc.type, Date: D, VchNo: V, RecType: 1, VchItemSN: x.n, ItemCode: l.item, MCCode: doc.godown, SrNo: sr, CM1: doc.party, C1: p.p1 || "", C2: p.p2 || "", C3: p.p3 || "", C12: sale ? "0" : "", C13: sale ? "0" : "", Value1: s, Value2: s, D1: v, D2: v, D4: tag, D5: s * v, D6: 1, D7: s * v, D8: v, D9: v, BCN: bcn, AutoBCN: ab, OrgDate: Z }]);
    }
  }
  S.forEach((s, i) => ins.push(["Tran2", { ...base, RecType: 3, MasterCode1: s.m.Code, SrNo: i + 1, Value3: s.amount }]));
  acc.forEach((a, i) => ins.push(["Tran2", { ...base, RecType: 1, MasterCode1: a.code, SrNo: i + 1, Value1: a.v, CashFlow: a.flow }]));
  const due = acc.find((a) => a.code === doc.party);
  if (due && party.B2) ins.push(["Tran3", { RefCode: (await src.max("Tran3", "RefCode")) + 1, RecType: 1, Method: 1, VchCode: vc, VchType: doc.type, MasterCode1: doc.party, SrNo: 1, Date: D, DueDate: D, No: pad(doc.type === 2 ? doc.billNo || doc.vchNo : doc.vchNo), Status: due.v < 0 ? 2 : 1, Type: 1, BrokerCode: sale ? doc.salesman || 0 : 0, Value1: due.v, MfgDate: D, CM1: doc.godown, NewRefVchType: doc.type, NewRefVchCode: vc }]);
  if (money.length) { const sum = (k) => r2(money.filter((m) => m.kind === k).reduce((a, m) => a + m.amount, 0)), accOf = (k, d) => (money.find((m) => m.kind === k) || { acc: d }).acc, c = sum("cash");
    if (money.some((m) => !["cash", "upi", "card"].includes(m.kind)) || new Set(money.map((m) => m.kind)).size !== money.length) no("This way of paying is not handled.");
    ins.push(["POSDet", { VchCode: vc, CashAmt: c, CCAmt1: sum("upi"), CCAmt2: sum("card"), CashRecdAmt: c, CashAccCode: accOf("cash", doc.pos.cash), CCAccCode1: accOf("upi", doc.pos.upi), CCAccCode2: accOf("card", doc.pos.card) }]); }
  const of = doc.of || {}, b = doc.billing || {}, own = !doc.billing;
  ins.push(["VchOtherInfo", { VchCode: vc, ...of, Transport: doc.transport || "", Station: doc.station != null ? doc.station : "", PurchaseBillNo: doc.type === 2 ? doc.billNo || "" : doc.vchNo, PurchaseBillDate: dmy(doc.type === 2 ? doc.billDate || doc.date : doc.date), GrDate: doc.type === 9 || doc.type === 10 ? D : Z, I1: sale ? 0 : 1, PinCode: doc.type === 9 || doc.type === 10 ? addr.PINCode || "" : "", EWayBillDate: doc.type === 9 || doc.type === 10 ? Z19 : Z }]);
  if (doc.type !== 2) ins.push(["BillingDet", { VchCode: vc, PartyName: own ? party.PrintName || party.Name : b.name, Address1: own ? addr.Address1 || "" : b.address1 || "", Address2: own ? addr.Address2 || "" : "", Address3: own ? addr.Address3 || "" : "", Address4: own ? addr.Address4 || "" : "", MobileNo: own ? addr.Mobile || "" : b.mobile || "", Email: own ? addr.Email || "" : "", ITPAN: own ? addr.ITPAN || "" : "", StateCode: state, GSTNo: gstin, TypeOfDealer: regd }]);
  if (doc.type === 3 || doc.type === 10) ins.push(["OrgSalePurc", { VchCode: vc, VchDate: D }]);
  ins.push(["CheckList", { Type: 2, Code: vc, Action: 1, ActionTime: doc.now, UserName: doc.user, D1: qtyAll, D2: qtyAll, D3: total, ComputerName: doc.pc, ...(doc.note ? { Notes: doc.note } : {}) }]);

  await folio(src, doc, acc, L, T.stock, upd, ins);
  const exact = await dailySum(src, doc, D, vc, acc, L, T.stock, upd, ins);
  return { vch_code: vc, vch_no: doc.vchNo, total, taxable, tax: r2(tax1 + tax2), ins, upd, tags, exact };
}

async function barcodePattern(src) {
  const m = await src.max("ItemParamDet", "AutoBCN"), r = (await src.rows("ItemParamDet", { AutoBCN: m })).find((x) => x.BCN);
  if (!m || !r) no("Busy has not made any barcode by itself yet, so the numbering is not known.");
  const n = String(m), at = String(r.BCN).lastIndexOf(n); if (at < 0 || at + n.length !== r.BCN.length) no("Busy's barcode numbering is not of the known kind.");
  const older = (await src.rows("ItemParamDet", { AutoBCN: [1, 9, 99, 999, 9999].filter((x) => x < m) })).filter((x) => x.BCN && x.BCN.startsWith(r.BCN.slice(0, 1)));
  let digits = n.length; for (const o of older) { const z = o.BCN.length === r.BCN.length ? /0*$/.exec(o.BCN.slice(0, o.BCN.length - String(o.AutoBCN).length))[0].length + String(o.AutoBCN).length : 0; if (z > digits && r.BCN.slice(0, r.BCN.length - z) === o.BCN.slice(0, o.BCN.length - z)) digits = z; }
  return { prefix: r.BCN.slice(0, r.BCN.length - digits), digits };
}

async function parents(src, code, type) { const out = []; let p = (await src.rows("Master1", { Code: code }))[0]; while (p && p.ParentGrp && out.length < 12) { out.push(p.ParentGrp); p = (await src.rows("Master1", { Code: p.ParentGrp, MasterType: type }))[0]; } return out; }

// monthly totals: the account or item itself and every group above it
async function folio(src, doc, acc, L, stock, upd, ins) {
  const m = (Number(String(doc.date).slice(5, 7)) + 8) % 12, add = new Map();
  const bump = (code, type, col, v) => { const k = `${code}|${type}`; const o = add.get(k) || add.set(k, {}).get(k); o[col] = (o[col] || 0) + v; };
  for (const a of acc) for (const [i, c] of [a.code, ...(await parents(src, a.code, 1))].entries()) { const t = i ? 1 : 2; bump(c, t, `D${(a.v < 0 ? 11 : 23) + m}`, Math.abs(a.v)); if (a.flow) bump(c, t, `D${(a.flow < 0 ? 59 : 71) + m}`, Math.abs(a.flow)); }
  for (const x of L) for (const [i, c] of [x.l.item, ...(await parents(src, x.l.item, 5))].entries()) { const t = i ? 5 : 6, o = stock < 0 ? 0 : 12; bump(c, t, `D${11 + o + m}`, x.q); bump(c, t, `D${35 + o + m}`, x.q); bump(c, t, `D${59 + o + m}`, x.tx); }
  for (const [k, o] of add) { const [MasterCode, MasterType] = k.split("|").map(Number), r = await src.rows("Folio1", { MasterCode, MasterType }); if (r.length > 1) no("Busy's monthly totals have a double row.");
    if (!r.length) ins.push(["Folio1", { MasterCode, MasterType, ...o }]); else upd.push(["Folio1", { MasterCode, MasterType }, Object.fromEntries(Object.entries(o).map(([c, v]) => [c, (r[0][c] || 0) + v]))]); }
}

// day totals: accounts, and for items every later day worked out again (moving average; rule proven on JCM's SQL Busy, 18 Dec 2026)
async function dailySum(src, doc, D, vc, acc, L, stock, upd, ins) {
  const byA = new Map(); for (const a of acc) { const o = byA.get(a.code) || byA.set(a.code, { Dr1: 0, Cr1: 0, Dr3: 0, Cr3: 0 }).get(a.code); o[a.v < 0 ? "Dr1" : "Cr1"] += Math.abs(a.v); if (a.flow) o[a.flow < 0 ? "Dr3" : "Cr3"] += Math.abs(a.flow); }
  for (const [code, o] of byA) { const key = { MasterCode1: code, MasterCode2: 0, MasterType: 2, Date: D }, r = (await src.rows("DailySum", key))[0], put = Object.fromEntries(Object.entries(o).filter(([, v]) => v).map(([c, v]) => [c, ((r && r[c]) || 0) + v])); r ? upd.push(["DailySum", key, put]) : ins.push(["DailySum", { ...key, ...put }]); }
  let exact = true; const items = new Map(); for (const x of L) (items.get(x.l.item) || items.set(x.l.item, []).get(x.l.item)).push(x);
  for (const [item, xs] of items) {
    const key = (d, g) => ({ MasterCode1: item, MasterCode2: g, MasterType: 6, Date: d });
    const all = (await src.rows("DailySum", { MasterCode1: item, MasterType: 6 })), gods = new Set(all.map((r) => r.MasterCode2).filter(Boolean)); gods.add(doc.godown);
    if (gods.size > 1) no("Items kept in more than one godown are not handled yet.");
    const days = all.filter((r) => r.MasterCode2 === doc.godown).sort((a, b) => (a.Date < b.Date ? -1 : 1)), prev = days.filter((r) => r.Date < D).pop();
    let Q, V, last; if (prev) { Q = prev.D1; V = prev.D3; last = prev.D4; } else { const f = (await src.rows("Folio1", { MasterCode: item, MasterType: 6 }))[0] || {}; Q = f.D1 || 0; V = f.D3 || 0; last = Q ? V / Q : 0; if (Q < 0) exact = false; }
    const old = (await src.rows("Tran2", { RecType: 2, MasterCode1: item })).filter((l) => l.Date >= D);
    const mine = xs.map((x) => ({ VchType: doc.type, VchNo: pad(doc.vchNo), SrNo: x.n, Date: D, Value1: stock * x.q, Value3: stock * x.tx, mine: true }));
    const list = [...new Set([D, ...days.filter((r) => r.Date > D).map((r) => r.Date)])].sort();
    for (const d of list) {
      const row = days.find((r) => r.Date === d), today = [...old, ...mine].filter((l) => l.Date === d);
      const inn = (l) => (l.VchType === 2 || l.VchType === 8) && l.Value1 > 0;
      today.sort((a, b) => (inn(b) ? 1 : 0) - (inn(a) ? 1 : 0) || a.VchType - b.VchType || (a.VchNo < b.VchNo ? -1 : a.VchNo > b.VchNo ? 1 : a.SrNo - b.SrNo));
      for (const l of today) { const q = l.Value1, v = l.Value3;
        if (inn(l)) { if (Q < 0) { Q += q; V = r2(Q * (v / q)); } else { Q += q; V = r2(V + v); } }
        else if (q < 0 && Q <= 0) { Q += q; V = r2(V + v); }
        else { const avg = Q ? V / Q : last; if (q > 0 && !avg) exact = false; V = r2(V + r2(q * avg)); Q += q; }
        if (Math.abs(Q) < 1e-9) Q = 0; else last = V / Q;
      }
      if (!Q) V = 0;
      const c = { D1: Q, D2: Q, D3: V, D4: r2(last) };
      if (d === D) { const n = xs.reduce((a, x) => a + x.q, 0), t = xs.reduce((a, x) => a + x.tx, 0), p = stock < 0 ? "Dr" : "Cr"; for (const [k, v] of [["1", n], ["2", n], ["3", t]]) c[p + k] = ((row && row[p + k]) || 0) + v; }
      for (const g of [doc.godown, 0]) row ? upd.push(["DailySum", key(d, g), c]) : ins.push(["DailySum", { ...key(d, g), ...c }]);
    }
  }
  return exact;
}

module.exports = { plan, Refuse, r2, pad, day, TYPES };
