// The setup page: a small web page on this PC only (127.0.0.1), opened in the browser by the installer.
const http = require("http");
const { exec } = require("child_process");
const C = require("./config");
const { run, post } = require("./sync");
let PAGE; try { PAGE = require("./setup.html"); } catch { PAGE = require("fs").readFileSync(require("path").join(__dirname, "setup.html"), "utf8"); }
const PORT = 47821;

function body(req) { return new Promise((ok) => { let s = ""; req.on("data", (d) => { s += d; if (s.length > 1e5) req.destroy(); }); req.on("end", () => { try { ok(JSON.parse(s || "{}")); } catch { ok({}); } }); }); }
const send = (res, code, obj, type = "application/json") => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(type === "application/json" ? JSON.stringify(obj) : obj); };
const cleanKey = (k) => String(k || "").trim().toUpperCase();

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

function start() {
  let idle;
  const touch = () => { clearTimeout(idle); idle = setTimeout(() => process.exit(0), 30 * 60000); };
  const srv = http.createServer(async (req, res) => {
    touch();
    try {
      if (req.method === "GET" && (req.url === "/" || req.url.startsWith("/?"))) return send(res, 200, PAGE, "text/html; charset=utf-8");
      if (req.url === "/api/state") {
        const c = C.load();
        return send(res, 200, { key: c.key, engine: c.engine, sql: c.sql ? { server: c.sql.server, user: c.sql.user } : null, access: c.access, company: c.company, status: C.getStatus() });
      }
      if (req.url === "/api/log") return send(res, 200, { lines: C.tail(40) });
      const b = await body(req);
      if (req.url === "/api/key") {
        try { const r = await post({ key: cleanKey(b.key) }, "hello"); return send(res, 200, { ok: true, client: r.client }); }
        catch (e) { return send(res, 200, { ok: false, error: e.message }); }
      }
      if (req.url === "/api/companies") {
        try { return send(res, 200, { ok: true, companies: await listCompanies(b.engine, b.conn || {}) }); }
        catch (e) { return send(res, 200, { ok: false, error: friendly(e) }); }
      }
      if (req.url === "/api/save") {
        const key = cleanKey(b.key);
        try { await post({ key }, "hello"); } catch (e) { return send(res, 200, { ok: false, error: e.message }); }
        const cfg = { key, engine: b.engine, company: b.company, intervalMin: 15 };
        if (b.engine === "access") cfg.access = { folder: b.conn.folder, file: b.company.file };
        else cfg.sql = { server: b.conn.server, user: b.conn.user, password: C.protect(b.conn.password) };
        C.save(cfg);
        C.log(`set up for ${b.company.name} (${b.company.fy}) on ${b.engine}`);
        try {
          const r = await run(C.current());
          if (C.IS_WIN) exec('schtasks /Run /TN "Busy Link"', () => {});   // make sure the background copy is running
          return send(res, 200, { ok: true, summary: `First copy sent: ${r.sent} records in ${r.seconds} seconds.` });
        } catch (e) { return send(res, 200, { ok: false, error: friendly(e) }); }
      }
      send(res, 404, { ok: false });
    } catch (e) { send(res, 500, { ok: false, error: String(e.message || e) }); }
  });
  srv.listen(PORT, "127.0.0.1", () => {
    const url = `http://127.0.0.1:${PORT}/`;
    C.log(`setup page open at ${url}`);
    console.log(`Busy Link setup is open in your browser: ${url}`);
    if (C.IS_WIN) exec(`start "" "${url}"`); else if (!process.env.NO_OPEN) exec(`xdg-open ${url}`, () => {});
    touch();
  });
  srv.on("error", (e) => {
    if (e.code === "EADDRINUSE") { const url = `http://127.0.0.1:${PORT}/`; if (C.IS_WIN) exec(`start "" "${url}"`); console.log(`Setup already open: ${url}`); }
    else console.error(e.message);
  });
}

module.exports = { start };
