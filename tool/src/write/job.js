// A bill saved in the phone app -> one voucher in Busy (MS Access). Busy Link asks the server every 20 seconds for the next bill.
// Order of safety: the server says writing is on for this shop -> the company is marked as a test copy (checked by busy-write.exe)
// -> the bill is worked out (plan.js) -> a journal file is saved -> everything is written in ONE transaction -> the result is reported.
const fs = require("fs"), os = require("os"), path = require("path");
const C = require("../config"), { post } = require("../sync"), { plan } = require("./plan"), { fillAll } = require("./fill"), access = require("./access");

const JOURNAL = path.join(C.DIR, "writes");
const say = (m) => { const e = new Error(m); e.plain = true; return e; };
const wall = (d = new Date()) => { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.000Z`; };
// APP/101 -> APP/102 (same width when Busy pads with zeros)
const nextNo = (s) => { const t = String(s).trim(), fy = /^(.*?)(\d+)(\D\d{2,4}-\d{2})$/.exec(t), m = fy || /^(.*?)(\d+)(\D*)$/.exec(t); if (!m) throw say(`Cannot tell the next number after ${t}.`); return m[1] + String(Number(m[2]) + 1).padStart(m[2].length, "0") + m[3]; };

// the app's bill -> what plan.js needs. `set` = this shop's Busy settings kept on the server; `pin` = fixed number (tests only)
async function toBusy(job, src, pin) {
  const d = job.doc, set = job.settings || {}, need = (k) => { if (set[k] == null) throw say(`Busy setting missing: ${k}.`); return set[k]; };
  if (d.kind !== "invoice" && d.kind !== "purchase") throw say("Only sales invoices and purchases are written into Busy for now.");
  const buy = d.kind === "purchase", type = buy ? 2 : 9, [series] = await src.rows("Master1", { MasterType: 21, Name: (buy ? "02" : "09") + need("series") });
  if (!series) throw say(`Busy has no ${buy ? "Purchase" : "Sales"} series named ${set.series}.`);
  const last = await src.last("Tran1", { VchSeriesCode: series.Code }, "VchCode");
  if (!last && !pin) throw say(`Save one bill by hand in the ${set.series} series first.`);
  const number = pin ? pin.number : last.AutoVchNo + 1, vchNo = pin ? pin.vchNo : nextNo(last.VchNo);
  if (buy) return purchase(job, src, { series, number, vchNo, need });
  const party = d.party_code || need("counter_party"), [pm] = await src.rows("Master1", { Code: party, MasterType: 2 });
  if (!pm) throw say("The party is not in Busy. Wait for the next copy from Busy and try again.");
  const [addr] = await src.rows("MasterAddressInfo", { MasterCode: party }), home = need("home_state"), inter = addr && addr.StateCodeLong && addr.StateCodeLong !== home;
  const lines = [];
  for (const l of job.lines) {
    if (!l.bcn) { lines.push({ item: l.item_code, qty: Number(l.qty), rate: Number(l.rate), disc: Number(l.discount_pct || 0), less: Number(l.less || 0) }); continue; }
    if (Number(l.qty) !== 1) throw say(`Tag ${l.bcn}: one tag is one piece.`);
    const h = await src.rows("ItemParamDet", { BCN: l.bcn }), first = h.filter((r) => r.Value1 > 0).sort((a, b) => (a.Date < b.Date ? -1 : 1))[0];
    if (!first) throw say(`Tag ${l.bcn} is not in Busy.`);
    lines.push({ item: first.ItemCode, rate: Number(l.rate), disc: Number(l.discount_pct || 0), less: Number(l.less || 0), tagPrice: first.D4, pieces: [{ bcn: l.bcn, p1: first.C1, p2: first.C2, p3: first.C3 }] });
  }
  const pos = { cash: need("cash_account"), upi: need("upi_account"), card: need("card_account") }, mode = d.pay_mode || "cash";
  if (!["cash", "upi", "card", "credit"].includes(mode)) throw say("This way of paying is not handled.");
  if (mode === "credit" && !d.party_code) throw say("A credit bill needs a party from Busy.");
  const typed = !d.party_code && d.party_name && !/^\+?\d[\d\s-]{6,}$/.test(d.party_name.trim());
  const [info] = last ? await src.rows("VchOtherInfo", { VchCode: last.VchCode }) : [];
  return { type, date: d.doc_date, series: series.Code, number, vchNo, party, stpt: inter ? need("sale_type_other_state") : need("sale_type"), godown: need("godown"),
    salesman: (set.salesmen || {})[d.made_by] || need("salesman_default"), homeState: home, roundUp: need("round_up"), roundDown: need("round_down"), pos, structure: set.discount_structure,
    billing: d.party_code ? undefined : { name: typed ? d.party_name.trim().slice(0, 60) : pm.PrintName || pm.Name, address1: "", mobile: d.party_mobile || "", gstin: "" },
    of: { OF1: d.doc_date.replace(/-/g, ""), OF2: "@0000000000000000" }, transport: (info && info.Transport) || "", station: "",
    lines, sundries: [], money: mode === "credit" ? [] : [{ acc: pos[mode], amount: "all", kind: mode }],
    user: "APP", pc: os.hostname().slice(0, 50), now: wall(), note: `App ${d.app_no}` };
}

// a purchase typed on the phone: the supplier, his bill number, and for each line an item, pieces, cost, tag price, brand / style / design
async function purchase(job, src, { series, number, vchNo, need }) {
  const d = job.doc, set = job.settings || {};
  if (!d.party_code) throw say("Pick the supplier from Busy's list.");
  if (!String(d.supplier_bill_no || "").trim()) throw say("The supplier's bill number is missing.");
  const [pm] = await src.rows("Master1", { Code: d.party_code, MasterType: 2 });
  if (!pm) throw say("The supplier is not in Busy. Wait for the next copy from Busy and try again.");
  // the GST type (local / other state, tax on top or inside) is the one this supplier's last bill in Busy used
  const before = await src.last("Tran1", { VchType: 2, MasterCode1: d.party_code }, "VchCode");
  const [addr] = await src.rows("MasterAddressInfo", { MasterCode: d.party_code }), home = need("home_state"), inter = addr && addr.StateCodeLong && addr.StateCodeLong !== home;
  const stpt = (before && before.CM1) || (inter ? set.purchase_type_other_state : set.purchase_type);
  if (!stpt) throw say(`${pm.Name} has no purchase bill in Busy yet. Enter this supplier's first bill in Busy by hand.`);
  const lines = job.lines.map((l) => {
    const n = Number(l.qty); if (!(n > 0) || n !== Math.round(n) || n > 500) throw say(`${l.item_name}: the number of pieces must be a whole number.`);
    return { item: l.item_code, rate: Number(l.rate), tagPrice: Number(l.tag_price) || 0, pieces: Array.from({ length: n }, () => ({ p1: l.p1 || "", p2: l.p2 || "", p3: l.p3 || "" })) };
  });
  return { type: 2, date: d.doc_date, series: series.Code, number, vchNo, billNo: String(d.supplier_bill_no).trim().slice(0, 25), billDate: d.supplier_bill_date || d.doc_date, party: d.party_code, stpt, godown: need("godown"),
    homeState: home, roundUp: need("round_up"), roundDown: need("round_down"), of: {}, transport: "", station: "", lines, sundries: [], money: [],
    user: "APP", pc: os.hostname().slice(0, 50), now: wall(), note: `App ${d.app_no}` };
}

// one bill, start to finish. Returns { vch_code, vch_no, total }.
async function writeOne(job, src) {
  const tag = `App ${job.doc.app_no}`, file = path.join(JOURNAL, `${job.queue_id}.json`);
  // already written once (the answer never reached the server)? Busy itself is asked, not our memory.
  const done = (await src.rows("CheckList", { Type: 2, Action: 1 })).find((r) => r.Notes === tag);
  if (done) { const [t] = await src.rows("Tran1", { VchCode: done.Code }); if (t) { const names = new Map(), tags = [];
      for (const r of t.VchType === 2 ? (await src.rows("ItemParamDet", { VchCode: t.VchCode })).sort((x, y) => x.AutoBCN - y.AutoBCN) : []) {
        if (!names.has(r.ItemCode)) names.set(r.ItemCode, ((await src.rows("Master1", { Code: r.ItemCode }))[0] || {}).Name || "");
        tags.push({ bcn: r.BCN, item: r.ItemCode, name: names.get(r.ItemCode), p1: r.C1, p2: r.C2, p3: r.C3, price: r.D4 }); }
      return { vch_code: t.VchCode, vch_no: String(t.VchNo).trim(), total: t.VchAmtBaseCur, again: true, tags }; } }
  if (!src.testCopy) throw say("Writing is switched off for this Busy company (it is not marked as a test copy).");
  const doc = await toBusy(job, src), p = await plan(doc, src), ins = await fillAll(src, p.ins);
  const before = []; for (const [t, k] of p.upd) before.push([t, k, (await src.rows(t, k))[0] || null]);
  const guards = [{ table: "Tran1", col: "VchCode", expect: p.vch_code - 1 }, { table: "Tran1", col: "AutoVchNo", where: { VchSeriesCode: doc.series }, expect: doc.number - 1 }];
  const ref = ins.find(([t]) => t === "Tran3"); if (ref) guards.push({ table: "Tran3", col: "RefCode", expect: ref[1].RefCode - 1 });
  const firstTag = ins.filter(([t, r]) => t === "ItemParamDet" && r.AutoBCN).map(([, r]) => r.AutoBCN).sort((x, y) => x - y)[0]; if (firstTag) guards.push({ table: "ItemParamDet", col: "AutoBCN", expect: firstTag - 1 });
  fs.mkdirSync(JOURNAL, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ state: "planned", at: new Date().toISOString(), queue_id: job.queue_id, app_no: job.doc.app_no, vch_code: p.vch_code, vch_no: p.vch_no, ins, upd: p.upd, before }));
  const r = await src.apply({ guards, ins, upd: p.upd });
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), state: "written", result: r }));
  return { vch_code: p.vch_code, vch_no: p.vch_no, total: p.total, exact: p.exact, rows: r, tags: p.tags };
}

let busy = false, companyId = null, quietUntil = 0;
async function tick() {
  const cfg = C.current();
  if (busy || !C.ready(cfg) || cfg.engine !== "access" || Date.now() < quietUntil) return;
  busy = true;
  try {
    if (!companyId) { const co = cfg.company; companyId = (await post(cfg, "company", { engine: cfg.engine, code: co.code, name: co.name, fy: co.fy, fy_database: co.fy_database, busy_version: co.busy_version })).company_id; }
    const { job, off } = await post(cfg, "write_next", { company_id: companyId });
    if (off) { quietUntil = Date.now() + 5 * 60000; return; }   // writing is not switched on for this shop: ask again in 5 minutes
    if (!job) return;
    C.log(`writing ${job.doc.app_no} into Busy…`);
    let out, err, src;
    try {
      const exe = path.join(path.dirname(process.execPath), "busy-write.exe");
      if (!fs.existsSync(exe)) throw say("This Busy Link is too old to write into Busy. Install the newest one.");
      src = await access.open(exe, cfg.company.file || cfg.access.file, job.secret || "");
      for (let i = 0; ; i++) {   // Busy saved something at the same moment: work it out again, up to 3 times
        try { out = await writeOne(job, src); break; } catch (e) { if (i < 2 && /Busy changed|locked|in use/i.test(e.message)) { await new Promise((r) => setTimeout(r, 1500)); continue; } throw e; }
      }
    } catch (e) { err = e; } finally { if (src) src.close(); }
    if (out) { C.log(`${job.doc.app_no} is in Busy as ${out.vch_no}${out.again ? " (was already there)" : ""}`); try { fs.writeFileSync(C.SYNC_NOW, "1"); } catch { /* next copy picks it up */ } }
    else C.log(`${job.doc.app_no} was NOT written: ${err.message}`);
    await post(cfg, "write_done", { queue_id: job.queue_id, ok: !!out, ...(out ? { vch_code: out.vch_code, vch_no: out.vch_no, total: out.total, exact: out.exact !== false, tags: (out.tags || []).slice(0, 3000) } : { error: String(err.message).slice(0, 400) }) });
  } catch (e) { C.log(`write check failed: ${e.message}`); quietUntil = Date.now() + 60000; } finally { busy = false; }
}
function start() { setInterval(() => { void tick(); }, 20000); }
module.exports = { start, tick, toBusy, writeOne, nextNo };
