// Busy Recorder for MS Access Busy (Roopvarsha test data). READ-ONLY on Busy: it only copies and compares files.
// Keep the window open. Claude writes recorder-in.json, this answers in recorder-out.json:
//   {id,cmd:"start",label}  take the "before" picture    {id,cmd:"stop"}  compare and write recipes\<label>.json
//   {id,cmd:"cancel"}       forget the open recording     {id,cmd:"status"}
const fs = require("fs"), path = require("path"), M = require("mdb-reader"); const MDB = M.default || M;
const HERE = process.env.REC_DIR || path.dirname(process.argv[1]); const f = (n) => path.join(HERE, n);
const PAGE = 4096, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => { const l = `${new Date().toLocaleTimeString()}  ${s}`; console.log(l); try { fs.appendFileSync(f("recorder.log"), new Date().toISOString() + " " + s + "\n"); } catch {} };
const put = (n, o) => { fs.writeFileSync(f(n + ".tmp"), JSON.stringify(o, null, 1)); fs.renameSync(f(n + ".tmp"), f(n)); };
function dataDir() {
  try { const p = fs.readFileSync(f("data-path.txt"), "utf8").trim().replace(/"/g, ""); if (p) return p; } catch {}
  const c = JSON.parse(fs.readFileSync(path.join(process.env.ProgramData || "C:\\ProgramData", "BusyLink", "config.json"), "utf8"));
  const y = (c.company && c.company.file) || (c.access && c.access.file); if (!y) throw new Error("Busy Link is not linked to an MS Access company."); return path.dirname(y);
}
const bds = (d) => fs.readdirSync(d).filter((n) => /^db.*\.bds$/i.test(n));
function company(d) { return String(new MDB(fs.readFileSync(path.join(d, "db.bds"))).getTable("Company").getData({ columns: ["Name"] })[0].Name).trim(); }
// Busy writes its last pieces a few seconds late: wait until size and time stay still
async function settle(d) { let last = "", still = 0; for (let i = 0; i < 40; i++) { const k = bds(d).map((n) => { const s = fs.statSync(path.join(d, n)); return s.size + ":" + s.mtimeMs; }).join(); still = k === last ? still + 1 : 0; last = k; if (still >= 5) return; await sleep(1000); } throw new Error("Busy's files keep changing. Is someone else working in this company?"); }
async function snap(d, to) {
  for (let t = 0; t < 3; t++) { await settle(d); const a = bds(d).map((n) => fs.statSync(path.join(d, n)).mtimeMs).join();
    for (const n of bds(d)) fs.copyFileSync(path.join(d, n), path.join(to, n));
    if (a === bds(d).map((n) => fs.statSync(path.join(d, n)).mtimeMs).join()) return; }
  throw new Error("Busy kept saving while the picture was taken. Try again.");
}
// which tables own the changed pages (page type 1 = data; bytes 4-7 = the table's definition page)
function touched(a, b) {
  const A = fs.openSync(a, "r"), B = fs.openSync(b, "r"), n = 1024 * PAGE, x = Buffer.alloc(n), y = Buffer.alloc(n), own = new Set(); let pages = 0;
  for (let pos = 0; ; pos += n) { const i = fs.readSync(A, x, 0, n, pos), j = fs.readSync(B, y, 0, n, pos); if (!i && !j) break;
    if (i === j && x.compare(y, 0, j, 0, i) === 0) continue;
    for (let o = 0; o < Math.max(i, j); o += PAGE) { const pa = x.subarray(o, Math.min(o + PAGE, i)), pb = y.subarray(o, Math.min(o + PAGE, j)); if (pa.equals(pb)) continue; pages++;
      for (const p of [pa, pb]) if (p.length === PAGE && p[0] === 1 && p.toString("latin1", 4, 8) !== "LVAL") own.add(p.readUInt32LE(4)); } }
  fs.closeSync(A); fs.closeSync(B); return { own, pages };
}
function defs(db) { const o = new Map(); for (const r of db.getTable("MSysObjects").getData({ columns: ["Id", "Name", "Type"] })) if (r.Type === 1) o.set(Number(r.Id) & 0xffffff, r.Name); return o; }
const cell = (v) => v == null ? null : v instanceof Date ? (isNaN(v) ? null : v.toISOString()) : Buffer.isBuffer(v) ? "0x" + v.toString("hex").slice(0, 4000) : typeof v === "bigint" ? v.toString() : v;
function rows(db, t) { if (!db.getTableNames().includes(t)) return []; return db.getTable(t).getData().map((r) => { const o = {}; for (const c in r) o[c] = cell(r[c]); return JSON.stringify(o); }); }
function sysNames(file) { const db = new MDB(fs.readFileSync(file)); let d; try { d = defs(db); } catch { d = null; } return { db, d }; }
function compare(a, b) {
  const t = touched(a, b); if (!t.pages) return [];
  let q = sysNames(b); const names = q.d ? [...t.own].map((i) => q.d.get(i)).filter((n) => n && !/^MSys/i.test(n)) : q.db.getTableNames();
  const use = names.filter((n) => q.db.getTableNames().includes(n)); const after = {}; for (const n of use) after[n] = rows(q.db, n); q = null; if (global.gc) global.gc();
  let p = new MDB(fs.readFileSync(a)); const out = [];
  for (const n of use) { const had = rows(p, n), c = new Map(); for (const r of had) c.set(r, (c.get(r) || 0) + 1);
    const added = []; for (const r of after[n]) { const k = c.get(r) || 0; if (k) c.set(r, k - 1); else added.push(JSON.parse(r)); }
    const removed = []; for (const [r, k] of c) for (let i = 0; i < k; i++) removed.push(JSON.parse(r));
    if (added.length || removed.length) out.push({ file: path.basename(b), table: n, before: had.length, after: after[n].length, added, removed }); }
  return out;
}
let open = null; try { open = JSON.parse(fs.readFileSync(f("open.json"), "utf8")); } catch {}
async function run(c, d) {
  const B = f("before"), A = f("after"); for (const x of [B, A, f("recipes")]) fs.mkdirSync(x, { recursive: true });
  if (c.cmd === "status") return { open };
  if (c.cmd === "cancel") { open = null; fs.rmSync(f("open.json"), { force: true }); say("Recording cancelled."); return {}; }
  if (c.cmd === "start") { say("Getting ready…"); await snap(d, B); open = { label: c.label, at: new Date().toISOString() }; put("open.json", open); say(`● RECORDING: ${c.label}\n            Make this entry in Busy, save it ONCE, then reply "done" to Claude.`); return { open }; }
  if (c.cmd === "stop") { if (!open) throw new Error("No recording is open.");
    say("Reading what Busy changed…"); await snap(d, A); const t = []; for (const n of bds(A)) if (fs.existsSync(path.join(B, n))) t.push(...compare(path.join(B, n), path.join(A, n)));
    const file = `${open.label.replace(/[^\w -]/g, "")}_${open.at.slice(0, 19).replace(/[:T]/g, "-")}.json`; const rec = { label: open.label, started: open.at, stopped: new Date().toISOString(), company: name, tables: t };
    fs.writeFileSync(path.join(f("recipes"), file), JSON.stringify(rec)); say(`✔ Saved: ${open.label} (${t.length} tables changed)`); open = null; fs.rmSync(f("open.json"), { force: true });
    return { file, summary: t.map((x) => `${x.table} +${x.added.length} -${x.removed.length}`) }; }
  throw new Error("Unknown command " + c.cmd);
}
let name = "";
(async () => {
  console.log("\n  BUSY RECORDER for MS Access\n  ---------------------------");
  let d; try { d = dataDir(); name = company(d); } catch (e) { say("Could not find the Busy data: " + e.message); say("Close this window and tell Claude."); await sleep(6e5); return; }
  if (!/roopvarsha/i.test(name)) { say(`This is "${name}", not Roopvarsha. The recorder works only on the Roopvarsha test data.`); await sleep(6e5); return; }
  say(`Company: ${name}`); say(`Data: ${d}`); say("Ready. Keep this window open and tell Claude \"started\".");
  let last = null; try { last = JSON.parse(fs.readFileSync(f("recorder-out.json"), "utf8")).id; } catch {}
  for (;;) {
    put("recorder-status.json", { alive: new Date().toISOString(), company: name, data: d, open, files: bds(d).map((n) => { const s = fs.statSync(path.join(d, n)); return { n, mb: Math.round(s.size / 1e6), changed: s.mtime }; }) });
    let c = null; try { c = JSON.parse(fs.readFileSync(f("recorder-in.json"), "utf8").replace(/^\uFEFF/, "")); } catch {}
    if (c && c.id && c.id !== last) { last = c.id; const t = Date.now(); try { const r = await run(c, d); put("recorder-out.json", { id: c.id, ok: true, seconds: (Date.now() - t) / 1000, ...r }); } catch (e) { say("Problem: " + e.message); put("recorder-out.json", { id: c.id, ok: false, error: e.message }); } }
    await sleep(1000);
  }
})();
