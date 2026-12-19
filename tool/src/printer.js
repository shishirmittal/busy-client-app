// Printing for the phone app: invoices (3-inch receipt) and barcode tags.
// The phone puts a print job on the server; Busy Link on the shop PC picks it up within a few seconds.
//   Receipt → the Busy Link window (tray program) prints the page silently on the chosen Windows printer.
//   Tags    → TSPL commands (TVS LP 46 Neo and similar) sent raw: to a network printer (IP) from here,
//             or to a Windows printer (USB) through the tray program.
const net = require("net");
const { execFile } = require("child_process");
const C = require("./config");
const { post } = require("./sync");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (n) => Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: Number(n) % 1 ? 2 : 0 });
const isIp = (p) => /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(String(p || "").trim());

function printers() { const c = C.load(); return c.printers || {}; }

// Windows printers on this PC (names as Windows shows them)
function listWindowsPrinters() {
  return new Promise((ok) => {
    if (!C.IS_WIN) return ok([]);
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-Printer | Select-Object -ExpandProperty Name | ConvertTo-Json"],
      { timeout: 15000 }, (err, out) => {
        if (err) return ok([]);
        try { const v = JSON.parse(String(out).trim() || "[]"); ok(Array.isArray(v) ? v : [v]); } catch { ok([]); }
      });
  });
}

// ---------- the receipt (3-inch roll; on an A4 printer it prints at the top of the page) ----------
function receiptHtml(p) {
  const shop = p.shop || {}; const d = p.doc || {}; const lines = p.lines || [];
  const gst = Number(d.tax_total || 0);
  const rows = lines.map((l, i) => {
    const amt = Math.round(Number(l.qty) * Number(l.rate) * (1 - Number(l.discount_pct || 0) / 100));
    return `<tr><td colspan="3" class="nm">${i + 1}. ${esc(l.item_name)}</td></tr>
      <tr class="q"><td>${inr(l.qty)} ${esc(l.unit || "")} × ${inr(l.rate)}${Number(l.discount_pct) ? ` −${inr(l.discount_pct)}%` : ""}</td><td></td><td class="r">${inr(amt)}</td></tr>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { margin: 4mm; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #000; }
    .rc { width: 72mm; font-size: 11.5px; line-height: 1.35; }
    h1 { font-size: 16px; margin: 0; text-align: center; } .c { text-align: center; } .r { text-align: right; white-space: nowrap; }
    .sm { font-size: 10px; } hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; } td { padding: 1px 0; vertical-align: top; }
    .nm { font-weight: bold; padding-top: 4px; } .q td { font-size: 11px; }
    .tot td { font-size: 15px; font-weight: bold; padding-top: 4px; } .k { display: flex; justify-content: space-between; }
  </style></head><body><div class="rc">
    <h1>${esc(shop.name || "")}</h1>
    ${shop.address ? `<div class="c sm">${esc(shop.address)}</div>` : ""}
    ${shop.phone ? `<div class="c sm">Ph ${esc(shop.phone)}</div>` : ""}
    ${shop.gstin ? `<div class="c sm">GSTIN ${esc(shop.gstin)}</div>` : ""}
    <hr><div class="c"><b>${p.copy ? "INVOICE (COPY)" : "INVOICE"}</b></div>
    <div class="k"><span>No. <b>${esc(d.app_no)}</b></span><span>${esc(d.date_text || "")}</span></div>
    <div>${esc(d.party_name || "")}${d.party_mobile ? ` · ${esc(d.party_mobile)}` : ""}</div>
    <hr><table>${rows}</table><hr>
    <table><tr class="tot"><td>Total</td><td class="r">₹${inr(d.total)}</td></tr>
      ${gst ? `<tr><td class="sm">Includes GST</td><td class="r sm">₹${inr(gst)}</td></tr>` : ""}
      ${d.pay_mode ? `<tr><td class="sm">Paid by</td><td class="r sm">${esc(d.pay_mode_text || d.pay_mode)}</td></tr>` : ""}
      <tr><td class="sm">Items</td><td class="r sm">${lines.length} · Qty ${inr(lines.reduce((a, l) => a + Number(l.qty || 0), 0))}</td></tr></table>
    <hr><div class="c sm">Thank you. Please visit again.</div>
    ${p.made_by ? `<div class="c sm">Billed by ${esc(p.made_by)}</div>` : ""}
  </div></body></html>`;
}

// ---------- barcode tags in TSPL ----------
// label: { bcn, name, p1, p2, p3, price, count }  ·  size in mm (default 50 × 25, gap 2)
function tspl(labels, opt = {}) {
  const w = Number(opt.w) || 50, h = Number(opt.h) || 25, gap = opt.gap != null ? Number(opt.gap) : 2;
  const q = (s) => String(s ?? "").replace(/["\r\n]/g, " ").slice(0, 32);
  const out = [];
  for (const l of labels) {
    const n = Math.max(1, Math.min(500, Number(l.count) || 1));
    const top = [l.p1, l.p2].filter(Boolean).join(" ") || l.name;
    const sub = l.p3 || (l.p1 || l.p2 ? l.name : "");
    out.push(`SIZE ${w} mm,${h} mm`, `GAP ${gap} mm,0 mm`, "DIRECTION 1", "REFERENCE 0,0", "CLS",
      `TEXT 16,8,"2",0,1,1,"${q(opt.shop || "")}"`,
      `TEXT 16,30,"3",0,1,1,"${q(top)}"`,
      sub ? `TEXT 16,58,"2",0,1,1,"${q(sub)}"` : "",
      `BARCODE 16,82,"128",54,1,0,2,4,"${q(l.bcn)}"`,
      l.price != null && l.price !== "" ? `TEXT 230,8,"3",0,1,1,"Rs ${q(inr(l.price))}"` : "",
      `PRINT ${n},1`);
  }
  return out.filter(Boolean).join("\r\n") + "\r\n";
}

function sendRaw(target, data) {
  return new Promise((ok, fail) => {
    const [host, port] = String(target).trim().split(":");
    const s = net.createConnection({ host, port: Number(port) || 9100, timeout: 8000 }, () => { s.end(Buffer.from(data, "latin1")); });
    s.on("close", (bad) => (bad ? fail(new Error("Printer connection dropped")) : ok()));
    s.on("timeout", () => { s.destroy(); fail(new Error(`No answer from the tag printer at ${target}`)); });
    s.on("error", (e) => fail(new Error(`Tag printer ${target}: ${e.message}`)));
  });
}

// Turn a server job into what the tray prints. Network tag printers are printed from here.
async function prepare(cfg, job) {
  const pr = printers();
  if (job.kind === "receipt") {
    if (!pr.receipt) throw new Error("No invoice printer chosen in Busy Link → Printing.");
    return { id: job.id, type: "html", printer: pr.receipt, html: receiptHtml(job.payload) };
  }
  if (!pr.label) throw new Error("No tag printer chosen in Busy Link → Printing.");
  const data = tspl(job.payload.labels || [], { shop: job.payload.shop_short || job.payload.shop || "", w: pr.labelW, h: pr.labelH, gap: pr.labelGap });
  if (isIp(pr.label)) { await sendRaw(pr.label, data); return null; }
  return { id: job.id, type: "raw", printer: pr.label, raw: Buffer.from(data, "latin1").toString("base64") };
}

let lastWarn = 0;
// Called by the tray every few seconds. Returns the next thing the tray must print, or null.
async function next() {
  const cfg = C.current(); const pr = printers();
  if (!cfg.key || (!pr.receipt && !pr.label)) return null;
  const kinds = [pr.receipt ? "receipt" : null, pr.label ? "labels" : null].filter(Boolean);
  let r;
  try { r = await post(cfg, "print_next", { kinds }); } catch (e) { if (Date.now() - lastWarn > 600000) { lastWarn = Date.now(); C.log(`printing: ${e.message}`); } return null; }
  if (!r.job) return null;
  try {
    const p = await prepare(cfg, r.job);
    if (!p) { await done(r.job.id, true); C.log(`printed tags (job ${r.job.id}) on ${pr.label}`); return null; }
    return p;
  } catch (e) { await done(r.job.id, false, e.message); C.log(`print job ${r.job.id} failed: ${e.message}`); return null; }
}

async function done(id, ok, error) {
  const cfg = C.current();
  try { await post(cfg, "print_done", { job_id: id, ok: !!ok, error: error || null }); } catch (e) { C.log(`printing: could not report job ${id}: ${e.message}`); }
  if (ok) C.log(`printed job ${id}`); else C.log(`print job ${id} failed: ${error}`);
}

// A test print straight from the Busy Link window (no server, no phone)
async function test(kind) {
  const pr = printers();
  if (kind === "labels") {
    if (!pr.label) throw new Error("Choose the tag printer first.");
    const data = tspl([{ bcn: "TEST12345", name: "Test tag", p1: "BRAND", p2: "STYLE", p3: "Design", price: 1299, count: 1 }], { shop: "Busy Link test", w: pr.labelW, h: pr.labelH, gap: pr.labelGap });
    if (isIp(pr.label)) { await sendRaw(pr.label, data); return null; }
    return { id: 0, type: "raw", printer: pr.label, raw: Buffer.from(data, "latin1").toString("base64") };
  }
  if (!pr.receipt) throw new Error("Choose the invoice printer first.");
  return { id: 0, type: "html", printer: pr.receipt, html: receiptHtml({ shop: { name: "Busy Link test print", address: "This is how invoices will look" },
    doc: { app_no: "INV/2627/0000", date_text: new Date().toLocaleString("en-IN"), party_name: "Test customer", total: 1299, tax_total: 61.86, pay_mode: "cash", pay_mode_text: "Cash" },
    lines: [{ item_name: "Test item", qty: 1, unit: "Pcs.", rate: 1299, discount_pct: 0 }] }) };
}

// Tray asks for test prints through the same channel as real ones
let pendingTest = null;
function queueTest(p) { pendingTest = p; }
function takeTest() { const p = pendingTest; pendingTest = null; return p; }

module.exports = { listWindowsPrinters, receiptHtml, tspl, sendRaw, next, done, test, queueTest, takeTest, printers, isIp };
