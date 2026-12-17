# Busy client app — project file

Last updated: 2026-12-17, 11:50 PM (first chat — planning, code read, data design, look + rulebook + first screens; nothing built in code).
Working name only. The product name is not decided.

## 1. Waiting on Shishir
- Confirm the new Supabase project (cost, Mumbai region) before Claude creates it.
- (done) Look at Round 6 on the canvas: Q1/Q2 his own control panel (clients list, one client), R1 Quotation, R2 Orders, R3 Red alerts, and the Hindi row of all Round 5 screens. Canvas: https://claude.ai/artifact/VZ6rnD2DdyJHPa4QHtq4km
- Before the foundation is built: which accounts (GitHub, Supabase, Vercel) and what repo / project names to use. Claude asks this as pop-ups first.
- Parked by him until the product is solid: details of the clients who asked, one client's MS Access backup, product name, pricing, JCM's own move onto the app.

## 2. What it is
A paid MOBILE-ONLY app for other Busy users — owners, admins, staff — to run their Busy with better tools and add-ons. Made from JCM HQ's code and experience. Connects to the client's Busy (SQL Server first, MS Access after). Every feature is a pack.

Why: a few clients saw how JCM runs on Busy + JCM HQ and asked for the same.

## 3. Decided on 17 Dec 2026
- Build route B: ONE app for all customers, made from HQ's code. Not a copy per client.
- NEW data design, because each client's data safety must be top quality (see data-design.md in this folder). Shape: option C — one shared database where the database itself walls off each client; an own-database option later as a paid choice.
- First release INCLUDES the packs that write into Busy (Claude had advised read-only first).
- COMPLETELY SEPARATE product from the SaaS ERP. The ERP keeps both its Busy links (migration tool + paid push-to-Busy/Tally pack for DMS).
- Nexus / Silver style scheme ledgers become a "DMS management" pack.
- Architecture solid from day 1; control panel grows with customers.
- Busy link = one Windows tool: client first selects SQL Server or MS Access. SQL Server first, MS Access after.
- A full in-depth session at JCM will test invoice and purchase entries into Busy.
- Meta WhatsApp is its own pack.
- Clients run a mix of SQL Server and MS Access Busy.
- The three outside scripts: COLLECTED on 17 Dec (sync.js, sync-dues-final.js from JCM-Server, read-only, .env never opened; sync-orders.js from jcm-orders). No secrets inside.

### Who gets what (17 Dec 2026)
- Packs are allotted to the client's OWNER by Shishir, as per the plan the client picks.
- The owner then gives each pack to staff, or keeps it for himself only. The owner does NOT switch packs on/off for the shop; to get more packs he asks to upgrade.

### Sign-in (17 Dec 2026)
- The owner creates each user with a mobile number and a starting PIN.
- First time on a phone: mobile number + starting PIN (works once), then the person sets their own PIN (fingerprint optional).
- Forgot PIN: the person requests a reset from the sign-in screen; the owner sees "X asked for a new PIN" and gives a new starting PIN; the person then sets their own again.
- Every day after that: PIN dots + keypad, or fingerprint.

### Design decisions (17 Dec 2026)
- Mobile only, always. Different home screen per role. English + Hindi. Placeholder name for now. Designed from scratch, no outside references.
- Rounds 1–3 (A–I) rejected ("looked like a report", "dull", "AI looking"). Shishir asked to completely copy Saarthi Elite's design language.
- Round 4 = Saarthi language: CHOSEN. Floating teal bottom bar. Same colours as Saarthi (teal #0B4A43 + orange); maybe own accent later once named.
- Orange: white text never on bright orange #E0801F. Tiles/buttons with white text use deep orange #B85A0C. Bright orange for bars, dots, icons. Small orange labels on teal use #F5B26B.
- Design rulebook draft 1 LOCKED (Shishir: "Yes, lock it"): 16 colours, 8 type sizes, 12 rules, parts. Fonts Inter + Mukta.
- Round 5 screens: Sign-in, Customer Card, Follow-ups, Team and packs — all four marked right by Shishir. Customer Card main (deep orange) button = Call.
- L2 First sign-in, L3 Set own PIN, P Add a user and the new Team and packs (packs in plan → who uses it, PIN-request strip): all approved by Shishir.
- Starting PIN is made up by the app (owner never types it).
- J Owner home and K Staff home marked final.
- Round 6 drawn: control panel (dark bar: Clients · Plans · Alerts · Me; only Shishir switches packs and "writing into Busy" per client; he makes the owner's starting PIN), Quotation, Orders, Red alerts, and Hindi copies of all Round 5 screens. Hindi rule added to the rulebook: no letter spacing on Hindi capital labels.
- Round 6: control panel and red alerts approved; Hindi row approved.
- Quotation / sales order entry (Round 7, S1–S5) APPROVED: party, date, voucher no. first; then one fixed entry box pinned above the keyboard stepping Item → Qty → Rate (auto from Busy, editable) → Disc %, keyboard switches letters/numbers without closing, Add line returns to Item; same screen for quotation and sales order.

### Foundation decisions (17 Dec 2026, late)
- App built LIKE SAARTHI ELITE: React Native (Expo), Android. HQ's screens are rewritten; HQ's business logic is reused where it is plain JavaScript.
- Database: for now inside the existing PAID Supabase account (JCM's org), as its own new project; move to its own account later. Claude's view (told): fine for building and testing; it must be its own project (never inside JCM's CRM / Busy projects), in Mumbai, and moved to its own account before the first paying client.
- Code: new private repo on shishirmittal, working name busy-client-app.

## 4. Packs — checked against the jcm-hq code on 17 Dec 2026
| Pack | Pages / features in HQ today | State at JCM |
|---|---|---|
| Base | Sign-in with PIN, Manage Users with page rights, Dashboard, Customer Card, Stock with groups per person, Task Board + History, bell, phone pop-ups, app lock, Sync status, version notes | Live |
| Collections | Today's Follow-ups, Payment Follow-up, Follow-up Remarks, Paid check, Query hold, group owners, daily staff list + evening summary | Live |
| WhatsApp (Meta) | Own number link, Inbox, Templates, Log, Outbox, automatic transaction messages, reminders with QR, scheduled lists, Autobot, invoice alerts | Live (Autobot in staff mode) |
| Customer portal | invoice.jcmretails.com: OTP sign-in, Invoices, Ledger, PDFs | Live |
| Sales on phone (WRITES) | Create Quotation, Create Sales Order into Busy, range wizard, Scan a list, From WhatsApp, past prices, Busy synced / Pending, office sheet, office printer, Catalogue ↔ Busy, Price Enquiry | Live (Price Enquiry on test) |
| Warehouse and dispatch | Orders, Pending Material, Wait List, Order Log, Warehouse & Devices, TV board | Live |
| Owner control | Red Alerts + Explanations, Purchase Summary, Sales Register, Cash Drawer, Control Centre | Live |
| Accounts and GST | GSTR-2A, Vendor Payments, Email Purchases, Purchase Photo (WRITES), Scheme Reconciliation, brand cash discount | Mixed |
| DMS management | Scheme-ledger billing, real customer in billing details, ledger-only rules | Live at JCM, JCM-only today |
| Nexus assistant | Chat in Hindi / Hinglish / English, look-ups, actions after confirm | Live |
| Leads | Project Leads, Field Leads, Architects, Electricians | Live |
| Stock tools | Items Management, Reorder Planning, Price Update | Test Mode |

Not ready to offer: Customer Care, invoicing into Busy, Sales Return page, Payments page.

## 5. What the code read found (17 Dec 2026)
About 128 screen files, 126 server files, 45 database set-up files, 30 timed Busy jobs. JCM-only values in the code (must become per-customer settings): JCM name/addresses 168 places / 82 files; Signify scheme 106 / 21; Nexus/Silver/Cash codes 99 / 23; Freeganj godown 43 / 19; Busy database names 34 / 23; bank/UPI/GSTIN 14 / 9; DND/Family groups 9 / 5; series codes 8 / 5. No "which customer" column anywhere; all Busy scripts SQL Server only; dues need a 31 March balance (read from Busy Folio1); WhatsApp templates are JCM's; AI costs per use.

## 6. Safety rules for writing into a client's Busy — DECIDED 17 Dec
Kept: own voucher series; vouchers only (never masters); full log of every entry; stop on Busy update; client's written consent.
Not kept: test company first at every client; dry run on the client's real company. Claude's view (told): the in-depth session at JCM must cover every Busy version the clients run.

## 7. Claude's view, told to Shishir
- "Almost ready" is true for features, not for selling to many customers. The many-customer base, the Windows tool and the settings replacing JCM's rules are the real work.
- Writing into Busy at a client's shop is the biggest risk.

## 8. Build order
0. DONE: code read, pack list, JCM-only list.
1. DONE: outside scripts collected; data design agreed (data-design.md).
1b. DONE: look chosen, rulebook locked, first screens (sign-in, Customer Card, follow-ups, team and packs) approved. NEXT: his look at Round 6; then the rest of the pack screens as needed, then step 2.
2. Turn the data design into a detailed table list (include: owner-created users, starting PIN used once, own PIN, PIN reset requests, packs per plan per client, pack access per user). Foundation: new repo and database, sign-in, control panel — ask accounts and names first.
3. Windows tool for SQL Server.
4. Read-only packs: Base, Collections, Customer portal, Owner control.
5. WhatsApp (Meta) pack per client.
6. In-depth Busy writing test at JCM, then writing packs.
7. MS Access, DMS management pack, pilot clients, Play Store app.

Live JCM HQ keeps running as it is. Nothing in it changes for this project.

## 9. Chat log
| Chat | Dates | What happened |
|---|---|---|
| First planning chat (not numbered) | 17 Dec 2026 | Packs listed, route B, writing included, separate from ERP. Code read. 5 of 7 safety rules. 3 outside scripts collected. Data design option C agreed. Design: 4 rounds of looks; Saarthi Elite language chosen; rulebook locked; sign-in, Customer Card, follow-ups, team and packs approved; sign-in and pack rules decided; first sign-in, set PIN and add user screens drawn. Nothing built in code. |
