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
        const c = C.current();
        return send(res, 200, { ok: true, version: C.VERSION, ready: C.ready(c), company: c.company || null, engine: c.engine || null, background: !!engine, status: C.getStatus(), ...(engine ? engine.status() : {}) });
      }
      if (url.pathname === "/api/log") return send(res, 200, { lines: C.tail(Number(url.searchParams.get("n")) || 40) });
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
        try { const r = await post({ key: cleanKey(b.key) }, "hello"); return send(res, 200, { ok: true, client: r.client }); }
        catch (e) { return send(res, 200, { ok: false, error: e.message }); }
      }
      if (url.pathname === "/api/companies") {
        try { return send(res, 200, { ok: true, companies: await listCompanies(b.engine, b.conn || {}) }); }
        catch (e) { return send(res, 200, { ok: false, error: friendly(e) }); }
      }
      if (url.pathname === "/api/save") {
        const key = cleanKey(b.key);
        try { await post({ key }, "hello"); } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
        const old = C.load();
        const cfg = { key, engine: b.engine, company: b.company, intervalMin: 15 };
        if (b.engine === "access") cfg.access = { folder: b.conn.folder, file: b.company.file };
        else {
          // keep the saved password when the box was left empty and the server/user didn't change
          const keepPwd = !b.conn.password && old.sql && old.sql.server === b.conn.server && old.sql.user === b.conn.user;
          cfg.sql = { server: b.conn.server, user: b.conn.user, password: keepPwd ? old.sql.password : C.protect(b.conn.password) };
        }
        C.save(cfg);
        C.log(`set up for ${b.company.name} (${b.company.fy}) on ${b.engine}`);
        try {
          const r = await doRun(C.current());
          if (!engine && C.IS_WIN) exec('schtasks /Run /TN "Busy Link"', () => {});   // make sure the background copy is running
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
