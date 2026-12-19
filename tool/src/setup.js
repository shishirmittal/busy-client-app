// The Busy Link screen: a small local web server on this PC only (127.0.0.1:47821).
// The background copy (--run) keeps it running all the time; the Busy Link window (tray app) shows it.
// Every /api call must carry this PC's secret code (ui.token in C:\ProgramData\BusyLink), so a website
// open in a browser on this PC cannot read the settings or swap the connection key.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { exec } = require("child_process");
const C = require("./config");
const { run, post } = require("./sync");
const printer = require("./printer");
const recorder = require("./recorder");
let PAGE; try { PAGE = require("./setup.html"); } catch { PAGE = fs.readFileSync(path.join(__dirname, "setup.html"), "utf8"); }
const PORT = 47821;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const TOKEN_FILE = path.join(C.DIR, "ui.token");

function token() {
  try { const t = fs.readFileSync(TOKEN_FILE, "utf8").trim(); if (/^[a-f0-9]{40,}$/.test(t)) return t; } catch { /* make one */ }
  const t = crypto.randomBytes(24).toString("hex");
  fs.writeFileSync(TOKEN_FILE, t);
  return t;
}

function body(req) { return new Promise((ok) => { let s = ""; req.on("data", (d) => { s += d; if (s.length > 1e5) req.destroy(); }); req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch { ok({}); } }); }); }
const send = (res, code, obj, type = "application/json") => {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" });
  res.end(type === "application/json" ? JSON.stringify(obj) : obj);
};
const os = require("os");
const SIGNIN_WHY = { wrong_pin: "Wrong PIN. Try again.", locked: "Too many wrong PINs. Wait 15 minutes and try again.",
  unknown: "This mobile number isn't registered with the Busy client app.", no_own_pin: "Set your own PIN in the phone app first, then sign in here.",
  no_starting_pin: "Set your own PIN in the phone app first, then sign in here.", start_again: "Set your own PIN in the phone app first, then sign in here.",
  shop_paused: "Your shop's plan is paused. Call your Busy client app contact.", owner_only: "Only the shop owner can link this computer." };
const cleanKey = (k) => String(k || "").trim().toUpperCase();
const same = (a, b) => { const x = Buffer.from(String(a || "")); const y = Buffer.from(String(b || "")); return x.length === y.length && crypto.timingSafeEqual(x, y); };

async function listCompanies(engine, conn) {
  if (engine === "access") return require("./readers/access").listCompanies({ folder: conn.folder });
  return require("./readers/sqlserver").listCompanies(conn);
}
function friendly(e) {
  const m = String(e && e.message || e);
  if (/Login failed/i.test(m)) return "SQL Server refused the user or password.";
  if (/ECONNREFUSED|ETIMEOUT|getaddrinfo|Failed to connect|ESOCKET/i.test(m)) return "Couldn't reach SQL Server. Check the server name (for example localhost\\SQLEXPRESS) and that SQL Server is running.";
  return m;
}

// engine: { status(), syncNow(), pause(minutes), runGuarded(cfg) } when started by the background copy; null for --setup alone.
function start({ engine = null, openBrowser = false, idleExit = false } = {}) {
  const tok = token();
  let idle;
  const touch = () => { if (!idleExit) return; clearTimeout(idle); idle = setTimeout(() => process.exit(0), 30 * 60000); };
  const doRun = (cfg) => (engine ? engine.runGuarded(cfg) : run(cfg));
  const srv = http.createServer(async (req, res) => {
    touch();
    try {
      // only this PC, only our own page (blocks other websites and DNS tricks)
      if (req.headers.host !== `127.0.0.1:${PORT}` && req.headers.host !== `localhost:${PORT}`) return send(res, 403, { ok: false });
      if (req.headers.origin && req.headers.origin !== ORIGIN && req.headers.origin !== `http://localhost:${PORT}`) return send(res, 403, { ok: false });
      const url = new URL(req.url, ORIGIN);
      if (req.method === "GET" && url.pathname === "/") return send(res, 200, PAGE, "text/html; charset=utf-8");
      if (!url.pathname.startsWith("/api/")) return send(res, 404, { ok: false });
      if (!same(req.headers["x-bl-token"], tok)) return send(res, 401, { ok: false, error: "locked" });

      if (url.pathname === "/api/state") {
        const c = C.load();
        return send(res, 200, { key: c.key, engine: c.engine, sql: c.sql ? { server: c.sql.server, user: c.sql.user } : null, access: c.access, company: c.company, status: C.getStatus() });
      }
      if (url.pathname === "/api/status") {
        const c = C.load();
        return send(res, 200, { ok: true, version: C.VERSION, ready: C.ready(c), linked: !!c.key, introSeen: !!c.introSeen, planSeen: !!c.planSeen,
          owner: c.owner || null, shop: c.shop || null, company: c.company || null, engine: c.engine || null, pc: os.hostname(),
          background: !!engine, status: C.getStatus(), progress: C.getProgress(), ...(engine ? engine.status() : {}) });
      }
      if (url.pathname === "/api/history") return send(res, 200, { ok: true, runs: C.history().slice(-200) });
      if (url.pathname === "/api/plan") {
        const c = C.load(); if (!c.key) return send(res, 200, { ok: false, error: "Not linked yet." });
        try { return send(res, 200, await post({ key: c.key }, "plan")); } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
      }
      if (url.pathname === "/api/log") return send(res, 200, { lines: C.tail(Number(url.searchParams.get("n")) || 40) });
      // printing: the tray asks every few seconds what to print next (a test print first, then the phone's jobs)
      if (url.pathname === "/api/print/next") {
        const t = printer.takeTest(); if (t) return send(res, 200, { ok: true, job: t });
        return send(res, 200, { ok: true, job: await printer.next() });
      }
      if (url.pathname === "/api/printers") return send(res, 200, { ok: true, chosen: printer.printers(), windows: await printer.listWindowsPrinters() });
      if (url.pathname === "/api/rec") return send(res, 200, { ok: true, engine: C.load().engine || null, active: recorder.active(), list: recorder.list() });
      if (req.method !== "POST") return send(res, 405, { ok: false });
      const b = await body(req);
      if (url.pathname === "/api/sync-now") {
        if (engine) engine.syncNow(); else fs.writeFileSync(C.SYNC_NOW, "1");
        return send(res, 200, { ok: true });
      }
      if (url.pathname === "/api/pause") {
        if (!engine) return send(res, 200, { ok: false, error: "Busy Link is not running in the background." });
        engine.pause(Math.max(0, Math.min(24 * 60, Number(b.minutes) || 0)));
        return send(res, 200, { ok: true });
      }
      if (url.pathname === "/api/key") {
        try {
          const key = cleanKey(b.key); const r = await post({ key }, "hello");
          if (b.save) { C.update({ key, shop: r.client, owner: null }); C.log(`linked to ${r.client} with a connection key`); }
          return send(res, 200, { ok: true, client: r.client });
        } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
      }
      if (url.pathname === "/api/print/done") { if (Number(b.id) > 0) await printer.done(Number(b.id), !!b.ok, b.error); else if (!b.ok) C.log(`test print failed: ${b.error}`); return send(res, 200, { ok: true }); }
      if (url.pathname === "/api/printers/save") {
        const pr = { receipt: b.receipt ? String(b.receipt).slice(0, 200) : null, label: b.label ? String(b.label).trim().slice(0, 200) : null,
          labelW: Number(b.labelW) || 50, labelH: Number(b.labelH) || 25, labelGap: b.labelGap != null && b.labelGap !== "" ? Number(b.labelGap) : 2 };
        C.update({ printers: pr }); C.log(`printing: invoices → ${pr.receipt || "none"}, tags → ${pr.label || "none"}`);
        return send(res, 200, { ok: true });
      }
      if (url.pathname === "/api/print/test") {
        try { const j = await printer.test(b.kind === "labels" ? "labels" : "receipt"); if (j) printer.queueTest(j); return send(res, 200, { ok: true, direct: !j }); }
        catch (e) { return send(res, 200, { ok: false, error: e.message }); }
      }
      if (url.pathname.startsWith("/api/rec/")) {
        const cfg = C.current();
        try {
          if (url.pathname === "/api/rec/start") return send(res, 200, { ok: true, active: recorder.start(cfg, b.label) });
          if (url.pathname === "/api/rec/cancel") return send(res, 200, recorder.cancel());
          const co = cfg.company || {};
          const companyId = await post(cfg, "company", { engine: cfg.engine, code: co.code, name: co.name, fy: co.fy, fy_database: co.fy_database, busy_version: co.busy_version })
            .then((r) => r.company_id).catch(() => null);
          if (url.pathname === "/api/rec/stop") return send(res, 200, await recorder.stop(cfg, companyId));
          if (url.pathname === "/api/rec/resend") { await recorder.resend(cfg, String(b.file || ""), companyId); return send(res, 200, { ok: true }); }
        } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
        return send(res, 404, { ok: false });
      }
      if (url.pathname === "/api/intro-seen") { C.update({ introSeen: true }); return send(res, 200, { ok: true }); }
      if (url.pathname === "/api/plan-seen") { C.update({ planSeen: true }); return send(res, 200, { ok: true }); }
      if (url.pathname === "/api/signin") {
        // owner signs in with the phone app's mobile + PIN; the server makes this PC's key (never shown)
        const mobile = String(b.mobile || "").replace(/\D/g, "").slice(-10); const pin = String(b.pin || "");
        if (!/^[6-9]\d{9}$/.test(mobile) || !/^\d{4}$/.test(pin)) return send(res, 200, { ok: false, error: "Enter your 10-digit mobile number and 4-digit PIN." });
        try {
          const r = await fetch(`${C.BASE}/functions/v1/pin-auth`, { method: "POST", headers: { "Content-Type": "application/json", apikey: C.PUBLIC_KEY },
            body: JSON.stringify({ action: "signin", mobile, pin }), signal: AbortSignal.timeout(30000) }).then((x) => x.json());
          if (!r.ok) return send(res, 200, { ok: false, error: SIGNIN_WHY[r.why] || "Couldn't sign in. Try again." });
          if (r.role !== "owner") return send(res, 200, { ok: false, error: "Only the shop owner can link this computer. Ask the owner to sign in here." });
          const l = await fetch(`${C.BASE}/rest/v1/rpc/link_pc`, { method: "POST", signal: AbortSignal.timeout(30000),
            headers: { "Content-Type": "application/json", apikey: C.PUBLIC_KEY, Authorization: `Bearer ${r.session.access_token}` },
            body: JSON.stringify({ p_pc: os.hostname() }) }).then((x) => x.json());
          if (!l || !l.ok) return send(res, 200, { ok: false, error: SIGNIN_WHY[l && l.why] || "Couldn't link this computer. Try again." });
          const h = await post({ key: l.key }, "hello");
          C.update({ key: l.key, owner: r.name, shop: h.client, linkedAt: new Date().toISOString() });
          C.log(`linked to ${h.client} by ${r.name}`);
          return send(res, 200, { ok: true, owner: r.name, shop: h.client });
        } catch (e) { return send(res, 200, { ok: false, error: "No internet, or the server didn't answer. Try again." }); }
      }
      if (url.pathname === "/api/request-pack") {
        const c = C.load(); if (!c.key) return send(res, 200, { ok: false, error: "Not linked yet." });
        try { return send(res, 200, await post({ key: c.key }, "request_pack", { pack: String(b.pack || ""), by: c.owner || "Busy Link" })); }
        catch (e) { return send(res, 200, { ok: false, error: e.message }); }
      }
      if (url.pathname === "/api/unlink") {
        if (engine) engine.pause(0);
        const keep = C.load(); C.save({ introSeen: keep.introSeen }); C.log("this computer was unlinked");
        return send(res, 200, { ok: true });
      }
      if (url.pathname === "/api/companies") {
        try { return send(res, 200, { ok: true, companies: await listCompanies(b.engine, b.conn || {}) }); }
        catch (e) { return send(res, 200, { ok: false, error: friendly(e) }); }
      }
      if (url.pathname === "/api/save") {
        const key = cleanKey(b.key || C.load().key);
        try { await post({ key }, "hello"); } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
        const old = C.load();
        const cfg = { ...old, key, engine: b.engine, company: b.company, intervalMin: 15, sql: undefined, access: undefined };
        if (b.engine === "access") cfg.access = { folder: b.conn.folder, file: b.company.file };
        else {
          // keep the saved password when the box was left empty and the server/user didn't change
          const keepPwd = !b.conn.password && old.sql && old.sql.server === b.conn.server && old.sql.user === b.conn.user;
          cfg.sql = { server: b.conn.server, user: b.conn.user, password: keepPwd ? old.sql.password : C.protect(b.conn.password) };
        }
        C.save(JSON.parse(JSON.stringify(cfg)));
        C.log(`set up for ${b.company.name} (${b.company.fy}) on ${b.engine}`);
        try {
          const r = await doRun(C.current());
          if (!engine && C.IS_WIN) exec('schtasks /Run /TN "Busy Link"', () => {});   // make sure the background copy is running
          C.update({ planSeen: true });
          return send(res, 200, { ok: true, summary: r && r.busy ? "A copy is already running; yours follows next." : `First copy sent: ${r.sent} records in ${r.seconds} seconds.` });
        } catch (e) { return send(res, 200, { ok: false, error: friendly(e) }); }
      }
      send(res, 404, { ok: false });
    } catch (e) { send(res, 500, { ok: false, error: String(e.message || e) }); }
  });
  srv.listen(PORT, "127.0.0.1", () => {
    C.log(`Busy Link screen ready at ${ORIGIN}/`);
    if (openBrowser) openPage(tok);
    touch();
  });
  srv.on("error", (e) => {
    if (e.code === "EADDRINUSE") { if (openBrowser) openPage(tok); else C.log("screen port already in use (another Busy Link is running)"); }
    else C.log(`screen stopped: ${e.message}`);
  });
  return srv;
}

// Old way (no window installed): open the page in the browser with the code in the address.
function openPage(tok) {
  const url = `${ORIGIN}/#t=${tok}`;
  console.log(`Busy Link: ${ORIGIN}/`);
  if (C.IS_WIN) exec(`start "" "${url}"`); else if (!process.env.NO_OPEN) exec(`xdg-open "${url}"`, () => {});
}

module.exports = { start, PORT, TOKEN_FILE };
