// Replays recorded Busy vouchers through write/plan.js and compares every field with what Busy itself wrote.
//   node test/replay.js <start.json> <folder of recordings>     (the data is a shop's own: never put it in the repo)
const fs = require("fs"), path = require("path"), { plan } = require("../src/write/plan"), { fillAll } = require("../src/write/fill");
const [, , start, dir] = process.argv, db = JSON.parse(fs.readFileSync(start));
const SKIP_T = new Set(["Help2", "Config", "MastFootPrint"]);
const SKIP_C = { Tran1: ["CreationTime"], CheckList: ["ActionTime", "UserName", "ComputerName"] };
const KEY = { Folio1: ["MasterCode", "MasterType"], DailySum: ["MasterCode1", "MasterCode2", "MasterType", "Date"] };
const eq = (a, b) => { const z = (x) => x === null || x === undefined || x === "" || x === 0 || x === false || String(x).startsWith("1899-12-30T00:00:00"); if (z(a) && z(b)) return true; return typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 0.0006 : a === b; };
// Busy keeps the typed discount as text: "10PP+89AB" = 10 % and 89 rupees more
const disc = (l) => { const m = /^(-?[\d.]+)PP(?:\+(-?[\d.]+)AB)?$/.exec(l.C1 || ""); return m && l.D9 ? { disc: +m[1], less: +(m[2] || 0), discText: l.C1 } : { disc: l.D9, discText: l.C1 }; };
const hit = (r, w) => Object.entries(w).every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v));
const strict = (a, b) => (a === null || a === undefined || b === null || b === undefined ? (a ?? null) === (b ?? null) : typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 0.0006 : a === b);
const src = { last: async (t, w, o) => db[t].filter((r) => hit(r, w)).reduce((a, r) => (!a || r[o] >= a[o] ? r : a), null), rows: async (t, w) => { if (!db[t]) throw new Error("no table " + t); return db[t].filter((r) => hit(r, w)); }, max: async (t, c, w) => db[t].reduce((a, r) => (w && !hit(r, w) ? a : Math.max(a, r[c] || 0)), 0) };

// the document as the app would send it: only what a person types or scans
function docOf(R) {
  const t = (n) => ((R.tables.find((x) => x.table === n) || {}).added || []), T1 = t("Tran1")[0], L = t("Tran2"), O = t("VchOtherInfo")[0], B = t("BillingDet")[0], P = t("ItemParamDet"), M = t("POSDet")[0];
  const items = L.filter((l) => l.RecType === 2).sort((a, b) => a.SrNo - b.SrNo), party = db.Master1.find((m) => m.Code === T1.MasterCode1), a = db.MasterAddressInfo.find((m) => m.MasterCode === T1.MasterCode1) || {};
  const typed = B && (B.PartyName !== (party.PrintName || party.Name) || B.MobileNo !== (a.Mobile || ""));
  const money = []; if (M && M.CashAmt) money.push({ acc: M.CashAccCode, amount: M.CashAmt, kind: "cash" }); if (M && M.CCAmt1) money.push({ acc: M.CCAccCode1, amount: M.CCAmt1, kind: "upi" });
  return { type: T1.VchType, date: T1.Date.slice(0, 10), series: T1.VchSeriesCode, number: T1.AutoVchNo, vchNo: T1.VchNo.trim(), billNo: T1.VchType === 2 ? O.PurchaseBillNo : undefined, billDate: T1.VchType === 2 ? O.PurchaseBillDate.split("-").reverse().join("-") : undefined,
    party: T1.MasterCode1, stpt: T1.CM1, godown: T1.MasterCode2, salesman: T1.CM4, homeState: 1062, roundUp: 1183, roundDown: 1184, pos: { cash: 1, upi: 2812, card: 2814 }, structure: 3133,
    billing: typed ? { name: B.PartyName, address1: B.Address1, mobile: B.MobileNo, gstin: B.GSTNo } : undefined, of: Object.fromEntries(Object.entries(O).filter(([k, v]) => /^OF\d+$/.test(k) && v)), transport: O.Transport, station: O.Station,
    lines: items.map((l) => ({ item: l.MasterCode1, rate: l.D4, ...disc(l), tagPrice: l.D26, pieces: P.filter((p) => p.VchItemSN === l.SrNo).sort((x, y) => x.SrNo - y.SrNo || x.AutoBCN - y.AutoBCN).map((p) => ({ bcn: T1.VchType === 2 ? undefined : p.BCN, p1: p.C1, p2: p.C2, p3: p.C3 })) })),
    sundries: L.filter((l) => l.RecType === 3 && ![1183, 1184].includes(l.MasterCode1)).map((l) => ({ code: l.MasterCode1, amount: l.Value3 })), money, user: "x", pc: "x", now: "2026-12-22T16:00:00.000Z" };
}

(async () => {
  let bad = 0, fields = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    const R = JSON.parse(fs.readFileSync(path.join(dir, f))), out = [];
    let p; try { p = await plan(docOf(R), src); } catch (e) { console.log("✗", R.label, "->", e.message); bad++; }
    if (p) {
      const mine = {}; for (const [t, r] of await fillAll(src, p.ins)) (mine[t] ||= []).push(r);
      for (const [t, k, s] of p.upd) (mine[t] ||= []).push({ ...db[t].find((r) => hit(r, k)), ...s });
      const names = new Set([...Object.keys(mine), ...R.tables.map((x) => x.table)]);
      for (const t of names) { if (SKIP_T.has(t)) continue;
        const busy = [...((R.tables.find((x) => x.table === t) || {}).added || [])], my = mine[t] || [], score = (a, b) => { let n = 0; for (const c of Object.keys(b)) if (!eq(a[c], b[c])) n++; return n; };
        for (const m of my) { let bi = -1, bs = 1e9; busy.forEach((b, i) => { if (KEY[t] && !KEY[t].every((k) => eq(m[k], b[k]))) return; const s = score(m, b); if (s < bs) { bs = s; bi = i; } });
          if (bi < 0) { const old = KEY[t] && db[t].find((r) => hit(r, Object.fromEntries(KEY[t].map((k) => [k, m[k]])))); if (old && !score(m, old)) continue; out.push(`${t}: extra row ${JSON.stringify(m).slice(0, 220)}`); continue; }
          const b = busy.splice(bi, 1)[0]; for (const c of Object.keys(b)) { if ((SKIP_C[t] || []).includes(c)) continue; fields++; if (!(process.env.LOOSE ? eq : strict)(m[c], b[c])) out.push(`${t}.${c}${KEY[t] ? "[" + KEY[t].map((k) => String(b[k]).slice(0, 10)).join() + "]" : b.SrNo ? "#" + (b.RecType || "") + "/" + b.SrNo : ""}: mine ${JSON.stringify(m[c])} busy ${JSON.stringify(b[c])}`); } }
        for (const b of busy) out.push(`${t}: missing row ${JSON.stringify(b).slice(0, 300)}`);
      }
      console.log(out.length ? "✗" : "✓", R.label, p.exact ? "" : "(stock value not certain)", out.length ? out.length + " differences" : ""); out.slice(0, 40).forEach((x) => console.log("    ", x)); bad += out.length;
    }
    // go on from what Busy really did
    for (const x of R.tables) { if (!db[x.table]) continue; const s = (r) => JSON.stringify(Object.keys(r).sort().map((k) => r[k]));
      if (KEY[x.table]) for (const a of x.added) { const i = db[x.table].findIndex((r) => KEY[x.table].every((k) => r[k] === a[k])); if (i >= 0) db[x.table][i] = a; else db[x.table].push(a); }
      else { const gone = new Set((x.removed || []).map(s)); if (gone.size) db[x.table] = db[x.table].filter((r) => !gone.has(s(r))); db[x.table].push(...x.added); } }
  }
  console.log(`\n${fields} fields compared, ${bad} differences`); process.exit(bad ? 1 : 0);
})();
