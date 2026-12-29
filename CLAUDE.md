# Busy client app — standing brief

Read docs/project.md and docs/tables.md first.

## Owner
Shishir (J.C. Mittal & Sons, Ratlam) is not a developer. Plain language, one step at a time. Discuss every change first with options and Claude's view; build only after he agrees. Ask questions as multiple-choice pop-ups.

## Hard rules
- Every client's data is walled off by the database itself (row-level security on a client id). Never rely on the app alone to hide another client's rows. Every release runs the "Client A reads Client B" test and must fail to read.
- Three locks per feature, checked on the server: client has the pack → owner gave it to the user → user signed in.
- PINs are stored scrambled only. Starting PINs are made up by the app, work once, expire in 48 h.
- Writing into Busy: only the app's own voucher series, vouchers only (never masters), full log, pause when Busy's version changes, client consent on file.
- No voucher without its masters in Busy (Shishir, 29 Dec 2026): every line of a quotation, invoice or purchase must be a Busy item, and a purchase needs a Busy supplier. Locked in the database (0021_only_busy_masters.sql). Only a customer name may be typed: the bill goes on the cash / UPI / card account with the name in billing details.
- Items with tags (Shishir, 29 Dec 2026): decided item by item the way Busy keeps them (the item has rows in busy_pieces), never by pack or a shop setting. On an invoice such an item needs its tag, scanned or typed, one tag = one piece; every other item is billed by name / alias / code. Locked in finish_document (0022_items_with_tags.sql).
- This product is separate from JCM HQ and from the SaaS ERP. Never change JCM HQ's repos, Supabase projects or JCM-Server for this product.
- Database: its own Supabase project (Mumbai) in the existing paid account for now; to move to its own account before the first paying client.
- App: React Native (Expo), Android only, mobile only. Design follows the locked rulebook on the design canvas (Saarthi Elite language: teal #0B4A43, deep orange #B85A0C for buttons with white text, bright orange #E0801F never behind text; Inter + Mukta; floating teal bar).
- Teal top: ONE height on every page (Shishir, 26 Dec 2026, option B) = `Header` in app/src/blocks.tsx: title plus one line (search, tabs, main amount or short text). Never add height to it or draw another teal block under it; anything more goes below. It stays fixed while the page scrolls (`PageScroll top={...}`).
- Changing a tab is instant with the last seen data (`lastSeen` / `keeper` in shop.ts); only a page opened inside a tab slides (`PageStack` in nav.tsx). Every busy_ table read must filter by company_id.
- Bottom tabs (Shishir, 29 Dec 2026): Home · Create · Follow-ups · View · More; every tab but Home opens a slide-up card. A new "make" page goes in Create, a new "look up" page in View, never a new tab. Saved documents = one Saved bills page with tabs.
- Entry screens (quotation / sales order): one fixed entry box pinned above the keyboard, stepping Item → Qty → Rate → Disc %, keyboard never closes between steps.
- No secrets in the repo. Never commit .env files.
