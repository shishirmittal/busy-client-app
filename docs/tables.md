# Busy client app — table list (plain words)

Draft 1 · 18 Dec 2026 · for Shishir's yes before anything is created.
Built on data-design.md (option C: one shared database, every client walled off by the database itself).

Rule for every table in Part B and C: each row carries the client it belongs to, and the database refuses to show it to anyone from another client — even if the app has a mistake. A test on every release tries to read Client B as Client A and blocks the release if it works.

## Part A — Control room (only Shishir and people he names)

| Table | What it holds |
|---|---|
| clients | Each shop: name, city, GSTIN, status (trial / active / paused / ended), trial end, renewal date |
| plans | The plans you sell (Starter, Pro…): price, user limit, which packs come with it |
| client_packs | The packs a client actually has (from the plan + any extra you add), with on/off — only you change this |
| client_busy_companies | Each Busy company of a client: SQL Server or MS Access, company code, which financial-year database, Busy version seen last |
| tool_installs | Each Windows tool install: its own key (stored scrambled), which client, which PC, last seen, cancelled or not |
| write_permission | Per client: writing into Busy on/off, voucher series to use, consent signed (date, who), paused because Busy updated |
| control_staff | You and anyone you name to help run the control panel |
| control_log | Everything done from the control panel: who, when, what changed (kept 3 years) |

## Part B — Each client's room: people and access

| Table | What it holds |
|---|---|
| users | Name, mobile, role (owner or staff), active or not, user limit checked against the plan |
| user_pins | The person's own PIN (scrambled, never readable), whether a starting PIN is still waiting to be used, failed tries |
| starting_pins | A starting PIN the app made up: used once, ends after 48 hours, who made it (owner, or you for an owner) |
| pin_requests | "Forgot PIN" requests: who asked, when, done by whom |
| devices | Phones a person signed in on, fingerprint on/off, last seen — owner can sign a phone out |
| pack_access | Which of the client's packs each user may use (owner gives or keeps for himself) |
| client_settings | Shop name, address, bank, UPI, godowns, voucher series, scheme ledgers (DMS pack), WhatsApp number, language default — everything that was hard-coded for JCM |
| activity_log | Every action a user takes that changes something (kept 3 years) |

## Part C — Each client's room: Busy copy and app work

Busy copy (written only by that client's Windows tool):

| Table | What it holds |
|---|---|
| busy_accounts | Parties and ledgers: name, group, mobile, GSTIN, address, route |
| busy_groups | Account groups and item groups (the tree) |
| busy_items | Items: name, code, alias, unit, group, MRP, sale price, GST |
| busy_stock | Stock per item per godown |
| busy_vouchers | Every voucher head: type, series, number, date, party, amount, who made it |
| busy_voucher_lines | Item lines of each voucher |
| busy_ledger | Ledger postings (for dues, ageing, statements) |
| busy_openings | Opening balances read from Busy by the tool (no hand-loading) |
| sync_runs | Each tool run: what came in, how long, errors |

App work:

| Table | What it holds |
|---|---|
| documents | Quotations and sales orders made in the app (party, date, number, status, Busy number once written) |
| document_lines | Their lines: item, qty, rate (from Busy, changed or not), discount |
| busy_write_queue | Everything waiting to go into Busy, in order, one at a time |
| busy_write_log | Full log of every entry written: who, when, exactly what was sent, Busy's voucher number — so any entry can be traced and removed |
| followups | Calls and outcomes, promises, next date (Collections pack) |
| tasks | Task board (Base pack) |
| alerts | Red alerts and their answers (Owner control pack) |
| whatsapp_messages | Sent and received messages (WhatsApp pack) |

Later packs add their own tables in Part C, always with the same client wall.

## Rules the database itself enforces
1. A user only ever sees rows of their own client.
2. A user only reaches a pack's tables if: the client has the pack (A) + the owner gave it to them (B).
3. Only the Windows tool's key can write Busy copy tables, and only for its own client.
4. Nothing is written into Busy unless write_permission is on, consent is signed, and Busy's version hasn't changed since it was checked.
5. PINs are never stored readable; nobody (not even you) can see a person's own PIN.
