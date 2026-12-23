// Where Busy Link keeps its settings, state and log. On Windows: C:\ProgramData\BusyLink.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const VERSION = "0.6.2";
const BASE = "https://tpqpjkmooffmtwktvopn.supabase.co";
const SERVER = BASE + "/functions/v1/busy-link";
const PUBLIC_KEY = "sb_publishable_yjLHZLXmWeuHedlXYVLCUQ__Zgv6VSx";   // the same public key the phone app carries
const IS_WIN = process.platform === "win32";
const DIR = process.env.BUSY_LINK_DIR || (IS_WIN ? path.join(process.env.ProgramData || "C:\\ProgramData", "BusyLink") : path.join(os.homedir(), ".busy-link"));
fs.mkdirSync(DIR, { recursive: true });
const FILE = path.join(DIR, "config.json");
const LOG = path.join(DIR, "busy-link.log");
const STATE = path.join(DIR, "state.json");
const STATUS = path.join(DIR, "status.json");
const SYNC_NOW = path.join(DIR, "sync-now.flag");

// The SQL password is kept scrambled with Windows' own machine key (DPAPI). Elsewhere (tests) it is only base64.
function protect(text) {
  if (!text) return "";
  if (!IS_WIN) return "b64:" + Buffer.from(text).toString("base64");
  const ps = `Add-Type -AssemblyName System.Security; [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($env:BL_T), $null, 'LocalMachine'))`;
  return "dp:" + execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { env: { ...process.env, BL_T: text } }).toString().trim();
}
function unprotect(stored) {
  if (!stored) return "";
  if (stored.startsWith("b64:")) return Buffer.from(stored.slice(4), "base64").toString();
  if (stored.startsWith("dp:")) {
    const ps = `Add-Type -AssemblyName System.Security; [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($env:BL_T), $null, 'LocalMachine'))`;
    return execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { env: { ...process.env, BL_T: stored.slice(3) } }).toString().trim();
  }
  return stored;
}

function load() {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return {}; }
}
function save(cfg) {
  fs.writeFileSync(FILE, JSON.stringify(cfg, null, 2));
}
// the shape everything else uses (password readable, never written back plain)
function current() {
  const c = load();
  if (c.sql && c.sql.password) c.sql = { ...c.sql, password: unprotect(c.sql.password) };
  return c;
}
function ready(c) {
  return !!(c.key && c.engine && c.company && c.company.code && (c.engine === "access" ? c.access && c.access.file : c.sql && c.sql.server));
}

function log(msg) {
  const line = `${new Date().toISOString()} ${msg}\n`;
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 2 * 1024 * 1024) fs.renameSync(LOG, LOG + ".old");
    fs.appendFileSync(LOG, line);
  } catch { /* the log never stops a sync */ }
  if (process.stdout.isTTY || process.env.BUSY_LINK_ECHO) process.stdout.write(line);
}
function tail(n = 60) {
  try { return fs.readFileSync(LOG, "utf8").trim().split("\n").slice(-n); } catch { return []; }
}
// merge a few fields into the saved settings (sign-in, intro seen) without touching the rest
function update(fields) { save({ ...load(), ...fields }); }
// what the first copy is doing right now (shown as a progress bar)
let PROGRESS = null;
function setProgress(p) { PROGRESS = p ? { ...p, at: Date.now() } : null; }
function getProgress() { return PROGRESS; }
// the last copies, for the "Today" chart and activity list
const HISTORY = path.join(DIR, "history.json");
function addHistory(h) {
  let a = []; try { a = JSON.parse(fs.readFileSync(HISTORY, "utf8")); } catch { /* new */ }
  a.push({ ...h, at: new Date().toISOString() }); fs.writeFileSync(HISTORY, JSON.stringify(a.slice(-400)));
}
function history() { try { return JSON.parse(fs.readFileSync(HISTORY, "utf8")); } catch { return []; } }
function setStatus(s) { try { fs.writeFileSync(STATUS, JSON.stringify({ ...s, at: new Date().toISOString() })); } catch { /* ignore */ } }
function getStatus() { try { return JSON.parse(fs.readFileSync(STATUS, "utf8")); } catch { return null; } }

module.exports = { BASE, PUBLIC_KEY, update, setProgress, getProgress, addHistory, history, VERSION, SERVER, IS_WIN, DIR, FILE, STATE, SYNC_NOW, protect, load, save, current, ready, log, tail, setStatus, getStatus };
