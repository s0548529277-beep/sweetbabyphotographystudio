import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { isSchedulerQuietHour } from "@/lib/scheduler-quiet";
import { minutesSince, schedulerSkipReason, type SchedulerSource } from "@/lib/scheduler-guard";
import { runDueBookingReminders, runDueAbandonedHoldReminders, notifyPendingPhoneBookingConfirmations, notifyPendingPropsRequests } from "@/lib/bookings.functions";
import { runDueOrderReminders, runDuePropsHoldReminders } from "@/lib/orders.functions";
import { runDueProofSelectionReminders } from "@/lib/photo-clients.functions";
import { runDuePendingPassApprovalNudges } from "@/lib/subscription-purchase.functions";
import { runDataBackupIfDue } from "@/lib/data-backup.server";
import { runDueRecurringExpenses } from "@/lib/recurring-expenses.functions";
import { runDueOutdoorStylingCallReminders } from "@/lib/outdoor-packages.functions";
import { runDueClientManagementReminders } from "@/lib/client-management.functions";
import { runEmailDraftAssistant } from "@/lib/email-drafts.server";
import { runDuePostSessionThanks, runDueUnfinishedBookingFollowUps, runDuePreSessionReminders } from "@/lib/booking-followups.server";

// Sends a reminder (email + a Yemot voice call) to customers with a confirmed studio booking OR a confirmed props/equipment
// order (pickup) who opted in on the deposit/checkout screen, at the "hours before" timing they chose there — nobody gets a
// reminder unless she asked for one. Also runs the (opt-out-free, always-on) 7-day post-shoot "please pick your proof photos"
// reminder — see runDueProofSelectionReminders in photo-clients.functions.ts — and the abandoned-cart-style "your spot is
// still held" email shortly before an unpaid website booking's temporary hold silently expires, see
// runDueAbandonedHoldReminders in bookings.functions.ts. Also runs runDueRecurringExpenses (recurring-expenses.functions.ts),
// which auto-inserts this month's row for any admin-defined recurring expense (e.g. rent) once its day of the month has passed.
//
// WHO CALLS IT (since 2026-11-29, owner request "move it into the database, free, exact hours"):
//  1. pg_cron inside the project's own database (migration 0053, job `reminders-every-15-min`): POST with the header
//     `x-cron-secret` = app_settings.email_drafts_cron_secret (the same admin-only secret as /api/run-email-drafts). It fires every
//     15 minutes from 04:00 to 22:59 UTC (= 06:00-00:59 winter / 07:00-01:59 summer in Israel); the route itself keeps the
//     01:00-06:59 Israel-time night pause, so no clock change needs a rewrite of the schedule.
//  2. The old EXTERNAL scheduler (GET ?key=<REMINDER_CRON_SECRET>, about every 15 minutes, which service it is cannot be seen from
//     here) stays as a FALLBACK only: it runs the jobs when pg_cron has been silent for 25+ minutes, otherwise it answers
//     `{skipped}`. So the service can be deleted at any time, and a silent pg_cron failure never stops customer reminders.
//
// Check: select * from net._http_response order by created desc limit 5; app_settings.scheduler_last_db_call / scheduler_last_call /
// scheduler_last_run / scheduler_progress / scheduler_last_errors.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function runAllJobs(source: SchedulerSource): Promise<Response> {
  // Night pause (01:00-07:00 Israel time): answer at once, touch NOTHING (no database read or write). Nothing important waits for
  // the night; the first call at 07:00 catches up (reminders are sent any time before the session, thank-you mails and the rest
  // are due-based).
  if (isSchedulerQuietHour()) return json(200, { quiet: true });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;

  // Skip a call that is not needed: the external fallback while pg_cron is alive, or a double firing.
  try {
    const { data } = await db.from("app_settings").select("key, value").in("key", ["scheduler_last_call", "scheduler_last_db_call"]);
    const rows = (data ?? []) as { key: string; value: unknown }[];
    const val = (k: string) => rows.find((r) => r.key === k)?.value;
    const skip = schedulerSkipReason(source, { sinceAnyMin: minutesSince(val("scheduler_last_call")), sinceDbMin: minutesSince(val("scheduler_last_db_call")) });
    if (skip) return json(200, { skipped: skip, source });
  } catch (e) {
    // If the guard cannot read the settings, run anyway: a duplicate run is harmless, a missed one is not.
    console.error("[SWEETBABY] scheduler guard read failed", e);
  }

  // One failing job must not take the whole run (and every other reminder) down with it:
  // each job is wrapped, its error is recorded and shown on the admin dashboard.
  const errors: Record<string, string> = {};
  // Which jobs have finished so far (written after every job): if the run is cut off, this shows the one that never finished.
  const doneJobs: Record<string, number> = {};
  const startedAt = Date.now();
  const stamp = async (k: string, v: string) => {
    try {
      await db.from("app_settings").upsert({ key: k, value: v, updated_at: new Date().toISOString() });
    } catch (e) {
      console.error("[SWEETBABY] scheduler stamp failed", k, e);
    }
  };
  const safe = <T,>(name: string, fn: () => Promise<T>): Promise<T | { error: string }> =>
    Promise.race([
      fn(),
      // A job that hangs (never resolves) used to block the whole run, so no heartbeat was written.
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout after 40s")), 40_000)),
    ]).then((v) => { doneJobs[name] = Date.now() - startedAt; void stamp("scheduler_progress", JSON.stringify({ at: new Date().toISOString(), done: doneJobs })); return v; }).catch((e: any) => {
      errors[name] = String(e?.message ?? e).slice(0, 300);
      console.error(`[SWEETBABY] scheduler job ${name} failed`, e);
      return { error: errors[name] };
    });
  const now = new Date().toISOString();
  await stamp("scheduler_last_call", now);
  if (source === "db") await stamp("scheduler_last_db_call", now);

  const [followUpDigest, bookings, orders, pendingPhoneCalls, pendingPropsCalls, proofReminders, abandonedHolds, propsHolds, pendingPassApprovals, dataBackup, recurringExpenses, outdoorStylingCallReminders, clientManagement, emailDrafts, postSessionThanks, unfinishedBookings, preSessionReminders, whatsappUnanswered, leadHygiene, voiceCallAlert, familyRoomLedger] = await Promise.all([
    // Hourly "who to call back and why" summary mail — see follow-up-digest.server.ts.
    safe("followUpDigest", async () => (await import("@/lib/follow-up-digest.server")).runHourlyFollowUpDigest()),
    safe("bookings", () => runDueBookingReminders()),
    safe("orders", () => runDueOrderReminders()),
    safe("pendingPhoneCalls", () => notifyPendingPhoneBookingConfirmations()),
    safe("pendingPropsCalls", () => notifyPendingPropsRequests()),
    safe("proofReminders", () => runDueProofSelectionReminders()),
    safe("abandonedHolds", () => runDueAbandonedHoldReminders()),
    safe("propsHolds", () => runDuePropsHoldReminders()),
    safe("pendingPassApprovals", () => runDuePendingPassApprovalNudges()),
    safe("dataBackup", () => runDataBackupIfDue()),
    safe("recurringExpenses", () => runDueRecurringExpenses()),
    safe("outdoorStylingCallReminders", () => runDueOutdoorStylingCallReminders()),
    // Own catch: the cm_* tables may not exist until the migration is applied.
    safe("clientManagement", () => runDueClientManagementReminders()),
    // Automatic designed reply drafts in Gmail (never sends) — see email-drafts.server.ts.
    // The database runs the assistant itself (/api/run-email-drafts, migration 0052: every 8 minutes by day and evening, every
    // 30 minutes in the other hours); this route only steps in when that has been silent for more than 35 minutes (the longest
    // normal gap is 30), so the two never run at the same time and this route does not turn the 30-minute hours into 15.
    safe("emailDrafts", () => runEmailDraftAssistant({ minGapMs: 35 * 60_000 })),
    // Thank-you after the session + gentle nudge for an unfinished booking — see booking-followups.server.ts.
    safe("postSessionThanks", () => runDuePostSessionThanks()),
    safe("unfinishedBookings", () => runDueUnfinishedBookingFollowUps()),
    safe("preSessionReminders", () => runDuePreSessionReminders()),
    // Mail to the owner when a customer's WhatsApp message stays unanswered for an hour — see whatsapp-unanswered.server.ts.
    safe("whatsappUnanswered", async () => (await import("@/lib/whatsapp-unanswered.server")).runWhatsAppUnansweredAlert()),
    // Lead hygiene (owner 2026-12-12): leads that closed an order / got a confirmation mail are removed, and the lead-alert mails of
    // answered or closed customers go to the Gmail trash — see lead-notice-cleanup.server.ts. Not part of /api/run-email-drafts.
    safe("leadHygiene", async () => (await import("@/lib/lead-notice-cleanup.server")).runLeadHygiene()),
    // Mail with the caller's number for every call that came in to the phone line (owner 2026-12-16, switch "voice_call_alert_mail").
    safe("voiceCallAlert", async () => (await import("@/lib/voice-call-alert.server")).runVoiceCallAlert()),
    // Reads Claude's "סיכום קביעת חדר סטודיו" mails (ROOM-STATUS lines) into the family-room ledger shown in the admin (owner 2026-12-16).
    // Reads only, never mails anyone — see family-room-ledger.ts / docs/family-room-status-mail.md.
    safe("familyRoomLedger", async () => (await import("@/lib/family-room-ledger.server")).runFamilyRoomLedgerSync()),
    safe("syncWatchdog", async () => (await import("@/lib/sync-watchdog.server")).runSyncWatchdogAlert()),
  ]);
  // Heartbeat: lets the admin dashboard warn when the scheduler stops calling this route.
  await stamp("scheduler_last_run", new Date().toISOString());
  await stamp("scheduler_last_errors", JSON.stringify({ at: new Date().toISOString(), errors }));
  return json(200, { source, followUpDigest, bookings, orders, pendingPhoneCalls, pendingPropsCalls, proofReminders, abandonedHolds, propsHolds, pendingPassApprovals, dataBackup, recurringExpenses, outdoorStylingCallReminders, clientManagement, emailDrafts, postSessionThanks, unfinishedBookings, preSessionReminders, whatsappUnanswered, leadHygiene, voiceCallAlert, familyRoomLedger });
}

export const Route = createFileRoute("/api/send-booking-reminders")({
  server: {
    handlers: {
      // The old external scheduler (fallback only, see above): GET ?key=<REMINDER_CRON_SECRET env>.
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const key = url.searchParams.get("key");
        const expected = process.env.REMINDER_CRON_SECRET;

        if (!expected || key !== expected) return json(401, { error: "unauthorized" });
        return runAllJobs("external");
      },
      // pg_cron inside the database: POST with x-cron-secret = app_settings.email_drafts_cron_secret.
      POST: async ({ request }) => {
        // The night pause comes BEFORE the secret check, which reads the database: a quiet-hour call must touch nothing.
        if (isSchedulerQuietHour()) return json(200, { quiet: true });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const given = request.headers.get("x-cron-secret") ?? "";
        const { data } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", "email_drafts_cron_secret").maybeSingle();
        if (!sameSecret(given, String(data?.value ?? ""))) return json(401, { error: "unauthorized" });
        return runAllJobs("db");
      },
    },
  },
});
