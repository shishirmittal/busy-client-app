// Talks to busy-write.exe (the 32-bit helper that opens Busy's Access file with Windows' own engine).
const { spawn } = require("child_process"), path = require("path"), readline = require("readline");
function open(exe, file, password) {
  const p = spawn(exe, [], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true }), waiting = [];
  readline.createInterface({ input: p.stdout }).on("line", (l) => { const w = waiting.shift(); if (!w) return; let a; try { a = JSON.parse(l); } catch (e) { return w.no(new Error("Bad answer from the Busy writer.")); } a.ok ? w.yes(a.data) : w.no(new Error(a.error)); });
  p.on("exit", () => { let w; while ((w = waiting.shift())) w.no(new Error("The Busy writer stopped.")); });
  p.on("error", (e) => { let w; while ((w = waiting.shift())) w.no(e); });
  const ask = (q) => new Promise((yes, no) => { waiting.push({ yes, no }); p.stdin.write(JSON.stringify(q) + "\n"); });
  const src = {
    rows: (table, where) => ask({ cmd: "rows", table, where: where || {} }),
    max: async (table, col, where) => Number(await ask({ cmd: "max", table, col, where: where || {} })) || 0,
    last: async (table, where, order) => (await ask({ cmd: "last", table, where: where || {}, order }))[0] || null,
    apply: (change) => ask({ cmd: "apply", ...change }),
    close: () => { try { p.stdin.end(); } catch { /* gone */ } },
  };
  return ask({ cmd: "open", file: path.resolve(file), password }).then((info) => Object.assign(src, info), (e) => { src.close(); throw e; });
}
module.exports = { open };
