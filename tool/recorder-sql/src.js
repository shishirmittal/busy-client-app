// Busy Recorder for SQL Server Busy. READ-ONLY: only SELECT is ever sent, and only to a company whose name says UAT.
// Uses the connection Busy Link already has on this PC (the password stays on this PC, it is never shown or written anywhere).
// Keep the window open. Claude writes recorder-in.json, this answers in recorder-out.json:
//   {id,cmd:"start",label} | {id,cmd:"stop"} | {id,cmd:"cancel"} | {id,cmd:"status"}
//   {id,cmd:"look",table,where:{Col:[numbers]},top}   rows of one table (numbers only)     {id,cmd:"voucher",codes:[…]}   every row of a voucher
const fs = require("fs"), path = require("path"), zlib = require("zlib"), readline = require("readline"), crypto = require("crypto"), sql = require("mssql");
const C = require("../src/config");
const HERE = process.env.REC_DIR || path.dirname(process.argv[1]); const f = (n) => path.join(HERE, n);
const SMALL = 40000;       // tables up to this many rows are compared in full; bigger ones by SQL Server's own row checksum
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (s) => { console.log(`${new Date().toLocaleTimeString()}  ${s}`); try { fs.appendFileSync(f("recorder.log"), new Date().toISOString() + " " + s + "\n"); } catch {} };
const put = (n, o) => { fs.writeFileSync(f(n + ".tmp"), JSON.stringify(o, null, 1)); fs.renameSync(f(n + ".tmp"), f(n)); };
const cell = (v) => v == null ? null : v instanceof Date ? (isNaN(v) ? null : v.toISOString()) : Buffer.isBuffer(v) ? "0x" + v.toString("hex").slice(0, 4000) : v;
const text = (r) => { const o = {}; for (const c in r) if (c !== "__k") o[c] = cell(r[c]); return JSON.stringify(o); };
const md5 = (s) => crypto.createHash("md5").update(s).digest("base64");
const q = (n) => "[" + String(n).replace(/]/g, "]]") + "]";

let pool, dbs = [], company = "";
const T = new Map();       // "db.table" -> { small, now: Map(key -> count), file }
async function connect(cfg) {
  let host = String(cfg.sql.server || "localhost").trim(), port, instanceName;
  if (host.includes(",")) { const [h, p] = host.split(","); host = h.trim(); port = Number(p); }
  if (host.includes("\\")) { const [h, i] = host.split("\\"); host = h.trim(); instanceName = i.trim(); }
  if (host === "." || host.toLowerCase() === "(local)") host = "localhost";
  pool = new sql.ConnectionPool({ server: host, port: port || (instanceName ? undefined : 1433), user: cfg.sql.user, password: cfg.sql.password, database: cfg.company.fy_database,
    options: { encrypt: false, trustServerCertificate: true, instanceName, readOnlyIntent: true }, connectionTimeout: 20000, requestTimeout: 900000, pool: { max: 2, min: 0 } });
  await pool.connect();
}
const all = async (x) => (await pool.request().query(x)).recordset;
async function tables() {
  const out = [];
  for (const db of dbs) for (const r of await all(`SELECT s.name s, t.name n, SUM(p.rows) c FROM ${q(db)}.sys.tables t JOIN ${q(db)}.sys.schemas s ON s.schema_id=t.schema_id JOIN ${q(db)}.sys.partitions p ON p.object_id=t.object_id AND p.index_id IN (0,1) GROUP BY s.name,t.name`))
    out.push({ key: `${db}.${r.n}`, from: `${q(db)}.${q(r.s)}.${q(r.n)}`, name: r.n, db, count: Number(r.c) });
  return out;
}
function stream(x, onRow) { return new Promise((ok, no) => { const r = pool.request(); r.stream = true; let err; r.on("row", (row) => { try { const w = onRow(row); if (w) { r.pause(); w.once("drain", () => r.resume()); } } catch (e) { err = err || e; } }); r.on("error", (e) => { err = err || e; }); r.on("done", () => err ? no(err) : ok()); r.query(x); }); }
const bump = (m, k, n = 1) => { const v = (m.get(k) || 0) + n; if (v) m.set(k, v); else m.delete(k); };
// first picture of one table: every row goes to a packed file, its key stays in memory
async function first(t) {
  const small = t.count <= SMALL, now = new Map(), file = f(path.join("before", t.key + ".gz")), gz = zlib.createGzip({ level: 1 }), out = gz.pipe(fs.createWriteStream(file));
  await stream(`SELECT ${small ? "" : "BINARY_CHECKSUM(*) AS __k, "}* FROM ${t.from}`, (r) => { const s = text(r), k = small ? md5(s) : r.__k; bump(now, k); return gz.write(k + "\t" + s + "\n") ? null : gz; });
  gz.end(); await new Promise((r) => out.on("finish", r)); T.set(t.key, { small, now, file, later: [] });
}
async function oldRows(p, want) {   // the text of rows that are gone
  const need = new Map(want), out = []; const take = (k, s) => { const n = need.get(k); if (n) { out.push(JSON.parse(s)); if (n > 1) need.set(k, n - 1); else need.delete(k); } };
  for (let i = p.later.length - 1; i >= 0 && need.size; i--) take(p.later[i][0], p.later[i][1]);
  if (need.size) for await (const l of readline.createInterface({ input: fs.createReadStream(p.file).pipe(zlib.createGunzip()) })) { const i = l.indexOf("\t"); const k = l.slice(0, i); take(p.small ? k : Number(k), l.slice(i + 1)); if (!need.size) break; }
  return out;
}
// what changed since the last picture; the picture moves on to now
async function change() {
  const out = [];
  for (const t of await tables()) {
    const p = T.get(t.key); if (!p) { await first(t); if (t.count) out.push({ db: t.db, table: t.name, before: 0, after: t.count, added: [], removed: [], note: "new table" }); continue; }
    const now = new Map(), txt = new Map();
    if (p.small) await stream(`SELECT * FROM ${t.from}`, (r) => { const s = text(r), k = md5(s); bump(now, k); if (!p.now.has(k) || now.get(k) > p.now.get(k)) txt.set(k, s); });
    else await stream(`SELECT BINARY_CHECKSUM(*) AS __k FROM ${t.from}`, (r) => { bump(now, r.__k); });
    const add = [], del = [];
    for (const [k, n] of now) { const d = n - (p.now.get(k) || 0); if (d > 0) add.push([k, d]); }
    for (const [k, n] of p.now) { const d = n - (now.get(k) || 0); if (d > 0) del.push([k, d]); }
    if (!add.length && !del.length) continue;
    const size = (m) => { let n = 0; for (const v of m.values()) n += v; return n; };
    const e = { db: t.db, table: t.name, before: size(p.now), after: size(now), added: [], removed: [] };
    if (add.length > 5000 || del.length > 5000) { e.note = `rebuilt: ${add.length} in, ${del.length} out`; await first(t); out.push(e); continue; }
    if (p.small) for (const [k, n] of add) for (let i = 0; i < n; i++) e.added.push([k, txt.get(k)]);
    else for (let i = 0; i < add.length; i += 500) { const left = new Map(add.slice(i, i + 500)); await stream(`SELECT BINARY_CHECKSUM(*) AS __k, * FROM ${t.from} WHERE BINARY_CHECKSUM(*) IN (${[...left.keys()].join(",")})`, (r) => { e.added.push([r.__k, text(r)]); }); }
    e.removed = await oldRows(p, del); p.later.push(...e.added); e.added = e.added.map((x) => JSON.parse(x[1])); p.now = now; out.push(e);
  }
  return out;
}
async function ready() { if (T.size) return; fs.mkdirSync(f("before"), { recursive: true }); const ts = await tables(); const big = ts.filter((t) => t.count > SMALL).length; say(`Taking the first picture: ${ts.length} tables (${big} large). This takes a few minutes, only once.`);
  const at = Date.now(); let n = 0; for (const t of ts) { await first(t); if (++n % 40 === 0) say(`  ${n} of ${ts.length} tables`); } say(`  done in ${Math.round((Date.now() - at) / 1000)} seconds`); }
let open = null;
async function run(c) {
  if (c.cmd === "status") return { open, picture: T.size };
  if (c.cmd === "cancel") { open = null; say("Recording cancelled."); return {}; }
  if (c.cmd === "start") { say("Getting ready…"); if (T.size) await change(); else await ready(); open = { label: String(c.label), at: new Date().toISOString() }; say(`● RECORDING: ${open.label}\n             Make this entry in Busy, save it ONCE, then reply "done" to Claude.`); return { open }; }
  if (c.cmd === "stop") { if (!open) throw new Error("No recording is open."); say("Reading what Busy changed…"); await sleep(4000); const t = await change();
    fs.mkdirSync(f("recipes"), { recursive: true }); const file = `${open.label.replace(/[^\w -]/g, "")}_${open.at.slice(0, 19).replace(/[:T]/g, "-")}.json`;
    fs.writeFileSync(path.join(f("recipes"), file), JSON.stringify({ label: open.label, started: open.at, stopped: new Date().toISOString(), company, tables: t })); say(`✔ Saved: ${open.label} (${t.length} tables changed)`); open = null;
    return { file, summary: t.map((x) => `${x.db.split("_").pop()}.${x.table} +${x.added.length} -${x.removed.length}${x.note ? " " + x.note : ""}`) }; }
  if (c.cmd === "look" || c.cmd === "voucher") {
    const ts = await tables(), out = {}, codes = (c.codes || []).map(Number).filter(Number.isInteger);
    if (c.cmd === "voucher" && !codes.length) throw new Error("No voucher codes.");
    for (const t of ts) {
      if (c.cmd === "look" && t.name.toLowerCase() !== String(c.table).toLowerCase()) continue;
      const cols = new Set((await all(`SELECT name FROM ${q(t.db)}.sys.columns WHERE object_id = OBJECT_ID('${t.from.replace(/'/g, "''")}')`)).map((x) => x.name));
      const where = c.cmd === "voucher" ? { VchCode: codes } : c.where || {}; if (c.cmd === "voucher" && !cols.has("VchCode")) continue;
      const cond = Object.entries(where).map(([k, v]) => { if (!cols.has(k)) throw new Error(`${t.name} has no ${k}`); const n = [].concat(v).map(Number); if (!n.length || !n.every(Number.isFinite)) throw new Error("Numbers only."); return `${q(k)} IN (${n.join(",")})`; });
      const rows = (await all(`SELECT TOP ${Math.min(5000, Number(c.top) || 1000)} * FROM ${t.from}${cond.length ? " WHERE " + cond.join(" AND ") : ""}${c.last && cols.has(c.last) ? ` ORDER BY ${q(c.last)} DESC` : ""}`)).map((r) => JSON.parse(text(r)));
      if (rows.length || c.cmd === "look") out[t.key] = rows;
    }
    put(`look-${c.id}.json`, out); return { file: `look-${c.id}.json`, counts: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])) };
  }
  throw new Error("Unknown command " + c.cmd);
}
module.exports = { change, first, tables, T, _set: (p, d) => { pool = p; dbs = d; } };
if (!process.env.REC_TEST) (async () => {
  console.log("\n  BUSY RECORDER for SQL Server (read only)\n  ----------------------------------------");
  const stay = async (m) => { say(m); say("Leave this window open and send Claude a screenshot."); await sleep(6e6); };
  try {
    const cfg = C.current(); if (cfg.engine !== "sqlserver" || !cfg.company || !cfg.company.fy_database) return await stay("Busy Link on this computer is not linked to an SQL Server company.");
    company = String(cfg.company.name || ""); const base = /^(BusyComp\d+_db)1\d{4}$/i.exec(cfg.company.fy_database);
    if (!/uat/i.test(company) || !base) return await stay(`This is "${company}", not the UAT company. The recorder works only on UAT.`);
    await connect(cfg); const real = await all(`SELECT TOP 1 Name FROM ${q(base[1])}.dbo.Company`).catch(() => []);
    if (real[0] && !/uat/i.test(String(real[0].Name))) return await stay(`Busy says this company is "${String(real[0].Name).trim()}", not UAT. Stopped.`);
    dbs = [cfg.company.fy_database, ...(await all(`SELECT name FROM sys.databases WHERE name = '${base[1]}'`)).map((x) => x.name)];
  } catch (e) { return await stay("Could not open the Busy data: " + e.message); }
  say(`Company: ${company}`); say(`Data: ${dbs.join(" + ")}`); say('Ready. Keep this window open and tell Claude "started".');
  let last = null; try { last = JSON.parse(fs.readFileSync(f("recorder-out.json"), "utf8")).id; } catch {}
  let busy = false; const beat = () => put("recorder-status.json", { alive: new Date().toISOString(), company, dbs, open, picture: T.size, busy }); beat(); setInterval(() => { try { beat(); } catch {} }, 5000);
  for (;;) {
    let c = null; try { c = JSON.parse(fs.readFileSync(f("recorder-in.json"), "utf8").replace(/^\uFEFF/, "")); } catch {}
    if (c && c.id && c.id !== last) { last = c.id; busy = true; const t = Date.now(); try { const r = await run(c); put("recorder-out.json", { id: c.id, ok: true, seconds: (Date.now() - t) / 1000, ...r }); } catch (e) { say("Problem: " + e.message); put("recorder-out.json", { id: c.id, ok: false, error: e.message }); } busy = false; }
    await sleep(1000);
  }
})();
