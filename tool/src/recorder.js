// Voucher recorder (MS Access Busy only).
// Start: copies Busy's company files (db.bds and the year file) aside as they are now.
// The person then saves ONE voucher in Busy and presses Stop.
// Stop: reads every table of the copies and of the files now, and lists every row that was added or removed.
// A changed row shows as one removed (old) + one added (new). The result is kept on this PC and sent to the server,
// so the exact rows Busy writes for a sale or a purchase can be studied before anything is ever written into Busy.
// Busy Link still never writes into Busy: the recorder only reads.
const fs = require("fs");
const os = require("os");
const path = require("path");
const MDBReaderMod = require("mdb-reader");
const MDBReader = MDBReaderMod.default || MDBReaderMod;
const C = require("./config");
const { post } = require("./sync");

const REC = path.join(C.DIR, "recordings");
const ACTIVE = path.join(REC, "active.json");
const MAX_ROWS = 3000;          // per table and side; more than this means the table was rebuilt, not changed

function filesOf(cfg) {
  const year = cfg.company && cfg.company.file || (cfg.access && cfg.access.file);
  if (!year) throw new Error("Busy Link is not connected to a Busy company yet.");
  const dir = path.dirname(year);
  return [year, path.join(dir, "db.bds")].filter((f) => fs.existsSync(f));
}

function active() { try { return JSON.parse(fs.readFileSync(ACTIVE, "utf8")); } catch { return null; } }

function start(cfg, label) {
  if (cfg.engine !== "access") throw new Error("The recorder works with MS Access Busy for now.");
  if (active()) throw new Error("A recording is already running. Stop it first.");
  const name = String(label || "").trim().slice(0, 60);
  if (!name) throw new Error("Give the recording a name first, for example Sale 1.");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(REC, stamp);
  fs.mkdirSync(dir, { recursive: true });
  const files = filesOf(cfg).map((f) => {
    const copy = path.join(dir, "before-" + path.basename(f));
    fs.copyFileSync(f, copy);           // Busy may have it open; a plain copy reads it shared
    return { file: f, copy };
  });
  const a = { label: name, dir, files, startedAt: new Date().toISOString() };
  fs.writeFileSync(ACTIVE, JSON.stringify(a));
  C.log(`recorder: started "${name}" (${files.map((x) => path.basename(x.file)).join(", ")})`);
  return a;
}

function cancel() {
  const a = active(); if (!a) return { ok: true };
  try { fs.rmSync(a.dir, { recursive: true, force: true }); } catch { /* leave it */ }
  try { fs.rmSync(ACTIVE, { force: true }); } catch { /* ignore */ }
  C.log(`recorder: cancelled "${a.label}"`);
  return { ok: true };
}

// One row as stable text: columns in table order, dates as ISO, binary as hex.
function cell(v) {
  if (v == null) return null;
  if (v instanceof Date) return isNaN(v) ? null : v.toISOString();
  if (Buffer.isBuffer(v)) return "0x" + v.toString("hex").slice(0, 2000);
  if (typeof v === "bigint") return v.toString();
  return v;
}
function tableRows(db, name) {
  const t = db.getTable(name); const cols = t.getColumnNames();
  const rows = t.getData().map((r) => { const o = {}; for (const c of cols) o[c] = cell(r[c]); return o; });
  return { cols, rows };
}

function diffTable(before, after) {
  const count = new Map();
  for (const r of before.rows) { const k = JSON.stringify(r); count.set(k, (count.get(k) || 0) + 1); }
  const added = [];
  for (const r of after.rows) {
    const k = JSON.stringify(r); const n = count.get(k) || 0;
    if (n > 0) count.set(k, n - 1); else added.push(r);
  }
  const removed = [];
  for (const r of before.rows) { const k = JSON.stringify(r); const n = count.get(k) || 0; if (n > 0) { removed.push(r); count.set(k, n - 1); } }
  return { added, removed };
}

async function stop(cfg, companyId) {
  const a = active(); if (!a) throw new Error("No recording is running.");
  const tables = []; const summary = [];
  for (const f of a.files) {
    const before = new MDBReader(fs.readFileSync(f.copy));
    const after = new MDBReader(fs.readFileSync(f.file));
    const names = new Set([...before.getTableNames(), ...after.getTableNames()]);
    for (const name of [...names].sort()) {
      const b = before.getTableNames().includes(name) ? tableRows(before, name) : { cols: [], rows: [] };
      const n = after.getTableNames().includes(name) ? tableRows(after, name) : { cols: [], rows: [] };
      const d = diffTable(b, n);
      if (!d.added.length && !d.removed.length) continue;
      const big = d.added.length > MAX_ROWS || d.removed.length > MAX_ROWS;
      const entry = { file: path.basename(f.file), table: name, columns: n.cols.length ? n.cols : b.cols,
        rows_before: b.rows.length, rows_after: n.rows.length, added: d.added.length, removed: d.removed.length, cut: big || undefined };
      summary.push(entry);
      tables.push({ ...entry, added_rows: d.added.slice(0, MAX_ROWS), removed_rows: d.removed.slice(0, MAX_ROWS) });
    }
  }
  const rec = { label: a.label, pc: os.hostname(), started_at: a.startedAt, stopped_at: new Date().toISOString(),
    company: cfg.company ? { code: cfg.company.code, name: cfg.company.name, fy: cfg.company.fy, busy_version: cfg.company.busy_version } : null,
    summary, tables };
  const out = path.join(REC, `${a.startedAt.slice(0, 19).replace(/[:T]/g, "-")} ${a.label.replace(/[^\w -]/g, "")}.json`);
  fs.writeFileSync(out, JSON.stringify(rec));
  try { fs.rmSync(a.dir, { recursive: true, force: true }); } catch { /* the copies can stay */ }
  try { fs.rmSync(ACTIVE, { force: true }); } catch { /* ignore */ }
  let sent = null;
  try { sent = await post(cfg, "recording", { company_id: companyId || undefined, label: rec.label, started_at: rec.started_at, stopped_at: rec.stopped_at,
    summary: { company: rec.company, tables: summary }, tables }); }
  catch (e) { C.log(`recorder: saved on this PC, could not send: ${e.message}`); }
  C.log(`recorder: stopped "${a.label}" — ${summary.length} tables changed${sent ? ", sent" : ""}`);
  return { ok: true, label: a.label, summary, file: out, sent: !!sent };
}

function list() {
  try {
    return fs.readdirSync(REC).filter((f) => f.endsWith(".json") && f !== "active.json").sort().reverse().slice(0, 30)
      .map((f) => { try { const r = JSON.parse(fs.readFileSync(path.join(REC, f), "utf8")); return { file: f, label: r.label, at: r.stopped_at, tables: r.summary.length,
        rows: r.summary.reduce((x, t) => x + t.added + t.removed, 0) }; } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}

// send again any recording that failed to go (no internet at the time)
async function resend(cfg, file, companyId) {
  const r = JSON.parse(fs.readFileSync(path.join(REC, path.basename(file)), "utf8"));
  return post(cfg, "recording", { company_id: companyId || undefined, label: r.label, started_at: r.started_at, stopped_at: r.stopped_at,
    summary: { company: r.company, tables: r.summary }, tables: r.tables });
}

module.exports = { start, stop, cancel, active, list, resend, diffTable };
