// Runs on GitHub's Windows machine against a made-up Access file with a password (never a shop's data).
//   node test/writer-check.js <busy-write.exe> <test.mdb> <password>
const fs = require("fs"), path = require("path"), assert = require("assert"), { open } = require("../src/write/access");
setTimeout(() => { console.error('writer check: timed out'); process.exit(1); }, 120000).unref();
(async () => {
  const step = (m) => console.log('·', m);
  const [, , exe, file, pw] = process.argv, mark = path.join(path.dirname(file), "BUSY-LINK-TEST-COPY.txt");
  await assert.rejects(open(exe, file, "wrong-password"), "a wrong password must not open the file");
  if (fs.existsSync(mark)) fs.unlinkSync(mark);
  step('wrong password refused');
  let db = await open(exe, file, pw); step('opened'); assert.strictEqual(db.testCopy, false);
  assert.deepStrictEqual(await db.rows("T", { Code: 1 }), [{ Code: 1, Name: "one", Amt: 10.5, On: true, D: "2026-10-18T00:00:00.000Z", N: null }]);
  assert.strictEqual(await db.max("T", "Code"), 2); assert.strictEqual((await db.rows("T", { Code: [1, 2] })).length, 2);
  await assert.rejects(db.apply({ ins: [["T", { Code: 3, Name: "x" }]] }), /switched off/); db.close();
  fs.writeFileSync(mark, "test copy"); db = await open(exe, file, pw); assert.strictEqual(db.testCopy, true);
  step('marker on');
  // one bad step = nothing written
  await assert.rejects(db.apply({ ins: [["T", { Code: 3, Name: "three", Amt: 1.25, On: false, D: "2026-12-22T00:00:00.000Z", N: null }]], upd: [["T", { Code: 99 }, { Amt: 5 }]] }), /touched 0 rows/);
  await assert.rejects(db.apply({ guards: [{ table: "T", col: "Code", expect: 7 }], ins: [["T", { Code: 3, Name: "three" }]] }), /Busy changed/);
  await assert.rejects(db.apply({ ins: [["T", { Code: 3, Name: "three" }], ["T", { Code: 1, Name: "again" }]] }), "a repeated key must fail");
  assert.strictEqual(await db.max("T", "Code"), 2, "nothing may be left behind");
  assert.deepStrictEqual(await db.apply({ guards: [{ table: "T", col: "Code", expect: 2 }], ins: [["T", { Code: 3, Name: "तीन \"q\"", Amt: 1.25, On: false, D: "2026-12-22T00:00:00.000Z", N: null }]], upd: [["T", { Code: 1 }, { Amt: 11.75, Name: "one!" }]] }), { inserted: 1, updated: 1 });
  assert.deepStrictEqual(await db.last("T", {}, "Code"), { Code: 3, Name: "तीन \"q\"", Amt: 1.25, On: false, D: "2026-12-22T00:00:00.000Z", N: null });
  assert.strictEqual((await db.rows("T", { Code: 1 }))[0].Amt, 11.75);
  assert.strictEqual((await db.rows("T", { D: "2026-12-22T00:00:00.000Z" })).length, 1);
  await assert.rejects(db.rows("T; DROP TABLE T", {}), /Bad name/);
  db.close(); console.log("writer check: all passed"); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
