// Busy on MS Access. The .bds files are plain Access (Jet) databases; we read the file directly, never write it.
// Busy keeps: <Data folder>\COMP0004\db.bds (company) and db12026.bds (FY 2026-27).
const fs = require("fs");
const path = require("path");
const MDBReaderMod = require("mdb-reader");
const MDBReader = MDBReaderMod.default || MDBReaderMod;

const fyLabel = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;

function readFile(file) {
  // shared read: Busy can keep the file open while we copy it into memory
  return new MDBReader(fs.readFileSync(file));
}

function companyInfo(dir, code) {
  let name = `Company ${code}`; let busy_version = null;
  try {
    const t = readFile(path.join(dir, "db.bds")).getTable("Company").getData({ columns: ["Name", "Major", "Minor"] })[0];
    if (t) { name = String(t.Name || name).trim(); busy_version = `${t.Major}.${t.Minor}`; }
  } catch { /* fine */ }
  return { name, busy_version };
}

// path = Busy's data folder (holds COMP0001, COMP0004 …), one COMPxxxx folder, or one db1YYYY.bds file
function listCompanies(cfg) {
  const p = String(cfg.file || cfg.folder || "").trim().replace(/^"|"$/g, "");
  if (!p || !fs.existsSync(p)) throw new Error("That folder or file was not found on this PC.");
  const out = [];
  const one = (dir) => {
    const years = fs.readdirSync(dir).map((f) => /^db1(\d{4})\.bds$/i.exec(f)).filter(Boolean).map((m) => Number(m[1]));
    if (!years.length) return;
    const y = Math.max(...years); const code = (/COMP(\d+)/i.exec(path.basename(dir)) || [null, "0001"])[1];
    out.push({ code, ...companyInfo(dir, code), fy: fyLabel(y), fy_database: `db1${y}.bds`, file: path.join(dir, `db1${y}.bds`) });
  };
  if (fs.statSync(p).isFile()) {
    const dir = path.dirname(p); const m = /^db1(\d{4})\.bds$/i.exec(path.basename(p));
    if (!m) throw new Error("Pick a Busy year file like db12026.bds.");
    const code = (/COMP(\d+)/i.exec(path.basename(dir)) || [null, "0001"])[1];
    out.push({ code, ...companyInfo(dir, code), fy: fyLabel(Number(m[1])), fy_database: path.basename(p), file: p });
  } else if (/COMP\d+/i.test(path.basename(p))) one(p);
  else for (const d of fs.readdirSync(p)) if (/^COMP\d+$/i.test(d) && fs.statSync(path.join(p, d)).isDirectory()) one(path.join(p, d));
  // a copied company folder under any name (db.bds + db1YYYY.bds sitting right in it)
  if (!out.length && fs.existsSync(path.join(p, "db.bds"))) one(p);
  if (!out.length) throw new Error("No Busy company found there. Pick Busy's DATA folder (it holds COMP0001 …).");
  return out.sort((a, b) => a.code.localeCompare(b.code));
}

async function open(cfg, company) {
  const file = company.file || cfg.file;
  const db = readFile(file);
  const names = new Set(db.getTableNames());
  async function rows(table, cols, where = {}) {
    if (!names.has(table)) return [];
    const t = db.getTable(table); const have = new Set(t.getColumnNames());
    const use = cols.filter((c) => have.has(c));
    let data = t.getData({ columns: use });
    for (const [c, v] of Object.entries(where)) {
      if (!have.has(c)) continue;
      const set = new Set(v.map(Number)); data = data.filter((r) => set.has(Number(r[c])));
    }
    return data;
  }
  async function latestStock() {
    const all = await rows("DailySum", ["MasterCode1", "MasterCode2", "MasterType", "Date", "D1"], { MasterType: [6] });
    const best = new Map();
    for (const r of all) {
      const k = `${r.MasterCode1}|${r.MasterCode2}`; const b = best.get(k);
      if (!b || new Date(r.Date) > new Date(b.Date)) best.set(k, r);
    }
    return [...best.values()];
  }
  return { engine: "access", rows, latestStock, close: async () => {} };
}

module.exports = { listCompanies, open };
