// Mail to the owner about the calls that came in to the Yemot phone line, with the caller's number (owner request 2026-12-16,
// while her phone is lost). Called by the scheduler route (/api/send-booking-reminders, every 15 minutes, nothing between 01:00
// and 07:00). The rules live in voice-call-alert.ts (pure, tested); this file reads the finished call sessions, mails ONE message
// that lists every call not reported yet, and remembers the reported calls in app_settings so none is mailed twice.
// Does nothing while the options-center switch "voice_call_alert_mail" is off, and not around Shabbat (isQuietForMail): the calls
// stay in the database and the first run after the quiet stretch reports them (up to 72 hours back).
import { isOwnerTestContact } from "@/lib/lead-exclusions";
import { isQuietForMail } from "@/lib/mail-quiet-hours";
import { hebrewDate } from "@/lib/hebrew-date";
import { callAlertSubject, pickCallsToReport, renderCallAlertHtml, type VoiceSessionRow } from "@/lib/voice-call-alert";

const TO = "m0548529277@gmail.com";
const STATE_KEY = "voice_call_alert_state";
const KEEP_IDS = 400;
/** First run: only calls from the last 20 minutes (so switching the option on does not mail the whole history). */
const FIRST_RUN_LOOKBACK_MIN = 20;

export async function runVoiceCallAlert(): Promise<Record<string, unknown>> {
  const { isSiteOptionOn } = await import("@/lib/site-options.server");
  if (!(await isSiteOptionOn("voice_call_alert_mail"))) return { skipped: "off" };
  if (isQuietForMail()) return { skipped: "quiet" };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;

  const { data: stateRow } = await db.from("app_settings").select("value").eq("key", STATE_KEY).maybeSingle();
  let reported: string[] = [];
  let from: string | null = null;
  try {
    const v = JSON.parse(stateRow?.value || "{}");
    if (Array.isArray(v.ids)) reported = v.ids.filter((x: unknown) => typeof x === "string");
    if (typeof v.from === "string") from = v.from;
  } catch {
    reported = [];
  }
  const nowMs = Date.now();
  if (!from) {
    from = new Date(nowMs - FIRST_RUN_LOOKBACK_MIN * 60_000).toISOString();
    await db.from("app_settings").upsert({ key: STATE_KEY, value: JSON.stringify({ at: new Date().toISOString(), from, ids: reported }), updated_at: new Date().toISOString() });
  }

  const { data: rows, error } = await db
    .from("voice_call_sessions")
    .select("call_sid, from_number, stage, messages, created_at, updated_at")
    .like("call_sid", "yemot:%")
    .gte("created_at", from)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw new Error(error.message);

  const calls = pickCallsToReport((rows ?? []) as VoiceSessionRow[], new Set(reported));
  if (calls.length === 0) return { sent: false, reason: "no_new_calls" };

  const { sendGmailDetailed } = await import("@/integrations/google/gmail.server");
  const res = await sendGmailDetailed({
    to: TO,
    subject: callAlertSubject(calls),
    html: renderCallAlertHtml(calls, (d) => hebrewDate(d), (phone) => isOwnerTestContact({ phone })),
    fromName: "Sweetbaby · קו הטלפון",
  });
  if (!res.ok) return { sent: false, reason: "send_failed", count: calls.length };

  const ids = [...reported, ...calls.map((c) => c.callSid)].slice(-KEEP_IDS);
  await db.from("app_settings").upsert({ key: STATE_KEY, value: JSON.stringify({ at: new Date().toISOString(), from, ids }), updated_at: new Date().toISOString() });
  return { sent: true, count: calls.length };
}
