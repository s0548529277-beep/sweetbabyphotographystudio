// Server side of the lead hygiene rules (see lead-hygiene.ts): one automatic mail per person, the reset epoch, and the sweep that
// removes leads who already moved to an order. Everything here is best effort and NEVER throws into a caller: a hygiene problem
// must not lose a lead or block a mail.
import {
  LEADS_RESET_KEY,
  LEAD_NOTICE_LOG_KEY,
  LEADS_SWEEP_LOG_KEY,
  addToClosedIndex,
  appendSweepLog,
  contactKeys,
  emptyClosedIndex,
  inClosedIndex,
  noticeAllowed,
  parseEpoch,
  parseNoticeLog,
  recordNotice,
  type ClosedIndex,
  type SweepLogEntry,
} from "./lead-hygiene";
import { parseIgnoreList } from "./closed-customer";
import { isOwnerTestContact } from "./lead-exclusions";

async function adminDb(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function readSetting(db: any, key: string): Promise<string | null> {
  const { data } = await db.from("app_settings").select("value").eq("key", key).maybeSingle();
  return data?.value ?? null;
}

async function writeSetting(db: any, key: string, value: string): Promise<void> {
  await db.from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() });
}

/** The moment the leads were last reset (ms); 0 = never. Older leads, notices and follow-ups are ignored. */
export async function getLeadsResetEpoch(db?: any): Promise<number> {
  try {
    const d = db ?? (await adminDb());
    return parseEpoch(await readSetting(d, LEADS_RESET_KEY));
  } catch {
    return 0;
  }
}

/** True when an automatic lead mail about this person may go out now (fail-open: a read problem never swallows a lead). */
export async function leadNoticeAllowed(args: { phone?: unknown; email?: unknown; hot?: boolean }, db?: any): Promise<boolean> {
  try {
    const keys = contactKeys(args.phone, args.email);
    if (keys.length === 0) return true;
    const d = db ?? (await adminDb());
    const log = parseNoticeLog(await readSetting(d, LEAD_NOTICE_LOG_KEY));
    return noticeAllowed(log, keys, Date.now(), !!args.hot);
  } catch (e) {
    console.error("[SWEETBABY] lead notice check failed", e);
    return true;
  }
}

/** Call right after an automatic lead mail was really sent. */
export async function recordLeadNotice(args: { phone?: unknown; email?: unknown; hot?: boolean }, db?: any): Promise<void> {
  try {
    const keys = contactKeys(args.phone, args.email);
    if (keys.length === 0) return;
    const d = db ?? (await adminDb());
    const log = parseNoticeLog(await readSetting(d, LEAD_NOTICE_LOG_KEY));
    await writeSetting(d, LEAD_NOTICE_LOG_KEY, JSON.stringify(recordNotice(log, keys, Date.now(), !!args.hot)));
  } catch (e) {
    console.error("[SWEETBABY] lead notice record failed", e);
  }
}

/**
 * Every phone / e-mail that already moved to an order on the site: confirmed or completed studio bookings, bookings with a paid
 * deposit, confirmed / active / returned props orders (or a paid deposit), studio custom orders, and newborn / outdoor
 * package orders that were signed or paid. Plus the manual ignore list (app_settings.visitor_alert_ignore).
 * Read in a handful of queries so the sweep can match hundreds of leads in memory.
 */
export async function loadClosedContactIndex(db?: any): Promise<ClosedIndex> {
  const d = db ?? (await adminDb());
  const index = emptyClosedIndex();
  const add = (rows: any[] | null | undefined) => {
    for (const r of rows ?? []) addToClosedIndex(index, r.contact_phone, r.contact_email);
  };
  const cols = "contact_phone, contact_email";
  const run = async (q: any) => {
    const { data, error } = await q.limit(5000);
    if (error) throw error;
    add(data);
  };
  await run(d.from("bookings").select(cols).or("status.in.(confirmed,completed),deposit_status.eq.paid"));
  await run(d.from("orders").select(cols).or("status.in.(confirmed,active,returned),deposit_status.eq.paid"));
  await run(d.from("studio_custom_orders").select(cols));
  for (const t of ["newborn_package_orders", "outdoor_package_orders"]) {
    await run(d.from(t).select(cols).or("contract_confirmed_at.not.is.null,amount_paid.gt.0"));
  }
  try {
    const ign = parseIgnoreList(await readSetting(d, "visitor_alert_ignore"));
    for (const p of ign.phones) index.phones.add(p.length >= 9 ? p.slice(-9) : p);
    for (const e of ign.emails) index.emails.add(e);
  } catch {
    /* no ignore list */
  }
  return index;
}

export type SweepResult = { checked: number; removed: number; funnelRemoved: number; error?: string };

/**
 * Removes (inquiry_leads, funnel_leads) the leads that already moved to an order on the site. Each removed lead is written to
 * app_settings.leads_sweep_log (newest 200) so nothing disappears without a trace. The owner's own test contacts are not leads and
 * are removed too. Runs from the scheduler; limited per run so it stays cheap.
 */
export async function sweepClosedLeads(opts: { max?: number } = {}, db?: any): Promise<SweepResult> {
  const result: SweepResult = { checked: 0, removed: 0, funnelRemoved: 0 };
  try {
    const d = db ?? (await adminDb());
    const index = await loadClosedContactIndex(d);
    const removedLog: SweepLogEntry[] = [];
    const now = Date.now();

    const { data: leads } = await d
      .from("inquiry_leads")
      .select("id, name, phone, email, source, status")
      .order("updated_at", { ascending: false })
      .limit(1000);
    const closedIds: string[] = [];
    for (const l of (leads ?? []) as any[]) {
      result.checked++;
      const owner = isOwnerTestContact({ name: l.name, phone: l.phone, email: l.email });
      if (!owner && !inClosedIndex(index, l.phone, l.email)) continue;
      closedIds.push(l.id);
      removedLog.push({ t: now, name: l.name ?? null, phone: l.phone ?? null, email: l.email ?? null, source: l.source ?? null, status: l.status ?? null, reason: owner ? "בעלת האתר" : "הזמנה באתר" });
      if (closedIds.length >= (opts.max ?? 200)) break;
    }
    if (closedIds.length) {
      const { error } = await d.from("inquiry_leads").delete().in("id", closedIds);
      if (error) throw error;
      result.removed = closedIds.length;
    }

    const { data: fl } = await d.from("funnel_leads").select("id, name, phone, email, funnel, status").limit(1000);
    const funnelIds: string[] = [];
    for (const l of (fl ?? []) as any[]) {
      const owner = isOwnerTestContact({ name: l.name, phone: l.phone, email: l.email });
      if (!owner && !inClosedIndex(index, l.phone, l.email)) continue;
      funnelIds.push(l.id);
      removedLog.push({ t: now, name: l.name ?? null, phone: l.phone ?? null, email: l.email ?? null, source: `funnel:${l.funnel}`, status: l.status ?? null, reason: owner ? "בעלת האתר" : "הזמנה באתר" });
    }
    if (funnelIds.length) {
      const { error } = await d.from("funnel_leads").delete().in("id", funnelIds);
      if (error) throw error;
      result.funnelRemoved = funnelIds.length;
    }

    if (removedLog.length) {
      const prev = await readSetting(d, LEADS_SWEEP_LOG_KEY);
      await writeSetting(d, LEADS_SWEEP_LOG_KEY, JSON.stringify(appendSweepLog(prev, removedLog)));
    }
  } catch (e: any) {
    console.error("[SWEETBABY] lead sweep failed", e);
    result.error = String(e?.message ?? e).slice(0, 160);
  }
  return result;
}
