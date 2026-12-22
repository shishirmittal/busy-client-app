# What MS Access Busy writes for one voucher (recorded 22 Dec 2026)

Eleven hand-typed vouchers on the Roopvarsha test copy (Busy 21, D:\RV on JCM-Server), recorded with tool/recorder-access.
Raw recordings: D:\RV\Busy-Recorder\recipes (hold party details, never put in this repo).

## Tables touched (everything is in db1YYYY.bds; db.bds never changed)
| Table | Sale 9 | Purchase 2 | Purchase return 10 | Sales return 3 |
|---|---|---|---|---|
| Tran1, Tran2, VchOtherInfo, ItemParamDet, VchGSTSumItemWise, CheckList, Folio1, DailySum | yes | yes | yes | yes |
| BillingDet | yes | no | yes | yes |
| POSDet | only when money is taken (none on a credit sale) | no | no | no |
| Tran3 (new reference) | only bill-by-bill parties | only bill-by-bill parties | only bill-by-bill parties | not seen |
| OrgSalePurc | no | no | one row, code + date | one row, code + date |
| Help2, Config, MastFootPrint | Busy's own look-up / screen memory, not voucher data | | | |

## Line rules
- Tran2 RecType 2 = item line, 1 = account line, 3 = bill sundry. Sale: Value1/2 negative qty, Value3 negative taxable. D4 list price, D9 discount %, D10 discount ₹, D2/D3/D5 price after discount (tax-paid), D6 before tax, D26 tag price, D12 / D33 GST % halves (D12 whole rate for IGST), D11 total tax, D14 / D34 halves, C1 discount text "10PP+0AB", CM7 3133 = "%+amount" structure, CM6 salesman, CM4 sale type.
- Pieces of the same item, cost and design share one item line in purchase / purchase return (qty 2, two ItemParamDet rows). In sales every scanned piece had its own line, even the same item and design.
- ItemParamDet: one row per piece: BCN, C1 brand, C2 style, C3 design, D1 rate, D4 tag price, Value1 ±1, VchItemSN = item line. Purchase adds AutoBCN: next number after the highest, BCN = "S109" + 5 digits (14020 → S10914020).
- Purchase with a tax-inclusive type: D2 is the tax-paid cost, Value3 the taxable part. GST-ItemWise: cost before tax.
- Account line order: party / cash / UPI first, then Sales or Purchase, freight, round off, taxes. Cash and UPI replace the party on a Counter Sale.
- CashFlow (Tran2) and the second set of Folio1 / DailySum figures are filled only when the Cash account is on the voucher.
- Sales return to Counter Sale left ₹ as credit on that account, no POSDet. A cash refund in this shop = party "Cash" (5 of the 25 old returns); not recorded yet.

## Optional fields (VchOtherInfo)
- Sale OF1 = delivery date yyyymmdd, OF2 = blouse pieces as "@" + 16 digits. Purchase OF1 = sale % for the whole voucher.
- Sale price from the %: cost + (cost × % rounded UP to the next ₹5). Fits all five prices recorded (1,000/40, 1,395/65, 3,575/65, 1,595.50/62, 2,095/62). Older tags end in 11, 22, 33…, so staff also type prices by hand.

## Running totals
- Folio1: every account and item on the voucher AND every group above it. April = first box. Accounts D11–22 debit, D23–34 credit; items D11–22 qty out, D23–34 qty in, D35–46 / D47–58 second qty, D59–70 / D71–82 value out / in. Same layout as SQL Server Busy.
- DailySum accounts: one row per account per day (Dr1 / Cr1). Items: two rows per day (godown and 0) with Dr / Cr = out / in and D1–D4 = closing qty, second qty, value and average rate. A back-dated purchase changes EVERY later day's row of that item (weighted average runs forward).

## Shop habits that the app must follow
- 10% discount on about 9 in 10 sale lines (October 2026). The app charges the full tag price today.
- Every sale carries a salesman.
- Purchase and sales return screens open on 15 / 17 Oct 2026 in this copy, sales on today's date: the app must send its own date.

## Not recorded yet
Card payment, cash refund, part payment on Counter Sale, edit, cancel, delete, bill-by-bill adjustment against an old reference, 18% items.

## Planner and its proof (22 Dec 2026)
- `tool/src/write/plan.js` works out every row Busy writes for a sale (9), sales return (3), purchase (2) and purchase return (10). It only reads and returns a list; it writes nothing and is not wired into Busy Link yet.
- `tool/test/replay.js`: the 11 recorded vouchers, 37,600 fields, 0 differences (and it does fail when the planner is broken on purpose).
- `tool/test/history.js`: the shop's older vouchers, voucher rows only (not running totals), ignoring the discount-structure code and account line order: sale 2,665 of 2,669, purchase 484 of 484 (supplier's total typed), purchase return 356 of 358, sales return 9 of 23 (cash refund on the Cash account is not rounded to a rupee: still to do).
- Not handled, refused or left out: bill-level discount (sundry 1186), GST typed as a sundry, charge lines with no quantity (courier), a return line inside a sale (exchange), items in more than one godown.
- Discount as the shop types it: "10PP+89AB" = 10 % plus 89 rupees a piece knocked off (to reach a round total). D10 = rupees, D9 = the resulting %.
- Rounding: discount and tax-inclusive GST = VB Round (an exact half goes to the even paisa); tax on top = half up; bill total = half up to the rupee.
- Money: cash = CashAmt, UPI = CCAmt1 (2812), card = CCAmt2 (2814).

## STOP: the Access files have a database password (found 22 Dec 2026)
- db.bds and the year file carry a database password set by Busy's makers. Windows' own Access driver would ask for it, so the planned writer cannot open the file.
- Only its presence was checked. It was not read, and must not be recovered or worked around: it is Busy's lock, not the shop's to waive.
- Our reader (`mdb-reader`) opens the files without asking for it. Raise this with Busy together with the writing question before the product is sold.
- Official routes on busy.in: "BUSY API Services" plug-in (ask Busy / a solution partner), Data Export / Import XML (Standard and Enterprise editions), Import Vouchers from Excel (all editions).

## Writing into Access: go-ahead and test series (22–23 Dec 2026)
- Shishir: Busy gives the Access file password to every reseller and customer, so using it on a shop's own data is like using the SQL login. Decision: write into Access. The password is kept in the closed table `tool_secrets` (key `busy_access_password`) and reaches Busy Link from the server; never in code. Control panel box to change it: not built yet.
- `tool/writer` = busy-write.exe (32-bit, Jet OLEDB, JSON lines): open / rows / max / last / apply. apply is one transaction with guards; refuses unless `BUSY-LINK-TEST-COPY.txt` sits beside the Busy file. Proven on GitHub's Windows machine with a made-up password-locked file. Shipped inside Busy Link 0.6.0 but nothing calls it yet.
- `tool/src/write/fill.js` gives every row all its columns, shaped like a row Busy wrote; replay is strict (null vs "" vs 0) and still 0 differences.
- Roopvarsha test company, the app's own series (each has one hand-typed voucher): Sales `09APP` = series code 3544, first bill `APP/101` (AutoVchNo 1; next = APP/102, AutoVchNo 2). Purchase `02APP` = 3545, first `RS/1` (AutoVchNo 1). Busy's last VchCode after these: 5225.
- Seen in his hand-typed purchases: purchase type 1241 posts CGST 1132 + SGST 1131 (tax on top); supplier 2869 is bill-by-bill (Tran3 row, No = supplier's bill no.).
- Next: mark the test company (the marker file), Busy Link job loop (bill saved in the app → plan → apply → log → "in Busy" on the phone), app-side settings (discount % + staff limit + rupees off, salesman per user), then his check in Busy.

## First bill written from the phone (23 Dec 2026, 00:30)
- App invoice INV/2627/0004 (Roopvarsha test shop, tag S10913672, ₹2,311 cash, party 3063) → Busy Link 0.6.1 on jcm-server → Busy test company as APP/102 (VchCode 5226) in about 15 seconds. Shishir opened it in Busy: "Opens fine, all correct"; phone shows "In Busy · APP/102".
- Flow: finish_document queues the bill when write_permission is on → Busy Link `write/job.js` asks `write_next` every 20 s → plan + fill → journal in ProgramData\BusyLink\writes → busy-write.exe apply → `write_done` → documents.status in_busy + busy_vch_no, busy_write_log row. A repeat is caught by asking Busy for CheckList.Notes = "App <app no>".
- Shop settings live in write_permission.voucher_series (series, counter party, sale types, godown, default salesman, round-off sundries, cash / UPI / card accounts).
- App 0.2.3: uses the company Busy Link copied most recently (it used to take any company of the client).
- Not done yet: purchases from the app, discount settings + rupees off, salesman per user, GST on receipt, app total worked out Busy's way (a discounted bill can differ by a rupee), undo of a written bill, control panel switches (writing on/off, settings, password), other shops' settings found automatically.
