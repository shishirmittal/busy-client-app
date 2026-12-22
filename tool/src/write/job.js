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
  if (d.kind !== "invoice") throw say("Only sales invoices are written into Busy for now.");
  const type = 9, [series] = await src.rows("Master1", { MasterType: 21, Name: "09" + need("series") });
  if (!series) throw say(`Busy has no Sales series named ${set.series}.`);
  const last = await src.last("Tran1", { VchSeriesCode: series.Code }, "VchCode");
  if (!last && !pin) throw say(`Save one bill by hand in the ${set.series} series first.`);
  const number = pin ? pin.number : last.AutoVchNo + 1, vchNo = pin ? pin.vchNo : nextNo(last.VchNo);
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

// one bill, start to finish. Returns { vch_code, vch_no, total }.
async function writeOne(job, src) {
  const tag = `App ${job.doc.app_no}`, file = path.join(JOURNAL, `${job.queue_id}.json`);
  // already written once (the answer never reached the server)? Busy itself is asked, not our memory.
  const done = (await src.rows("CheckList", { Type: 2, Action: 1 })).find((r) => r.Notes === tag);
  if (done) { const [t] = await src.rows("Tran1", { VchCode: done.Code }); if (t) return { vch_code: t.VchCode, vch_no: String(t.VchNo).trim(), total: t.VchAmtBaseCur, again: true }; }
  if (!src.testCopy) throw say("Writing is switched off for this Busy company (it is not marked as a test copy).");
  const doc = await toBusy(job, src), p = await plan(doc, src), ins = await fillAll(src, p.ins);
  const before = []; for (const [t, k] of p.upd) before.push([t, k, (await src.rows(t, k))[0] || null]);
  const guards = [{ table: "Tran1", col: "VchCode", expect: p.vch_code - 1 }, { table: "Tran1", col: "AutoVchNo", where: { VchSeriesCode: doc.series }, expect: doc.number - 1 }];
  const ref = ins.find(([t]) => t === "Tran3"); if (ref) guards.push({ table: "Tran3", col: "RefCode", expect: ref[1].RefCode - 1 });
  fs.mkdirSync(JOURNAL, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ state: "planned", at: new Date().toISOString(), queue_id: job.queue_id, app_no: job.doc.app_no, vch_code: p.vch_code, vch_no: p.vch_no, ins, upd: p.upd, before }));
  const r = await src.apply({ guards, ins, upd: p.upd });
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), state: "written", result: r }));
  return { vch_code: p.vch_code, vch_no: p.vch_no, total: p.total, exact: p.exact, rows: r };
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
    await post(cfg, "write_done", { queue_id: job.queue_id, ok: !!out, ...(out ? { vch_code: out.vch_code, vch_no: out.vch_no, total: out.total, exact: out.exact !== false } : { error: String(err.message).slice(0, 400) }) });
  } catch (e) { C.log(`write check failed: ${e.message}`); quietUntil = Date.now() + 60000; } finally { busy = false; }
}
function start() { setInterval(() => { void tick(); }, 20000); }
module.exports = { start, tick, toBusy, writeOne, nextNo };
