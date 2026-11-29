import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

// Dedicated, database-triggered run of the e-mail draft assistant (owner request 19.11: "prepare everything at once, no limit";
// owner request 29.11: faster by day, slower at night). pg_cron inside the project's own database calls this route through pg_net
// (migrations 0046 + 0052: job `email-drafts-every-5-min` - the name is historical - every 8 minutes 08:00-14:00 and 20:00-23:00
// Israel time, job `email-drafts-every-30-min` every 30 minutes in the other hours up to 01:00, nothing from 01:00 to 07:00; the
// schedules are in UTC and shift by an hour when Israel changes to summer time), so it no longer depends on the external
// scheduler that calls /api/send-booking-reminders every 15 minutes and does not wait for a long run.
//
// Header `x-cron-secret` must equal app_settings.email_drafts_cron_secret (admin-only table). The assistant itself keeps its
// own rules: window 07:00-01:00 Israel time, not from Friday 14:00 to Saturday 19:00, gap of 2.5 minutes since the last run. Unlike the old route it has no
// per-run cap on drafts, only a time budget (DEDICATED_DRAFT_LIMITS).
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const Route = createFileRoute("/api/run-email-drafts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const given = request.headers.get("x-cron-secret") ?? "";
        const { data } = await db.from("app_settings").select("value").eq("key", "email_drafts_cron_secret").maybeSingle();
        const expected = String(data?.value ?? "");
        if (!sameSecret(given, expected)) return json(401, { error: "unauthorized" });

        const started = Date.now();
        // Mails she scheduled in /admin/mail-chat go out first (fast; independent of the drafts' hours window).
        let scheduled: { sent: number; failed: number } | { error: string } = { sent: 0, failed: 0 };
        try {
          const { runDueScheduledMails } = await import("@/lib/mailchat-core.server");
          scheduled = await runDueScheduledMails();
        } catch (e: any) {
          console.error("[SWEETBABY] scheduled mails failed", e);
          scheduled = { error: String(e?.message ?? e).slice(0, 200) };
        }
        try {
          const { runEmailDraftAssistant, DEDICATED_DRAFT_LIMITS } = await import("@/lib/email-drafts.server");
          const r = await runEmailDraftAssistant({ limits: DEDICATED_DRAFT_LIMITS });
          return json(200, {
            ok: true,
            ran: r.ran,
            reason: r.reason ?? null,
            created: r.created.length,
            autoSent: r.created.filter((c) => c.autoSent).length,
            skipped: r.skipped,
            errors: r.errors,
            scheduled,
            ms: Date.now() - started,
          });
        } catch (e: any) {
          console.error("[SWEETBABY] run-email-drafts failed", e);
          return json(500, { ok: false, error: String(e?.message ?? e).slice(0, 200), ms: Date.now() - started });
        }
      },
    },
  },
});
