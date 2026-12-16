// Mail to the owner about the calls that came in to the Yemot phone line, with the caller's number (owner request 2026-12-16,
// while her phone is lost). Called by the scheduler route (/api/send-booking-reminders, every 15 minutes, nothing between 01:00
// and 07:00). The rules live in voice-call-alert.ts (pure, tested); this file reads the finished call sessions, mails ONE message
// that lists every call not reported yet, and remembers the reported calls in app_settings so none is mailed twice.
// Does nothing while the options-center switch "voice_call_alert_mail" is off, and not around Shabbat (isQuietForMail): the calls
// stay in the database and the first run after the quiet stretch reports them (up to 72 hours back).
import { isOwnerTestContact } from "@/lib/lead-exclusions";
import { isQuietForMail } from "@/lib/mail-quiet-hours";
import { isSchedulerQuietHour } from "@/lib/scheduler-quiet";
import { hebrewDate } from "@/lib/hebrew-date";
import { callAlertSubject, formatCallerPhone, pickCallsToReport, renderCallAlertHtml, type CallToReport, type VoiceSessionRow } from "@/lib/voice-call-alert";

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

  await markReported(db, calls.map((c) => c.callSid), from);
  return { sent: true, count: calls.length };
}

type AlertState = { ids: string[]; from: string | null };

async function readState(db: any): Promise<AlertState> {
  const { data } = await db.from("app_settings").select("value").eq("key", STATE_KEY).maybeSingle();
  try {
    const v = JSON.parse(data?.value || "{}");
    return {
      ids: Array.isArray(v.ids) ? v.ids.filter((x: unknown) => typeof x === "string") : [],
      from: typeof v.from === "string" ? v.from : null,
    };
  } catch {
    return { ids: [], from: null };
  }
}

/** Adds ids to the reported list. Re-reads first so a call marked by the live line a moment ago is not lost. */
async function markReported(db: any, callSids: string[], fallbackFrom: string): Promise<void> {
  const cur = await readState(db);
  const ids = Array.from(new Set([...cur.ids, ...callSids])).slice(-KEEP_IDS);
  await db.from("app_settings").upsert({ key: STATE_KEY, value: JSON.stringify({ at: new Date().toISOString(), from: cur.from ?? fallbackFrom, ids }), updated_at: new Date().toISOString() });
}

/**
 * Called by the Yemot route on the FIRST hit of every new call (owner 2026-12-16: "a notification for every phone that calls, even
 * without a message"): one mail at once with the caller's number. Best effort: any failure is swallowed (the quarter-hour job then
 * reports the call), and the line never waits more than a few seconds for it. Not around Shabbat / holidays and not between 01:00
 * and 07:00 (those calls are reported by the scheduled job in the first allowed run).
 */
export async function notifyCallStarted(callSid: string, rawPhone: string): Promise<void> {
  try {
    const { isSiteOptionOn } = await import("@/lib/site-options.server");
    if (!(await isSiteOptionOn("voice_call_alert_mail"))) return;
    if (isQuietForMail() || isSchedulerQuietHour()) return;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const state = await readState(db);
    if (state.ids.includes(callSid)) return;
    const call: CallToReport = { callSid, phone: formatCallerPhone(rawPhone), at: new Date().toISOString(), leftMessage: false, spokeToBot: false };
    const { sendGmailDetailed } = await import("@/integrations/google/gmail.server");
    const res = await sendGmailDetailed({
      to: TO,
      subject: callAlertSubject([call]),
      html: renderCallAlertHtml([call], (d) => hebrewDate(d), (phone) => isOwnerTestContact({ phone }), { instant: true }),
      fromName: "Sweetbaby · קו הטלפון",
    });
    if (res.ok) await markReported(db, [callSid], call.at);
  } catch (e) {
    console.error("[SWEETBABY] instant call alert failed (the scheduled job will report the call)", e);
  }
}
