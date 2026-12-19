# Test round 1 — 20 Dec 2026 (Roopvarsha sample, gaming PC + Shishir's phone)

Rule for this round (Shishir): note everything, build nothing until the whole test is finished, then build in one go.

## Fixed during the test (already live)
- Screens showed zero: wall checks ran once per row → 8 s timeout. Now once per request (migration rls_speed).
- Phone and Busy Link signed each other out (PIN sign-in changed the hidden password) → fingerprint failed, slow PIN. pin-auth now uses a one-time link; app sign-out is this phone only.
- Busy Link: a copied company folder (db.bds + db12026.bds, no COMP folder) is now found.

## To build after the test
1. Ledger: Download PDF button next to Send on WhatsApp.
2. "New version ready — Refresh" bar when a new build arrives (like HQ / Saarthi).
3. App version number + What's new page (visible to all for now; hide from customers later).
4. Bottom bar: no rectangle highlight — proper animated selected state, native Android feel.
5. More: card slides up from inside the bottom bar instead of opening a page.
6. Whole app must look and behave like a native Android app, not a web page.
7. Follow-ups to HQ level: staff assigned by account group and by customer; Today's follow-ups (7/14-day rhythm, promises due, missed); Follow-up remarks (to act on, handled); filters (group, 20/40/60 days, person); clear search; Not picked up quick button; rest rules; history.
8. Follow-ups button opens a slide-up card: Payment follow-ups · Today's follow-ups · Follow-up remarks.
9. A promise shows under Promised straight away (today it only went to Done today).
10. Control panel: button to upload a new Busy Link installer (download link is stale).
11. Phone back button: goes back one screen everywhere (sheet → screen → tab → home); only exits from Home (ask "Exit?" or double-back).
12. Smooth on every screen refresh rate (60/90/120/144 Hz — ask Android for the highest mode, like HQ), and native sliding page animations between screens.
14. Staff home: still SAMPLE figures (calls, tasks, Call next list, "Busy not linked yet") — wire to real data: their own follow-ups due, their tasks, call next from real dues.
15. Staff must not see owner totals: Tagged stock home hides pieces count / value / sold totals for staff (keep search, scan, browse). Same rule anywhere a shop-wide total shows.
16. Barcode / camera scan for everyone with the right pack, and on the normal Stock screen too (scan → item), not only Tagged stock.
17. Later idea: with the barcode pack on, the shop's own customers can scan a tag to see that item's details (customer-facing — needs its own design and rules).
18. BUG: staff with only Base + Garment still see Follow-ups and Quotes tabs — bottom bar must follow the person's packs.
19. Item card: hide rows that are empty in Busy (Sale rate / MRP / GST showing "—"); top tile should show MRP or last sale rate when sale rate is blank.
20. Bottom bar selected highlight is a sharp-cornered rectangle on inner screens but rounded on Home — same item as #4, make it one consistent animated style.
21. Account: More has only "Lock app". Add a profile page (name, mobile, role, shop, this phone), Change my PIN (old → new), Sign out of this phone. (PIN reset for others stays with owner / control panel.)
22. Auto-lock: owner and staff apps lock as soon as the app leaves the screen (short grace ~15 s like HQ for calls / camera / share sheet); open with fingerprint or PIN. Needed because invoicing will come to the app.
23. Control panel Busy link tile: "Windows tool: vm · 24 h ago" — shows an old test PC; must show the PC that sent the last copy (JCM-GAMING) and list every PC with its own last-seen.
24. Control panel log: staff added from the phone, owner sign-ins and "Busy company connected / first copy" are not in Recent activity — log them.
25. Control panel People tile: shows only the owner; list staff too (name, mobile, packs, last seen) without opening Manage.
26. Control panel Busy company line: show the company name (Roopvarsha Sarees 2026-27), not only "0001 · MS Access".
27. App packs page: shows only packs in the plan; add the packs NOT in the plan with a Request button (today requests exist only in Busy Link). "renews —" tile shows a bare dash: show trial end date or "Not set".
28. More page is almost empty (Team and packs, Lock app): becomes the slide-up card (#5) with profile, PIN, sign out, version, What's new.
29. PACKS — decided 20 Dec 2026 (apply everywhere: app, Busy Link, control panel, database; Hindi too). Only these four are listed; all others hidden from shops until each is ready (data kept):
   - Essentials — "Your Busy, on your phone": today's sales and collections, stock with prices, customer cards with ledger and outstanding, payment follow-ups, quotations (made in the app).
   - Billing — "Bill from your phone": sales orders and sales invoices from the phone into Busy, own series.
   - Barcode — "Print tags, scan to find": print barcode labels, scan any tag to see item, stock, price. Sold on its own.
   - Garment — "Made for saree and garment shops": every piece by brand/style/design, scan a tag, cost and sold status, old stock, supplier sell-through, purchase entry with tags. Barcode NOT included (bought separately). Billing from the phone needs the Billing pack too.
   PRICES (per year, + 18% GST): Essentials ₹20,000 · Garment +₹5,000 · Barcode +₹2,500 · Billing +₹2,500. Show in app packs page, Busy Link plan screen, control panel plans.
13. Stock screen: passed (owner sees purchase rate + margin; word order search works).

## UI defects Claude found in the screenshots (fix with the build)
Quotation entry (empty):
- Step boxes show "—" when empty: looks unfinished. Show the hint inside (e.g. "Pick item", "0", "₹", "0%").
- Item box placeholder is huge and bold; the typed-text box is too tall and its bottom border is cut by the keyboard edge.
- Large empty grey area between header and entry box: show recent items / last quotation for this customer, or the item list while typing.
Quotation with items:
- Totals don't agree: lines ₹23,855 + ₹13,666 = ₹37,521, header says ₹37,520. Round each line and add the rounded lines (or show paise) so they always match.
- "Save quotation" floats in the middle with empty space below; it should sit fixed above the entry bar / keyboard.
- With the keyboard closed, the entry box sits on the gesture bar (no bottom safe-area padding).
- Hint "Rates as typed (Busy list rates)" contradicts itself; say what the rate is (typed / Busy sale rate / last rate for this customer).
- No GST line, no date, no way to change the customer or add a note before saving.
- Header: customer name and total crowd each other on long names; stack total under item count with a fixed width.
WhatsApp text:
- First item line indented differently from the second (stray spaces); lines not aligned.
- No shop phone / GST note / validity; plain "Thank you."; offer a PDF copy like HQ.

## Mock-ups (20 Dec 2026, 02:30)
- Mock-up 1 approved EXCEPT the selected-tab look (pill behind the icon only looks bad) — options A/B/C/D drawn (icon + name highlighted together); waiting for his pick.
- Mock-up 2 approved as drawn: staff home (search + scan, my calls, last scanned, no shop totals), profile page, packs page with prices, cleaned-up quotation (customer/phone/date/validity on top, one line per item, totals add up exactly, Save fixed at bottom with PDF + WhatsApp).
- Auto-lock: owner can switch it off for himself only (staff always locked).
- Quotation validity: 7 days.
- Bottom bar: option B (solid light tile with teal icon + name), slides between tabs.

## Built 20 Dec 2026 (night) — app 0.2.0, Busy Link 0.4.0, control panel 1.6
Applied to the database: 0012 round1 (packs + prices, follow-ups lists/owners/remarks, profile, PIN change, auto-lock), profile id.
Applied 20 Dec 02:58 after Shishir's yes:
- 0013 quotation lines rounded to whole rupees + validity days
- 0014 control panel (staff list, last PC, company name, shop activity, owner sign-ins logged, Change packs keeps follow-ups/quotations)

## Next build — decided 20 Dec 2026, 3 am
- Build sales invoice (Billing pack) AND purchase entry + barcode labels (Garment + Barcode) together.
- Invoice prints at once with the app's own series number; Busy Link writes it into Busy within a minute; failures alert and stay queued.
- Printed invoice = small 3-inch thermal receipt, printed by Busy Link on the shop PC.
- First Busy to write into: Roopvarsha, MS Access.
- Before code: reference vouchers typed by hand in Busy (sales cash, sales credit, purchase with tagged pieces) to copy field by field; learn how Busy numbers tagged pieces (barcodes).
- Reference entries typed in Busy on JCM-Server with a copy of Roopvarsha's Access data.
- Receipts tested on the A4 office printer for now (3-inch layout); real thermal printer later.
- Tags printed on JCM's TVS LP 46 Neo (50 × 25 mm, one across) — same printer the Saarthi print agent uses on JCM-Server.
