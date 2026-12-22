// Busy writes every column of a row. For the columns the planner leaves alone we copy the SHAPE of a row Busy itself wrote
// (same table, same kind of voucher): empty stays empty (null), a "no date" stays that same "no date", numbers 0, ticks off, text "".
const ORDER = { Tran3: "RefCode", CheckList: "Code", Folio1: "MasterCode", DailySum: "Date", ItemParamDet: "VchCode" };
const KIND = { Tran1: ["VchType"], Tran2: ["VchType", "RecType"], Tran3: ["RecType", "Method"], ItemParamDet: ["VchType"], VchGSTSumItemWise: ["VchType"], CheckList: ["Type"], Folio1: ["MasterType"], DailySum: ["MasterType"] };
const isDate = (v) => v instanceof Date || (typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(v));
async function fillAll(src, ins) {
  const seen = new Map(), out = [];
  for (const [t, row] of ins) {
    const where = Object.fromEntries((KIND[t] || []).map((k) => [k, row[k]])), key = t + JSON.stringify(where);
    if (!seen.has(key)) seen.set(key, await src.last(t, where, ORDER[t] || "VchCode"));
    const like = seen.get(key); if (!like) throw new Error(`Busy has no earlier ${t} row of this kind to copy the shape from.`);
    const full = {};
    for (const [c, v] of Object.entries(like)) {
      if (c in row) full[c] = row[c];
      else if (v === null || v === undefined) full[c] = null;
      else if (isDate(v)) full[c] = String(v instanceof Date ? v.toISOString() : v) < "1901" ? v : "1899-12-30T00:00:00.000Z";
      else full[c] = typeof v === "number" ? 0 : typeof v === "boolean" ? false : "";
    }
    for (const c of Object.keys(row)) if (!(c in like)) throw new Error(`${t} has no column ${c} in this Busy.`);
    out.push([t, full]);
  }
  return out;
}
module.exports = { fillAll };
