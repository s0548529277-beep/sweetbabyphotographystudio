// Public server function for the /start form: after the form has saved its row (client-side insert into `leads`, unchanged),
// the page calls this once. It only does anything while the option `lead_alert_all_sources` is on, and only for a row that
// really exists (same e-mail and phone, saved in the last 15 minutes), at most once per row (marker row in app_settings).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const Input = z.object({
  email: z.string().trim().email().max(200),
  phone: z.string().trim().min(5).max(30),
});

const RECENT_MINUTES = 15;

export const notifyStartLead = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data }): Promise<{ ok: true; sent: boolean }> => {
    try {
      const { isSiteOptionOn } = await import("./site-options.server");
      if (!(await isSiteOptionOn("lead_alert_all_sources"))) return { ok: true, sent: false };

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;
      const since = new Date(Date.now() - RECENT_MINUTES * 60_000).toISOString();
      const { data: rows } = await db
        .from("leads")
        .select("id, full_name, email, phone, referral_source")
        .eq("email", data.email)
        .eq("phone", data.phone)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(1);
      const row = rows?.[0];
      if (!row) return { ok: true, sent: false };

      // One mail per saved row: the marker key is unique, so a second call (or a double click) finds it and stops.
      const { error: markErr } = await db
        .from("app_settings")
        .insert({ key: `lead_alert_sent:start:${row.id}`, value: new Date().toISOString(), updated_at: new Date().toISOString() });
      if (markErr) return { ok: true, sent: false };

      const { notifyNewLead } = await import("./lead-alert.server");
      const referral = String(row.referral_source ?? "").trim();
      const result = await notifyNewLead({
        source: "start_form",
        name: row.full_name,
        phone: row.phone,
        email: row.email,
        message: referral ? `הגיעה דרך: ${referral}` : null,
      });
      return { ok: true, sent: result === "sent" };
    } catch (e) {
      console.error("[SWEETBABY] start-form lead alert failed", e instanceof Error ? e.message : "unknown");
      return { ok: true, sent: false };
    }
  });
