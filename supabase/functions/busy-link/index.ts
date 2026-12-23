// busy-link — the only door for the Windows tool (Busy Link).
// Every call carries the PC's connection key. The key decides the client; the tool can never name a client itself.
// Only whitelisted tables and columns are written; client_id and company_id are always set here.
import { createClient } from "npm:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

const MASTER: Record<string, { table: string; key: string[]; cols: string[] }> = {
  groups: { table: "busy_groups", key: ["kind", "code"], cols: ["code", "kind", "name", "parent_code"] },
  accounts: { table: "busy_accounts", key: ["code"], cols: ["code", "name", "group_code", "group_name", "mobile", "whatsapp", "gstin", "address", "station", "route", "retired"] },
  items: { table: "busy_items", key: ["code"], cols: ["code", "name", "print_name", "alias", "unit", "group_code", "mrp", "sale_rate", "purchase_rate", "gst_rate", "hsn", "retired"] },
  stock: { table: "busy_stock", key: ["item_code", "godown_code"], cols: ["item_code", "godown_code", "qty"] },
  openings: { table: "busy_openings", key: ["fy", "account_code"], cols: ["fy", "account_code", "balance"] },
  pieces: { table: "busy_pieces", key: ["bcn"], cols: ["bcn", "item_code", "godown_code", "p1", "p2", "p3", "tag_price", "cost", "qty", "in_date", "in_type", "in_party", "sold_date", "sold_rate", "sold_party", "sold_count", "last_date"] },
};
const VCH_COLS = ["vch_code", "vch_type", "series", "vch_no", "vch_date", "party_code", "amount", "made_by", "billing", "cancelled"];
const LINE_COLS = ["line_no", "item_code", "qty", "unit", "rate", "discount_pct", "amount", "tax_amount"];
const LEDGER_COLS = ["line_no", "account_code", "vch_date", "vch_type", "vch_no", "debit", "credit"];
const pick = (o: Record<string, unknown>, cols: string[]) => Object.fromEntries(cols.filter((c) => c in o).map((c) => [c, o[c]]));
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function must(p: PromiseLike<{ error: { message: string } | null }>) {
  const { error } = await p; if (error) throw new Error(error.message);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, why: "post_only" }, 405);
  let b: Record<string, any>;
  try { b = await req.json(); } catch { return json({ ok: false, why: "bad_json" }, 400); }
  const { data: k, error: ke } = await admin.rpc("link_check_key", { p_key: String(b.key || ""), p_pc: b.pc ?? null, p_version: b.version ?? null });
  if (ke) return json({ ok: false, why: "server", detail: ke.message }, 500);
  if (!k.ok) return json(k, 403);
  const client_id: string = k.client_id; const install_id: string = k.install_id;

  // a company id the tool sends must belong to this key's client
  async function company(id: string) {
    const { data } = await admin.from("client_busy_companies").select("id, fy").eq("id", id).eq("client_id", client_id).maybeSingle();
    if (!data) throw new Error("company_not_yours");
    return data as { id: string; fy: string };
  }

  try {
    switch (b.action) {
      case "hello":
        return json({ ok: true, client: k.client });

      // the shop's plan and every pack, for the Busy Link window
      case "plan": {
        const { data, error } = await admin.rpc("link_plan", { p_client: client_id });
        if (error) throw new Error(error.message);
        return json(data);
      }

      case "request_pack": {
        const { data, error } = await admin.rpc("link_request_pack", { p_client: client_id, p_pack: String(b.pack || ""), p_by: b.by ? String(b.by).slice(0, 80) : null });
        if (error) throw new Error(error.message);
        return json(data);
      }

      case "company": {
        const engine = b.engine === "access" ? "access" : "sqlserver";
        const row = { client_id, engine, company_code: String(b.code || "").slice(0, 40), company_name: b.name ? String(b.name).slice(0, 120) : null,
          fy: b.fy ? String(b.fy).slice(0, 9) : null, fy_database: b.fy_database ? String(b.fy_database).slice(0, 80) : null,
          busy_version_seen: b.busy_version ? String(b.busy_version).slice(0, 40) : null, install_id };
        if (!row.company_code) return json({ ok: false, why: "code_needed" }, 400);
        const { data, error } = await admin.from("client_busy_companies").upsert(row, { onConflict: "client_id,engine,company_code" }).select("id").single();
        if (error) throw new Error(error.message);
        return json({ ok: true, company_id: data.id });
      }

      case "start": {
        const c = await company(b.company_id);
        const { data, error } = await admin.from("sync_runs").insert({ client_id, install_id, company_id: c.id }).select("id").single();
        if (error) throw new Error(error.message);
        return json({ ok: true, run_id: data.id });
      }

      case "masters": {
        const c = await company(b.company_id); const m = MASTER[b.table];
        if (!m) return json({ ok: false, why: "bad_table" }, 400);
        const rows = (Array.isArray(b.rows) ? b.rows : []).map((r: any) => ({ ...pick(r, m.cols), client_id, company_id: c.id, ...(["busy_accounts", "busy_items", "busy_stock", "busy_pieces"].includes(m.table) ? { synced_at: new Date().toISOString() } : {}) }));
        for (const part of chunks(rows, 500)) await must(admin.from(m.table).upsert(part, { onConflict: ["client_id", "company_id", ...m.key].join(",") }));
        // rows gone from Busy: each entry is an object with the key columns
        for (const g of (Array.isArray(b.gone) ? b.gone : [])) {
          let q = admin.from(m.table).delete().eq("client_id", client_id).eq("company_id", c.id);
          for (const kc of m.key) q = q.eq(kc, g[kc]);
          await must(q);
        }
        return json({ ok: true, rows: rows.length });
      }

      case "vouchers": {
        // whole vouchers at a time: header + lines + ledger rows; lines/ledger of these vouchers are replaced
        const c = await company(b.company_id); const fy = String(b.fy || c.fy || "");
        if (!fy) return json({ ok: false, why: "fy_needed" }, 400);
        const vs = Array.isArray(b.vouchers) ? b.vouchers : [];
        const codes = vs.map((v: any) => Number(v.vch_code)).filter(Number.isFinite);
        const gone = (Array.isArray(b.gone) ? b.gone : []).map(Number).filter(Number.isFinite);
        const base = { client_id, company_id: c.id, fy };
        for (const part of chunks([...codes, ...gone], 400)) {
          await must(admin.from("busy_voucher_lines").delete().match(base).in("vch_code", part));
          await must(admin.from("busy_ledger").delete().match(base).in("vch_code", part));
        }
        for (const part of chunks(gone, 400)) await must(admin.from("busy_vouchers").delete().match(base).in("vch_code", part));
        const now = new Date().toISOString();
        const heads = vs.map((v: any) => ({ ...pick(v, VCH_COLS), ...base, synced_at: now }));
        const lines = vs.flatMap((v: any) => (v.lines || []).map((l: any) => ({ ...pick(l, LINE_COLS), ...base, vch_code: v.vch_code })));
        const ledger = vs.flatMap((v: any) => (v.ledger || []).map((l: any) => ({ ...pick(l, LEDGER_COLS), ...base, vch_code: v.vch_code })));
        for (const part of chunks(heads, 500)) await must(admin.from("busy_vouchers").upsert(part, { onConflict: "client_id,company_id,fy,vch_code" }));
        for (const part of chunks(lines, 1000)) await must(admin.from("busy_voucher_lines").insert(part));
        for (const part of chunks(ledger, 1000)) await must(admin.from("busy_ledger").insert(part));
        return json({ ok: true, vouchers: heads.length, lines: lines.length, ledger: ledger.length, removed: gone.length });
      }

      case "end": {
        const c = await company(b.company_id);
        await must(admin.from("sync_runs").update({ finished_at: new Date().toISOString(), ok: !!b.ok, rows_in: Number(b.rows_in) || 0,
          error: b.error ? String(b.error).slice(0, 500) : null, details: b.details ?? null }).eq("id", b.run_id).eq("client_id", client_id));
        if (b.ok) await must(admin.from("client_busy_companies").update({ last_sync: new Date().toISOString() }).eq("id", c.id));
        await must(admin.from("tool_installs").update({ last_error: b.ok ? null : String(b.error || "failed").slice(0, 500) }).eq("id", install_id));
        return json({ ok: true });
      }

      // Print queue: the oldest waiting job of this shop (receipt or labels). Marked "printing" so only one PC takes it.
      case "print_next": {
        const kinds = Array.isArray(b.kinds) && b.kinds.length ? b.kinds.map(String) : ["receipt", "labels"];
        // a job stuck in "printing" for 5 minutes (PC closed mid-print) is offered again
        await must(admin.from("print_jobs").update({ status: "queued" }).eq("client_id", client_id).eq("status", "printing")
          .lt("picked_at", new Date(Date.now() - 5 * 60000).toISOString()));
        const { data: jobs, error } = await admin.from("print_jobs").select("id, kind, payload, document_id, created_at")
          .eq("client_id", client_id).eq("status", "queued").in("kind", kinds)
          .gt("created_at", new Date(Date.now() - 24 * 3600000).toISOString()).order("id").limit(1);
        if (error) throw new Error(error.message);
        const job = jobs?.[0];
        if (!job) return json({ ok: true, job: null });
        const { data: got } = await admin.from("print_jobs").update({ status: "printing", picked_at: new Date().toISOString() })
          .eq("id", job.id).eq("status", "queued").select("id");
        if (!got?.length) return json({ ok: true, job: null });
        return json({ ok: true, job });
      }

      case "print_done": {
        const ok = !!b.ok;
        await must(admin.from("print_jobs").update({ status: ok ? "done" : "failed", error: ok ? null : String(b.error || "failed").slice(0, 300),
          done_at: new Date().toISOString() }).eq("id", Number(b.job_id)).eq("client_id", client_id));
        return json({ ok: true });
      }

      // Busy Link recorder: what Busy changed in its tables while one voucher was saved.
      case "recording": {
        const c = b.company_id ? await company(b.company_id) : null;
        const tables = b.tables ?? [];
        if (JSON.stringify(tables).length > 8_000_000) return json({ ok: false, why: "too_big" }, 413);
        const { data, error } = await admin.from("voucher_recordings").insert({ client_id, company_id: c?.id ?? null,
          label: String(b.label || "recording").slice(0, 80), pc: b.pc ? String(b.pc).slice(0, 80) : null,
          started_at: b.started_at ?? null, stopped_at: b.stopped_at ?? null, summary: b.summary ?? null, tables }).select("id").single();
        if (error) throw new Error(error.message);
        return json({ ok: true, id: data.id });
      }

      // ---- Writing app bills into Busy. The next bill of THIS company that is waiting, with what the tool needs to write it. ----
      case "write_next": {
        const c = await company(b.company_id);
        const { data: wp } = await admin.from("write_permission").select("writing_on, paused_reason, voucher_series, consent_signed_on").eq("client_id", client_id).maybeSingle();
        if (!wp?.writing_on || wp.paused_reason || !wp.consent_signed_on) return json({ ok: true, off: true });
        const { data: co } = await admin.from("client_busy_companies").select("engine, busy_version_seen, busy_version_checked").eq("id", c.id).single();
        if (co?.engine !== "access") return json({ ok: true, off: true });
        // Busy was updated since its version was checked: stop and wait for a person
        if (co.busy_version_checked && co.busy_version_seen && co.busy_version_checked !== co.busy_version_seen) {
          await must(admin.from("write_permission").update({ paused_reason: `Busy changed from version ${co.busy_version_checked} to ${co.busy_version_seen}. Writing is paused until it is checked.` }).eq("client_id", client_id));
          return json({ ok: true, off: true });
        }
        // a bill picked up 3 minutes ago and never answered (PC closed) is offered again; the tool asks Busy first whether it is already there
        await must(admin.from("busy_write_queue").update({ status: "queued" }).eq("client_id", client_id).eq("status", "sending").lt("picked_at", new Date(Date.now() - 3 * 60000).toISOString()));
        const { data: q, error } = await admin.from("busy_write_queue").select("id, document_id, tries").eq("client_id", client_id).eq("status", "queued").order("id").limit(10);
        if (error) throw new Error(error.message);
        for (const row of q ?? []) {
          const { data: doc } = await admin.from("documents").select("id, kind, app_no, doc_date, party_code, party_name, party_mobile, pay_mode, total, made_by, status, company_id, supplier_bill_no, supplier_bill_date")
            .eq("id", row.document_id).eq("client_id", client_id).maybeSingle();
          if (!doc || doc.company_id !== c.id || !["invoice", "purchase"].includes(doc.kind) || doc.status !== "queued") continue;   // another company's bill: left alone
          if ((row.tries ?? 0) >= 5) { await must(admin.from("busy_write_queue").update({ status: "failed", error: "Tried 5 times." }).eq("id", row.id)); continue; }
          const { data: got } = await admin.from("busy_write_queue").update({ status: "sending", picked_at: new Date().toISOString(), tries: (row.tries ?? 0) + 1 }).eq("id", row.id).eq("status", "queued").select("id");
          if (!got?.length) continue;
          const { data: lines } = await admin.from("document_lines").select("line_no, item_code, item_name, qty, rate, discount_pct, bcn, p1, p2, p3, tag_price").eq("document_id", doc.id).eq("client_id", client_id).order("line_no");
          const { data: sec } = await admin.from("tool_secrets").select("value").eq("key", "busy_access_password").maybeSingle();
          return json({ ok: true, job: { queue_id: row.id, doc, lines: lines ?? [], settings: wp.voucher_series ?? {}, secret: sec?.value ?? "" } });
        }
        return json({ ok: true, job: null });
      }

      case "write_done": {
        const { data: row } = await admin.from("busy_write_queue").select("id, document_id, status").eq("id", Number(b.queue_id)).eq("client_id", client_id).maybeSingle();
        if (!row) return json({ ok: false, why: "no_such_job" }, 404);
        const { data: doc } = await admin.from("documents").select("id, made_by, app_no, kind, party_name, supplier_bill_no").eq("id", row.document_id).eq("client_id", client_id).single();
        const ok = !!b.ok, now = new Date().toISOString();
        const err = ok ? null : String(b.error || "failed").slice(0, 400);
        await must(admin.from("busy_write_queue").update({ status: ok ? "done" : "failed", done_at: now, error: err }).eq("id", row.id));
        await must(admin.from("documents").update(ok ? { status: "in_busy", busy_vch_no: String(b.vch_no || "").slice(0, 40), busy_total: Number(b.total) || null, busy_error: null, updated_at: now }
          : { busy_error: err, updated_at: now }).eq("id", doc!.id).eq("client_id", client_id));
        await must(admin.from("busy_write_log").insert({ client_id, queue_id: row.id, user_id: doc!.made_by, sent: { app_no: doc!.app_no, pc: b.pc ?? null, total: b.total ?? null, exact: b.exact ?? null, error: err },
          busy_vch_code: ok ? Number(b.vch_code) || null : null, busy_vch_no: ok ? String(b.vch_no || "") : null, result: ok ? "written" : "failed" }));
        // a purchase: Busy has numbered every piece. Its tags wait (held) until staff print all waiting tags together.
        const tags = Array.isArray(b.tags) ? b.tags.slice(0, 3000) : [];
        if (ok && doc!.kind === "purchase" && tags.length) {
          const { data: had } = await admin.from("print_jobs").select("id").eq("client_id", client_id).eq("document_id", doc!.id).eq("kind", "labels").eq("payload->>busy", "true").limit(1);
          if (!had?.length) {
            const { data: st } = await admin.from("client_settings").select("shop_name").eq("client_id", client_id).maybeSingle();
            const cut = (v: unknown, n: number) => (v == null ? null : String(v).slice(0, n));
            const labels = [{ sep: true, title: "NEXT BILL", line1: String(b.vch_no || ""), line2: String(doc!.party_name || ""), line3: `Bill ${doc!.supplier_bill_no ?? ""} - ${tags.length} tags` },
              ...tags.map((t: Record<string, unknown>) => ({ bcn: cut(t.bcn, 40), name: cut(t.name, 60), p1: cut(t.p1, 40), p2: cut(t.p2, 40), p3: cut(t.p3, 40), price: Number(t.price) || null, count: 1 }))];
            await must(admin.from("print_jobs").insert({ client_id, document_id: doc!.id, kind: "labels", status: "held", made_by: doc!.made_by,
              payload: { busy: true, shop: st?.shop_name ?? "", vch_no: String(b.vch_no || ""), tags: tags.length, labels } }));
          }
        }
        return json({ ok: true });
      }

      case "error": {
        await must(admin.from("tool_installs").update({ last_error: String(b.error || "").slice(0, 500) }).eq("id", install_id));
        return json({ ok: true });
      }
    }
    return json({ ok: false, why: "bad_action" }, 400);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json({ ok: false, why: msg === "company_not_yours" ? msg : "server", detail: msg }, msg === "company_not_yours" ? 403 : 500);
  }
});
