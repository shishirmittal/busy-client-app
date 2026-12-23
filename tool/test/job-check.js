// The app's bill -> Busy rows, checked against a bill typed by hand in Busy's APP series (shop data: never in the repo).
//   node test/job-check.js <start.json> <recordings folder> <peek.json with the hand-typed APP bill>
const fs = require("fs"), path = require("path"), { plan } = require("../src/write/plan"), { fillAll } = require("../src/write/fill"), { toBusy } = require("../src/write/job");
const [, , start, dir, peekFile] = process.argv, db = JSON.parse(fs.readFileSync(start)), peek = JSON.parse(fs.readFileSync(peekFile));
const KEY = { Folio1: ["MasterCode", "MasterType"], DailySum: ["MasterCode1", "MasterCode2", "MasterType", "Date"] };
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) for (const x of JSON.parse(fs.readFileSync(path.join(dir, f))).tables) { if (!db[x.table]) continue;
  if (KEY[x.table]) for (const a of x.added) { const i = db[x.table].findIndex((r) => KEY[x.table].every((k) => r[k] === a[k])); if (i >= 0) db[x.table][i] = a; else db[x.table].push(a); } else db[x.table].push(...x.added); }
db.Master1.push(...peek.series.filter((s) => s.Code > 3500));
const hit = (r, w) => Object.entries(w).every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v));
const src = { testCopy: true, last: async (t, w, o) => db[t].filter((r) => hit(r, w)).reduce((a, r) => (!a || r[o] >= a[o] ? r : a), null), rows: async (t, w) => db[t].filter((r) => hit(r, w)), max: async (t, c, w) => db[t].reduce((a, r) => (w && !hit(r, w) ? a : Math.max(a, r[c] || 0)), 0) };
const SET = { series: "APP", counter_party: 2419, home_state: 1062, sale_type: 1218, sale_type_other_state: 1230, godown: 201, salesman_default: 1293, round_up: 1183, round_down: 1184, cash_account: 1, upi_account: 2812, card_account: 2814, discount_structure: 3133 };
(async () => {
  const want = peek.Tran1.find((t) => t.VchCode === 5223), job = { queue_id: 1, settings: SET, doc: { kind: "invoice", app_no: "INV/TEST", doc_date: "2026-12-22", party_code: null, party_name: "9999999999", party_mobile: null, pay_mode: "cash", made_by: "x" },
    lines: [{ bcn: "S10913673", item_code: 2633, qty: 1, rate: 2311, discount_pct: 10 }] };
  const doc = await toBusy(job, src, { number: 1, vchNo: "APP/101" }); doc.now = "2026-12-22T23:54:28.000Z";
  const p = await plan(doc, src), ins = await fillAll({ ...src, last: async (t, w, o) => (t === "Tran1" ? db.Tran1.filter((r) => r.VchType === 9).pop() : src.last(t, w, o)) }, p.ins);
  const skip = { VchOtherInfo: ["Transport"], CheckList: ["UserName", "Notes", "ComputerName"], POSDet: ["CashRecdAmt"], BillingDet: ["MobileNo"] }, same = (a, b) => (a == null || b == null ? (a ?? null) === (b ?? null) : typeof a === "number" ? Math.abs(a - b) < 0.0006 : a === b);
  let bad = 0, n = 0;
  for (const t of ["Tran1", "Tran2", "ItemParamDet", "POSDet", "VchOtherInfo", "BillingDet", "VchGSTSumItemWise", "CheckList", "Tran3"]) {
    const busy = peek[t].filter((r) => (r.VchCode ?? r.Code) === 5223), mine = ins.filter((x) => x[0] === t).map((x) => x[1]);
    if (busy.length !== mine.length) { bad++; console.log(t, "rows: mine", mine.length, "busy", busy.length); continue; }
    const key = (r) => [r.RecType, r.SrNo, r.MasterCode1].join(); busy.sort((a, b) => (key(a) < key(b) ? -1 : 1)); mine.sort((a, b) => (key(a) < key(b) ? -1 : 1));
    busy.forEach((b, i) => { for (const c of Object.keys(b)) { if (c === "CreationTime" || (skip[t] || []).includes(c)) continue; n++; if (!same(mine[i][c], b[c])) { bad++; console.log(`${t}.${c}: mine ${JSON.stringify(mine[i][c])} busy ${JSON.stringify(b[c])}`); } } });
  }
  // ---- purchase: RS/1 typed by hand in the APP purchase series ----
  for (const t of ["Tran1", "Tran2", "ItemParamDet", "POSDet", "VchOtherInfo", "BillingDet", "VchGSTSumItemWise", "Tran3"]) db[t].push(...peek[t].filter((r) => [5223, 5224].includes(r.VchCode)));
  db.CheckList.push(...peek.CheckList.filter((r) => [5223, 5224].includes(r.Code)));
  const pj = { queue_id: 2, settings: SET, doc: { kind: "purchase", app_no: "PUR/TEST", doc_date: "2026-10-15", party_code: 2869, party_name: "x", supplier_bill_no: "App Test", made_by: "x" },
    lines: [{ item_code: 2743, item_name: "x", qty: 1, rate: 5000, tag_price: 7500, p1: "120078", p2: "Tst", p3: "Test A" }] };
  const pd = await toBusy(pj, src, { number: 1, vchNo: "RS/1" }); pd.now = "2026-12-23T00:14:00.000Z";
  const pp = await plan(pd, src), pins = await fillAll(src, pp.ins); let pbad = 0, pn = 0; const pskip = { VchOtherInfo: ["OF1"], CheckList: ["UserName", "Notes", "ComputerName", "ActionTime"] };
  for (const t of ["Tran1", "Tran2", "ItemParamDet", "POSDet", "VchOtherInfo", "BillingDet", "VchGSTSumItemWise", "CheckList", "Tran3"]) {
    const busy = peek[t].filter((r) => (r.VchCode ?? r.Code) === 5225), mine = pins.filter((x) => x[0] === t).map((x) => x[1]);
    if (busy.length !== mine.length) { pbad++; console.log("purchase", t, "rows: mine", mine.length, "busy", busy.length); continue; }
    const key = (r) => [r.RecType, r.SrNo, r.MasterCode1].join(); busy.sort((a, b) => (key(a) < key(b) ? -1 : 1)); mine.sort((a, b) => (key(a) < key(b) ? -1 : 1));
    busy.forEach((b, i) => { for (const c of Object.keys(b)) { if (c === "CreationTime" || (pskip[t] || []).includes(c)) continue; pn++; if (!same(mine[i][c], b[c])) { pbad++; console.log(`purchase ${t}.${c}: mine ${JSON.stringify(mine[i][c])} busy ${JSON.stringify(b[c])}`); } } });
  }
  console.log(`app purchase vs hand-typed RS/1: ${pn} fields, ${pbad} differences; tags`, pp.tags.map((x) => x.bcn).join(" ")); bad += pbad;
  console.log(`app bill vs hand-typed APP/101: ${n} fields, ${bad} differences; total ${p.total} (Busy ${want.VchAmtBaseCur}); next would be`, require("../src/write/job").nextNo(want.VchNo));
  process.exit(bad ? 1 : 0);
})();
