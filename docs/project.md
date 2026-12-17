# Busy client app — project file

Last updated: 2026-12-18, 4:30 AM (overnight build: control panel v1.5, Busy Link Windows tool, app screens for Customers, Follow-ups and Quotations).
Working name only. The product name is not decided.

## 1. Waiting on Shishir (morning of 18 Dec)
- APPROVE the database change "app_screens" (migration 0007). The overnight request timed out unanswered. Without it the new app screens show empty lists: the shop's Busy company row is closed to the app, so dues and ledger can't be read. After it: merge branch app-screens into main, which sends the screens to phones over the air.
- Change the control panel password (shishir.ave@gmail.com) with "Forgot password". The temporary one was shown in chat.
- Try Busy Link on a real office computer: control panel → client → Busy link → Make connection key → download BusyLinkSetup.exe → paste the key → choose SQL Server or MS Access → Save and sync now.
- Parked by him until the product is solid: details of the clients who asked, product name, pricing, JCM's own move onto the app.

## 2. What it is
A paid MOBILE-ONLY app for other Busy users (owners, admins, staff) to run their Busy with better tools and add-ons. Made from JCM HQ's code and experience. It connects to the client's Busy (SQL Server and MS Access). Every feature is a pack.

## 3. Decisions (17–18 Dec 2026)
- Route B: one app for all customers, with the database walling off each client (row-level security on client id). "Client A reads Client B" test on every release.
- Completely separate from JCM HQ and the SaaS ERP.
- Packs go to the client's owner as per plan; the owner gives packs to staff.
- Sign-in: owner adds a user with a mobile number, and the app makes a starting PIN (works once, 48 h). Then the user sets their own PIN, or uses fingerprint. 5 wrong PINs lock for 15 minutes.
- Writing into Busy: own voucher series, vouchers only, full log, stop on Busy update, client consent.
- Design: Saarthi Elite language (teal #0B4A43, deep orange #B85A0C with white text, bright orange never behind text, Inter + Mukta, floating teal bar). Rulebook locked 17 Dec.
- Control panel is web only (Shishir), the app is for shops only.
- Control panel: layout "B + Today strip". A recorded payment ends a trial and starts the plan automatically. A trial that is over closes the shop's data.
- Vercel login is off for now (still in development).
- Overnight build choices (18 Dec): Busy Link read-only (no writing into Busy yet); one setup .exe + connection key; app screens Customers + ledger + dues, Payment follow-ups, Quotation entry S1–S5.

## 4. Where things are
- Repo: shishirmittal/busy-client-app (private). Branch app-screens = the new app screens (not merged yet).
- Database: Supabase project busy-client-app, ref tpqpjkmooffmtwktvopn, Mumbai, JCM's paid org. Time zone Asia/Kolkata.
- Control panel: https://busy-control-atom-d452.vercel.app (v1.5). Vercel project busy-control, folder control/.
- App: Expo 57, Android, package com.jcmretails.busyclientapp. Over-the-air updates through the "App update" workflow; "App APK" builds a new APK.
- Windows tool: https://tpqpjkmooffmtwktvopn.supabase.co/storage/v1/object/public/downloads/BusyLinkSetup.exe (built by GitHub workflow "Busy Link (Windows tool)", also on release busy-link-latest).
- Design canvas: https://claude.ai/artifact/VZ6rnD2DdyJHPa4QHtq4km

## 5. Built so far
### 18 Dec early night
- Foundation: tables with the client wall, PIN sign-in (pin-auth), app sign-in screens, owner and staff homes, Team and packs, Add user.
- Control panel v1–v1.4:
  - clients cockpit, edit client and owner, record and cancel payments, people and phones, packs, writing switch;
  - plans, money, log;
  - What's new + version + Refresh;
  - phone layout.
- App fixes: the bottom bar sits above the phone's own buttons; alignment.

### 18 Dec overnight
- Control panel v1.5 Busy link section:
  - make a connection key per office computer (shown once) or cancel one;
  - download link and send steps to the owner on WhatsApp;
  - the shop's Busy companies with counts, and the last syncs.
- Busy Link Windows tool, read-only:
  - one .exe installer that runs as a Windows task at start-up;
  - a setup page in the browser: paste key, choose SQL Server or MS Access, pick companies;
  - copies accounts, groups, items, stock, openings and vouchers every 15 minutes, sending only what changed.
  - Tested in full on the Roopvarsha Access sample: first run about 90 seconds, 7,594 rows; next runs about 3 seconds, 0 changes.
  - The SQL Server reader is written, but NOT yet tested on a real SQL Server Busy.
- Sample data: Roopvarsha's Busy copied into both test shops (Roopvarsha Enterprises and Demo Electricals). Demo Electricals is what the app shows when testing.
- App screens (branch app-screens):
  - **Customers**: owe money / all, search.
  - **Customer card**: dues, age of dues (0–30 / 31–60 / 61–90 / 90+), Call, WhatsApp, Ledger, recent invoices.
  - **Ledger**: running balance, send on WhatsApp as text.
  - **Payment follow-ups**: To call / Promised / Done today. Save how (call, WhatsApp, visit), what happened, promise amount + date, next date and remarks, with history.
  - **Quotations**: list, then S1 customer (from Busy, or a new name + mobile), then one fixed entry box above the keyboard stepping Item → Qty → Rate → Disc %. Rate comes from the customer's last rate, else the last sale, else Busy's item rate. Then save (number Q/2627/0001) and send on WhatsApp.
  - The "Orders" tab is now "Quotes".
  - Screens hide when the person lacks the pack.
  - Checked in a phone-sized preview with sample data; type-check and Android bundle pass.
  - No new APK needed (no new native parts).
- Database change 0007 (waiting for approval):
  - shop users can read their own Busy company row;
  - the shop and person on saved rows come from the sign-in;
  - save_document, last_sale_rate and my_packs.
  - The wall test has new checks for these; run it after approval.

## 6. Open points / notes
- Quotation rates are Busy's list rates incl. tax as typed; GST break-up not shown yet.
- Quotations save in the app only. Pushing them into Busy is a later writing pack, after the in-depth test at JCM.
- The ledger sent on WhatsApp is text (last 15 entries); a PDF comes later.
- Owner home figures are still sample figures (not chosen for the overnight build).
- The Roopvarsha sample shows company code 0001 because its folder isn't named COMP0004.
- The test connection keys exist for "Claude test (RV sample)" (Roopvarsha) and "Sample data (Roopvarsha copy)" (Demo Electricals). Cancel them from the control panel when not needed.

## 7. Build order
1. DONE: planning, data design, look, foundation, sign-in, control panel.
2. DONE (read-only): Windows tool for SQL Server + MS Access. NEXT: test on a real SQL Server Busy.
3. IN PROGRESS: read-only packs (Base customers/ledger, Collections, Sales quotation in app). Next: owner home real figures, red alerts, stock.
4. WhatsApp (Meta) pack per client.
5. In-depth Busy writing test at JCM, then the writing packs (quotation / sales order into Busy).
6. DMS management pack, pilot clients, Play Store app.

## 8. Chat log
| Chat | Dates | What happened |
|---|---|---|
| First planning chat | 17 Dec 2026 | Packs, route B, data design, look and rulebook, sign-in rules. |
| Build chat | 17–18 Dec 2026 | Foundation, sign-in, control panel v1.0–1.5, Busy Link Windows tool, app screens for customers, follow-ups and quotations (overnight, unattended). |

## 9. Packs — checked against the jcm-hq code on 17 Dec 2026
| Pack | Pages / features in HQ today | State at JCM |
|---|---|---|
| Base | Sign-in with PIN, Manage Users with page rights, Dashboard, Customer Card, Stock with groups per person, Task Board + History, bell, phone pop-ups, app lock, Sync status, version notes | Live |
| Collections | Today's Follow-ups, Payment Follow-up, Follow-up Remarks, Paid check, Query hold, group owners, daily staff list + evening summary | Live |
| WhatsApp (Meta) | Own number link, Inbox, Templates, Log, Outbox, automatic transaction messages, reminders with QR, scheduled lists, Autobot, invoice alerts | Live (Autobot in staff mode) |
| Customer portal | OTP sign-in, Invoices, Ledger, PDFs | Live |
| Sales on phone (WRITES) | Create Quotation, Create Sales Order into Busy, range wizard, Scan a list, From WhatsApp, past prices, Busy synced / Pending, office sheet, office printer, Catalogue ↔ Busy, Price Enquiry | Live (Price Enquiry on test) |
| Warehouse and dispatch | Orders, Pending Material, Wait List, Order Log, Warehouse & Devices, TV board | Live |
| Owner control | Red Alerts + Explanations, Purchase Summary, Sales Register, Cash Drawer, Control Centre | Live |
| Accounts and GST | GSTR-2A, Vendor Payments, Email Purchases, Purchase Photo (WRITES), Scheme Reconciliation, brand cash discount | Mixed |
| DMS management | Scheme-ledger billing, real customer in billing details, ledger-only rules | Live at JCM, JCM-only today |
| Nexus assistant | Chat in Hindi / Hinglish / English, look-ups, actions after confirm | Live |
| Leads | Project Leads, Field Leads, Architects, Electricians | Live |
| Stock tools | Items Management, Reorder Planning, Price Update | Test Mode |

Not ready to offer: Customer Care, invoicing into Busy, Sales Return page, Payments page.

## 10. What the code read found (17 Dec 2026)
- Size: about 128 screen files, 126 server files, 45 database set-up files and 30 timed Busy jobs.
- JCM-only values in the code, which must become per-customer settings:

| What | Places | Files |
|---|---|---|
| JCM name and addresses | 168 | 82 |
| Signify scheme | 106 | 21 |
| Nexus / Silver / Cash codes | 99 | 23 |
| Freeganj godown | 43 | 19 |
| Busy database names | 34 | 23 |
| Bank / UPI / GSTIN | 14 | 9 |
| DND / Family groups | 9 | 5 |
| Series codes | 8 | 5 |

- Other findings:
  - No "which customer" column anywhere.
  - All Busy scripts are for SQL Server only.
  - Dues need a 31 March balance, read from Busy Folio1.
  - The WhatsApp templates are JCM's.
  - AI costs money per use.

Claude's view (told 17 Dec): writing into Busy at a client's shop is the biggest risk; the in-depth session at JCM must cover every Busy version the clients run.
