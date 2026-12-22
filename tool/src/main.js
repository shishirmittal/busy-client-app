// Busy Link — entry point.
//   busy-link.exe --run     background: syncs every 15 minutes and serves the Busy Link screen (the scheduled task runs this)
//   busy-link.exe --setup   opens the screen in the browser (only for PCs without the Busy Link window)
//   busy-link.exe --once    one sync now, then exit
// Test on any PC:  node src/main.js --once --key BL-… --access-file C:\BusyWin\DATA\COMP0004\db12026.bds
const fs = require("fs");
const C = require("./config");
const { run } = require("./sync");

const args = process.argv.slice(2);
const arg = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };

async function once(cfgOverride) {
  const cfg = cfgOverride || C.current();
  if (!C.ready(cfg)) { C.log("not set up yet: run busy-link.exe --setup"); return; }
  return run(cfg, { full: args.includes("--full") });
}

// The background copy. It also keeps the Busy Link screen running (window + tray dot read it).
const PAUSE = require("path").join(C.DIR, "paused-until.txt");
async function loop() {
  C.log(`Busy Link ${C.VERSION} started (background)`);
  let next = 0; let failures = 0; let running = false; let lastOkAt = null; let pausedUntil = 0;
  try { pausedUntil = Number(fs.readFileSync(PAUSE, "utf8")) || 0; } catch { /* not paused */ }
  const st = C.getStatus(); if (st && st.ok) lastOkAt = st.at;
  let wake = null;
  const sleep = (ms) => new Promise((r) => { wake = r; setTimeout(r, ms); });
  async function runGuarded(cfg) {
    if (running) return { busy: true };
    running = true;
    try { const r = await run(cfg); failures = 0; lastOkAt = new Date().toISOString(); next = Date.now() + (cfg.intervalMin || 15) * 60000; return r; }
    catch (e) { failures++; next = Date.now() + Math.min(60, (cfg.intervalMin || 15) * Math.min(4, failures)) * 60000; throw e; }
    finally { running = false; }
  }
  const engine = {
    runGuarded,
    syncNow() { next = 0; if (pausedUntil) { pausedUntil = 0; try { fs.rmSync(PAUSE, { force: true }); } catch { /* ignore */ } } if (wake) wake(); },
    pause(minutes) {
      pausedUntil = minutes ? Date.now() + minutes * 60000 : 0;
      try { if (pausedUntil) fs.writeFileSync(PAUSE, String(pausedUntil)); else fs.rmSync(PAUSE, { force: true }); } catch { /* ignore */ }
      C.log(minutes ? `paused for ${minutes} minutes` : "resumed");
      if (!minutes && wake) wake();
    },
    status: () => ({ running, nextAt: next ? new Date(next).toISOString() : null, lastOkAt, failures,
      pausedUntil: pausedUntil > Date.now() ? new Date(pausedUntil).toISOString() : null }),
  };
  require("./setup").start({ engine });
  require("./write/job").start();   // bills saved in the phone app -> Busy (only where the server says writing is on)
  for (;;) {
    const cfg = C.current();
    if (pausedUntil && Date.now() >= pausedUntil) engine.pause(0);
    const due = Date.now() >= next || fs.existsSync(C.SYNC_NOW);
    if (due && C.ready(cfg) && !(pausedUntil > Date.now()) && !running) {
      try { fs.rmSync(C.SYNC_NOW, { force: true }); } catch { /* ignore */ }
      try { await runGuarded(cfg); } catch { /* logged in run(); next try later */ }
    }
    await sleep(20000);
  }
}

(async () => {
  try {
    if (args.includes("--setup")) return require("./setup").start({ openBrowser: true, idleExit: true });
    if (args.includes("--run")) return await loop();
    if (args.includes("--list")) {
      const f = arg("--access-file") || arg("--access-folder");
      console.log(JSON.stringify(await require("./readers/access").listCompanies({ file: f }), null, 2)); return;
    }
    if (args.includes("--once")) {
      let cfg = null;
      const file = arg("--access-file");
      if (file) {
        process.env.BUSY_LINK_ECHO = "1";
        const [co] = require("./readers/access").listCompanies({ file });
        cfg = { key: arg("--key") || C.load().key, engine: "access", access: { file }, company: co };
      }
      const r = await once(cfg);
      if (r) console.log(JSON.stringify(r));
      return;
    }
    console.log(`Busy Link ${C.VERSION}\n  --setup   open the setup page\n  --run     sync every 15 minutes\n  --once    sync once now`);
  } catch (e) {
    C.log(`stopped: ${e.message}`); console.error(e.message); process.exitCode = 1;
  }
})();
