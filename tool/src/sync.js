// One sync: read Busy, send only what changed since the last run, remember what was sent.
const fs = require("fs");
const os = require("os");
const C = require("./config");
const busy = require("./busy");

async function post(cfg, action, body = {}) {
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(cfg.server || C.SERVER, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, key: cfg.key, pc: os.hostname(), version: C.VERSION, ...body }), signal: AbortSignal.timeout(120000) });
      const j = await res.json().catch(() => ({ ok: false, why: `http_${res.status}` }));
      if (j.ok) return j;
      if (res.status < 500) { const e = new Error(WHY[j.why] || j.detail || j.why); e.final = true; throw e; }
      last = new Error(j.detail || j.why);
    } catch (e) { if (e.final) throw e; last = e; }
    await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
  }
  throw last;
}
const WHY = { unknown_key: "This connection key is not known. Make a new one in the control panel.", key_cancelled: "This connection key was cancelled. Ask for a new one.",
  shop_paused: "This shop is paused in the Busy client app.", company_not_yours: "This company belongs to another key." };

function reader(cfg) { return require(cfg.engine === "access" ? "./readers/access" : "./readers/sqlserver"); }

function loadState(code) { try { const s = JSON.parse(fs.readFileSync(C.STATE, "utf8")); return s[code] || {}; } catch { return {}; } }
function saveState(code, st) { let all = {}; try { all = JSON.parse(fs.readFileSync(C.STATE, "utf8")); } catch { /* new */ } all[code] = st; fs.writeFileSync(C.STATE, JSON.stringify(all)); }

async function run(cfg, { full = false } = {}) {
  const t0 = Date.now(); const R = reader(cfg); const co = cfg.company;
  const engineCfg = cfg.engine === "access" ? cfg.access : cfg.sql;
  await post(cfg, "hello");
  const { company_id } = await post(cfg, "company", { engine: cfg.engine, code: co.code, name: co.name, fy: co.fy, fy_database: co.fy_database, busy_version: co.busy_version });
  const { run_id } = await post(cfg, "start", { company_id });
  let st = full ? {} : loadState(co.code);
  if (st.fy !== co.fy || st.company_id !== company_id) st = { fy: co.fy, company_id, masters: {}, vouchers: {} };
  const counts = {}; let sent = 0;
  const db = await R.open(engineCfg, co);
  try {
    C.log(`reading ${co.name} (${co.fy}) from ${cfg.engine === "access" ? "MS Access" : "SQL Server"}`);
    C.setProgress({ stage: "reading", label: "Reading Busy" });
    const m = await busy.readMasters(db, co.fy);
    const pc = await busy.readPieces(db);
    m.groups.push(...pc.params); m.pieces = pc.pieces;
    // masters: send rows whose hash changed, and the keys that vanished
    for (const [table, rows, key] of [["groups", m.groups, (x) => `${x.kind}|${x.code}`], ["accounts", m.accounts, (x) => x.code], ["items", m.items, (x) => x.code],
                                       ["stock", m.stock, (x) => `${x.item_code}|${x.godown_code}`], ["openings", m.openings, (x) => `${x.fy}|${x.account_code}`], ["pieces", m.pieces, (x) => x.bcn]]) {
      const before = st.masters[table] || {}; const now = {}; const changed = [];
      for (const r of rows) { const k = String(key(r)); const h = busy.hash(r); now[k] = h; if (before[k] !== h) changed.push(r); }
      const gone = Object.keys(before).filter((k) => !(k in now)).map((k) => {
        const p = k.split("|");
        return table === "groups" ? { kind: p[0], code: Number(p[1]) } : table === "stock" ? { item_code: Number(p[0]), godown_code: Number(p[1]) } : table === "openings" ? { fy: p[0], account_code: Number(p[1]) } : table === "pieces" ? { bcn: k } : { code: Number(p[0]) };
      });
      for (let i = 0; i < changed.length; i += 1000) {
        C.setProgress({ stage: table, label: table[0].toUpperCase() + table.slice(1), done: i, total: changed.length, of: rows.length });
        await post(cfg, "masters", { company_id, table, rows: changed.slice(i, i + 1000) });
      }
      for (let i = 0; i < gone.length; i += 500) await post(cfg, "masters", { company_id, table, rows: [], gone: gone.slice(i, i + 500) });
      st.masters[table] = now; saveState(co.code, st);
      counts[table] = changed.length; sent += changed.length;
    }
    // vouchers: by header hash
    const heads = await busy.readHeads(db);
    const seen = new Set(); const todo = [];
    for (const h of heads) { const k = String(h.x.VchCode); seen.add(k); if (st.vouchers[k] !== h.h) todo.push(h); }
    const gone = Object.keys(st.vouchers).filter((k) => !seen.has(k)).map(Number);
    C.log(`${heads.length} vouchers in Busy: ${todo.length} new or changed, ${gone.length} deleted`);
    const ctx = { series: m.series, units: m.units, debtors: new Set(m.debtors), drSign: st.drSign ?? null };
    for (let i = 0; i < todo.length; i += 400) {
      const part = todo.slice(i, i + 400);
      C.setProgress({ stage: "vouchers", label: "Vouchers", done: i, total: todo.length, of: heads.length });
      const vs = await busy.readVouchers(db, part, ctx);
      await post(cfg, "vouchers", { company_id, fy: co.fy, vouchers: vs, gone: i === 0 ? gone : [] });
      for (const h of part) st.vouchers[String(h.x.VchCode)] = h.h;
      if (i === 0) for (const g of gone) delete st.vouchers[String(g)];
      st.drSign = ctx.drSign; saveState(co.code, st);
      if (todo.length > 400) C.log(`  vouchers sent: ${Math.min(i + 400, todo.length)} of ${todo.length}`);
    }
    if (!todo.length && gone.length) { await post(cfg, "vouchers", { company_id, fy: co.fy, vouchers: [], gone }); for (const g of gone) delete st.vouchers[String(g)]; saveState(co.code, st); }
    counts.vouchers = todo.length; counts.deleted = gone.length; sent += todo.length + gone.length;
    const secs = Math.round((Date.now() - t0) / 1000);
    await post(cfg, "end", { company_id, run_id, ok: true, rows_in: sent, details: { ...counts, seconds: secs, accounts: m.accounts.length, items: m.items.length, vouchers_total: heads.length } });
    C.log(`done in ${secs}s — sent ${sent} changes (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")})`);
    C.setStatus({ ok: true, sent, counts, seconds: secs, company: co.name, totals: { accounts: m.accounts.length, items: m.items.length, vouchers: heads.length } });
    C.addHistory({ ok: true, sent, seconds: secs });
    return { ok: true, sent, counts, seconds: secs };
  } catch (e) {
    C.log(`FAILED: ${e.message}`);
    C.setStatus({ ok: false, error: e.message, company: co.name });
    C.addHistory({ ok: false, error: e.message });
    await post(cfg, "end", { company_id, run_id, ok: false, error: e.message }).catch(() => {});
    throw e;
  } finally { C.setProgress(null); await db.close().catch(() => {}); }
}

module.exports = { run, post, reader };
