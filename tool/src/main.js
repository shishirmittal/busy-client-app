// Busy Link — entry point.
//   busy-link.exe --setup   opens the setup page in the browser (installer runs this once)
//   busy-link.exe --run     background: syncs every 15 minutes (the scheduled task runs this)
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

async function loop() {
  C.log(`Busy Link ${C.VERSION} started (background)`);
  let next = 0; let failures = 0;
  for (;;) {
    const cfg = C.current();
    const due = Date.now() >= next || fs.existsSync(C.SYNC_NOW);
    if (due && C.ready(cfg)) {
      try { fs.rmSync(C.SYNC_NOW, { force: true }); } catch { /* ignore */ }
      try { await run(cfg); failures = 0; } catch { failures++; }
      // every 15 minutes; after failures wait longer (max 1 hour) so a broken setup doesn't hammer anything
      const mins = Math.min(60, (cfg.intervalMin || 15) * (failures ? Math.min(4, failures) : 1));
      next = Date.now() + mins * 60000;
    }
    await new Promise((r) => setTimeout(r, 20000));
  }
}

(async () => {
  try {
    if (args.includes("--setup")) return require("./setup").start();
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
