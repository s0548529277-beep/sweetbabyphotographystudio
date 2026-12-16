// Mails the owner ONE message when a push of a newborn order to the photographer site failed for good (see sync-watchdog.ts).
// The database function sync_push_watchdog (every 10 minutes) retries a failed push up to three times and then marks the log row
// 'gave_up'; this job (every 15 minutes, with the other scheduler jobs) mails the rows not reported yet and marks them alerted.
// Never around Shabbat (isQuietForMail): the rows stay unreported and the first run after the quiet stretch mails them.
import { isQuietForMail } from "@/lib/mail-quiet-hours";
import { hebrewDate } from "@/lib/hebrew-date";
import { renderSyncAlertHtml, syncAlertSubject, type SyncFailureRow } from "@/lib/sync-watchdog";

const TO = "m0548529277@gmail.com";

export async function runSyncWatchdogAlert(): Promise<Record<string, unknown>> {
  if (isQuietForMail()) return { skipped: "quiet" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data, error } = await db
    .from("sync_push_log")
    .select("id, order_id, op, attempts, last_error, created_at")
    .eq("status", "gave_up")
    .eq("alerted", false)
    .order("id", { ascending: true })
    .limit(20);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as SyncFailureRow[];
  if (rows.length === 0) return { sent: false, reason: "nothing_to_report" };

  const { sendGmailDetailed } = await import("@/integrations/google/gmail.server");
  const res = await sendGmailDetailed({
    to: TO,
    subject: syncAlertSubject(rows, "studio_to_photographer"),
    html: renderSyncAlertHtml(rows, "studio_to_photographer", (iso) => hebrewDate(iso.slice(0, 10))),
    fromName: "Sweetbaby · סנכרון עם אתר הצלמת",
  });
  if (!res.ok) return { sent: false, reason: "send_failed", count: rows.length };
  await db.from("sync_push_log").update({ alerted: true }).in("id", rows.map((r) => r.id));
  return { sent: true, count: rows.length };
}
