// Busy on SQL Server. Read-only: only SELECT is ever sent.
const sql = require("mssql");

function target(server) {
  // "PC\SQLEXPRESS", "localhost,1433", "192.168.1.5"
  let host = String(server || "localhost").trim(); let port; let instanceName;
  if (host.includes(",")) { const [h, p] = host.split(","); host = h.trim(); port = Number(p); }
  if (host.includes("\\")) { const [h, i] = host.split("\\"); host = h.trim(); instanceName = i.trim(); }
  if (host === "." || host.toLowerCase() === "(local)") host = "localhost";
  return { host, port, instanceName };
}

async function connect(cfg, database) {
  const t = target(cfg.server);
  const pool = new sql.ConnectionPool({
    server: t.host, port: t.port || (t.instanceName ? undefined : 1433), user: cfg.user, password: cfg.password, database,
    options: { encrypt: false, trustServerCertificate: true, instanceName: t.instanceName, readOnlyIntent: true },
    connectionTimeout: 20000, requestTimeout: 600000, pool: { max: 2, min: 0 },
  });
  await pool.connect();
  return pool;
}

// Busy keeps one database per company per year: BusyComp0001_db12026 = company 0001, FY 2026-27.
async function listCompanies(cfg) {
  const pool = await connect(cfg, "master");
  try {
    const r = await pool.request().query(`SELECT name FROM sys.databases WHERE name LIKE 'BusyComp%[_]db1%' AND state = 0`);
    const byCode = {};
    for (const { name } of r.recordset) {
      const m = /^BusyComp(\d+)_db1(\d{4})$/i.exec(name); if (!m) continue;
      const code = m[1]; const year = Number(m[2]);
      if (!byCode[code] || byCode[code].year < year) byCode[code] = { code, year, fy_database: name };
    }
    const out = [];
    for (const c of Object.values(byCode)) {
      let name = `Company ${c.code}`; let busy_version = null;
      try {
        const q = await pool.request().query(`SELECT TOP 1 Name, Major, Minor FROM [BusyComp${c.code}_db].dbo.Company`);
        if (q.recordset[0]) { name = String(q.recordset[0].Name || name).trim(); busy_version = `${q.recordset[0].Major}.${q.recordset[0].Minor}`; }
      } catch { /* older layouts keep it elsewhere; the code is enough */ }
      out.push({ code: c.code, name, fy: fyLabel(c.year), fy_database: c.fy_database, busy_version });
    }
    return out.sort((a, b) => a.code.localeCompare(b.code));
  } finally { await pool.close(); }
}
const fyLabel = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;

async function open(cfg, company) {
  const pool = await connect(cfg, company.fy_database);
  const colCache = {};
  async function columns(table) {
    if (!colCache[table]) {
      const r = await pool.request().input("t", sql.NVarChar, table).query(`SELECT COLUMN_NAME c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = @t`);
      colCache[table] = new Set(r.recordset.map((x) => x.c));
    }
    return colCache[table];
  }
  // where: { Col: [values] } (IN list) — values are numbers only, so nothing can be injected
  async function rows(table, cols, where = {}) {
    const have = await columns(table);
    const use = cols.filter((c) => have.has(c));
    const conds = Object.entries(where).filter(([c]) => have.has(c)).map(([c, v]) => {
      const nums = v.map(Number).filter(Number.isFinite);
      return nums.length ? `[${c}] IN (${nums.join(",")})` : "1=0";
    });
    const q = `SELECT ${use.map((c) => `[${c}]`).join(", ")} FROM [${table}]${conds.length ? " WHERE " + conds.join(" AND ") : ""}`;
    const r = await pool.request().query(q);
    return r.recordset;
  }
  // latest stock row per item and godown, done in SQL so DailySum is not pulled whole
  async function latestStock() {
    const r = await pool.request().query(`
      SELECT MasterCode1, MasterCode2, D1 FROM (
        SELECT MasterCode1, MasterCode2, D1, ROW_NUMBER() OVER (PARTITION BY MasterCode1, MasterCode2 ORDER BY [Date] DESC) rn
          FROM DailySum WHERE MasterType = 6) x WHERE rn = 1`);
    return r.recordset;
  }
  return { engine: "sqlserver", rows, latestStock, close: () => pool.close() };
}

module.exports = { listCompanies, open, fyLabel };
