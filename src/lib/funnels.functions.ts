// Server functions for the lead funnels (see funnels.ts for the questions and scoring).
//  - getFunnelSettings: public, which funnels are switched on (app_settings key `funnels_enabled`, default all on)
//  - setFunnelSettings: admin only, the on/off switches in /admin/funnel-leads
//  - submitFunnelLead: public, saves a finished funnel as a lead (score + recommendation recomputed HERE), emails
//    the owner with the browsing history, ties the visitor id to the details she left
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DEFAULT_FUNNEL_SETTINGS,
  FUNNEL_LABELS,
  FUNNEL_QUESTIONS,
  LEAD_FUNNELS,
  answerLines,
  evaluateFunnel,
  parseFunnelSettings,
  validateAnswers,
  type FunnelSettings,
  type LeadFunnelId,
} from "@/lib/funnels";

import { FUNNEL_OVERRIDES_KEY, applyFunnelQuestions, sanitizeFunnelOverrides, type FunnelOverrides } from "@/lib/funnel-overrides";

const SETTINGS_KEY = "funnels_enabled";
const NOTIFY_TO = "m0548529277@gmail.com";
const SITE = "https://sweetbabyphoto.shop";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

export const getFunnelSettings = createServerFn({ method: "GET" }).handler(async (): Promise<FunnelSettings> => {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", SETTINGS_KEY).maybeSingle();
    return parseFunnelSettings(data?.value);
  } catch {
    return { ...DEFAULT_FUNNEL_SETTINGS };
  }
});

/** Public: the edits made in /admin/funnel-editor (questions, answers, photos, colours, titles). Failure = the funnels as coded. */
export const getFunnelOverrides = createServerFn({ method: "GET" }).handler(async (): Promise<FunnelOverrides> => readOverrides());

export const setFunnelOverrides = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ overrides: z.record(z.any()) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const clean = sanitizeFunnelOverrides(data.overrides);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("app_settings")
      .upsert({ key: FUNNEL_OVERRIDES_KEY, value: JSON.stringify(clean), updated_at: new Date().toISOString() });
    if (error) throw new Error("השמירה נכשלה");
    return { ok: true, overrides: clean };
  });

async function readOverrides(): Promise<FunnelOverrides> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", FUNNEL_OVERRIDES_KEY).maybeSingle();
    return data?.value ? sanitizeFunnelOverrides(JSON.parse(data.value)) : {};
  } catch {
    return {};
  }
}

export const setFunnelSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ entry: z.boolean(), studio: z.boolean(), photography: z.boolean(), newborn: z.boolean(), studioTopup: z.boolean().default(false) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("app_settings")
      .upsert({ key: SETTINGS_KEY, value: JSON.stringify(data), updated_at: new Date().toISOString() });
    if (error) throw new Error("השמירה נכשלה");
    return { ok: true };
  });

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const SubmitInput = z.object({
  funnel: z.enum(["studio", "photography", "newborn"]),
  answers: z.record(z.string().max(40)),
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(7).max(30),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  sourcePage: z.string().max(300).optional(),
  utm: z.record(z.string().max(200)).optional(),
  /** Honeypot: real visitors never fill this. */
  website: z.string().max(200).optional(),
});

export const submitFunnelLead = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => SubmitInput.parse(d))
  .handler(async ({ data }) => {
    if (data.website) return { ok: true }; // bot
    const funnel = data.funnel as LeadFunnelId;
    const overrides = await readOverrides();
    const questions = applyFunnelQuestions(funnel, FUNNEL_QUESTIONS[funnel], overrides);
    if (!LEAD_FUNNELS.includes(funnel) || !validateAnswers(funnel, data.answers, questions)) throw new Error("התשובות לא תקינות");
    const digits = data.phone.replace(/\D/g, "");
    if (digits.length < 8) throw new Error("מספר הטלפון אינו תקין");
    const email = data.email || "";
    // Sessions with Michal are answered by e-mail only (no WhatsApp), so the address is mandatory there.
    if (funnel === "photography" && !email) throw new Error("נא להשאיר כתובת מייל — מיכל תחזור אלייך במייל");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // the same switches the visitor saw decide the recommendation text (e.g. the top-up offer)
    const { data: settingsRow } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", SETTINGS_KEY).maybeSingle();
    const result = evaluateFunnel(funnel, data.answers, { topup: parseFunnelSettings(settingsRow?.value).studioTopup });
    const { data: saved, error } = await (supabaseAdmin as any)
      .from("funnel_leads")
      .insert({
        funnel,
        name: data.name,
        phone: data.phone,
        email: email || null,
        answers: data.answers,
        recommendation: result.recommendation,
        score: result.score,
        is_hot: result.hot,
        source_page: data.sourcePage ?? null,
        utm: data.utm ?? {},
      })
      .select("id")
      .single();
    if (error) {
      console.error("[SWEETBABY] funnel lead save failed", error);
      throw new Error("שמירת הפרטים נכשלה");
    }

    // The browsing history goes into the mail below. The visitor id is tied to these details only AFTER the owner mail was decided /
    // sent (see linkVisitor below): linking can fire the "hot visitor" alert, and that alert must see this mail in the lead-notice
    // log, otherwise the poorer alert would go out first and this one (with the answers) would be swallowed (owner 2026-12-12).
    let journeyHtml = "";
    try {
      const { journeyEmailBlock } = await import("@/lib/visitor-tracking.server");
      journeyHtml = await journeyEmailBlock();
    } catch (e) {
      console.error("[SWEETBABY] funnel journey block failed", e);
    }
    const linkVisitor = async () => {
      try {
        const { linkVisitorFromRequest } = await import("@/lib/visitor-tracking.server");
        await linkVisitorFromRequest({ kind: "funnel", refId: String(saved?.id ?? ""), name: data.name, phone: data.phone, email });
      } catch (e) {
        console.error("[SWEETBABY] funnel visitor link failed", e);
      }
    };

    // The owner and her husband try the quiz: the lead is kept but no "new lead" mail is sent for them (owner request 2026-11-26).
    const { isOwnerTestContact } = await import("@/lib/lead-exclusions");
    if (isOwnerTestContact({ name: data.name, phone: data.phone, email })) {
      await linkVisitor();
      return { ok: true };
    }

    try {
      const { sendGmail } = await import("@/integrations/google/gmail.server");
      // Instead of the WhatsApp button: "לא רלוונטי" / "שנה סטטוס" (the lead gets a row in inquiry_leads so the buttons work).
      // The row is ALWAYS opened, also when the owner mail is skipped below: no lead is ever lost (owner 2026-12-12).
      const { findOrCreateLeadId, leadStatusButtonsHtml } = await import("@/lib/lead-status.server");
      const leadId = await findOrCreateLeadId(supabaseAdmin as any, { name: data.name, phone: data.phone, email, source: "funnel", message: `${result.hot ? "ליד חם · " : ""}${result.headline}` });

      // One automatic mail per person: skip when the same person was already mailed in the last 72h (except a new HOT one), or when
      // she already closed an order on the site. Both checks are fail-open: a hygiene problem never swallows a lead mail.
      const { leadNoticeAllowed, recordLeadNotice, loadClosedContactIndex } = await import("@/lib/lead-hygiene.server");
      const { inClosedIndex } = await import("@/lib/lead-hygiene");
      if (!(await leadNoticeAllowed({ phone: data.phone, email, hot: result.hot }, supabaseAdmin))) {
        await linkVisitor();
        return { ok: true };
      }
      try {
        if (inClosedIndex(await loadClosedContactIndex(supabaseAdmin), data.phone, email)) {
          await linkVisitor();
          return { ok: true };
        }
      } catch (e) {
        console.error("[SWEETBABY] funnel closed-customer check failed", e);
      }

      const statusButtons = leadId ? await leadStatusButtonsHtml(leadId) : "";
      const rows = answerLines(funnel, data.answers, questions)
        .map((r) => `<tr><td style="padding:6px 10px;color:#8a7466">${esc(r.q)}</td><td style="padding:6px 10px">${esc(r.a)}</td></tr>`)
        .join("");
      const html = `<div dir="rtl" style="font-family:Arial,sans-serif;color:#4a3a30;max-width:600px;margin:auto;background:#faf6f1;padding:24px;border-radius:14px">
        <h2 style="margin:0 0 4px">${result.hot ? "🔥 ליד חם" : "ליד חדש"} · ${esc(FUNNEL_LABELS[funnel])}</h2>
        <p style="margin:0 0 14px;color:#8a7466">ניקוד ${result.score}${result.hot ? " (ליד חם)" : ""}${data.sourcePage ? ` · מדף ${esc(data.sourcePage)}` : ""}</p>
        <table style="border-collapse:collapse;width:100%;background:#fff;border-radius:10px">
          <tr><td style="padding:6px 10px;color:#8a7466">שם</td><td style="padding:6px 10px">${esc(data.name)}</td></tr>
          <tr><td style="padding:6px 10px;color:#8a7466">טלפון</td><td style="padding:6px 10px" dir="ltr">${esc(data.phone)}</td></tr>
          <tr><td style="padding:6px 10px;color:#8a7466">מייל</td><td style="padding:6px 10px">${esc(email || "—")}</td></tr>
          ${rows}
          <tr><td style="padding:6px 10px;color:#8a7466">המלצה</td><td style="padding:6px 10px"><b>${esc(result.headline)}</b><br>${esc(result.recommendation)}</td></tr>
        </table>
        ${journeyHtml}
        <p style="text-align:center;margin:20px 0 6px">${
          email
            ? `<a href="mailto:${esc(email)}?subject=${encodeURIComponent("צילומים עם מיכל סיבוני")}" style="background:#4a3221;color:#fff;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:bold;display:inline-block">מענה במייל אל ${esc(data.name)}</a>`
            : `<a href="tel:${esc(digits)}" style="background:#4a3221;color:#fff;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:bold;display:inline-block">התקשרות אל ${esc(data.name)}</a>`
        }</p>
        <div style="text-align:center">${statusButtons}</div>
        <p style="text-align:center;font-size:12px;color:#8a7466">לא נשלחה שום הודעה אוטומטית ללידה. כל הלידים: ${SITE}/admin/funnel-leads</p>
      </div>`;
      const sent = await sendGmail({
        to: NOTIFY_TO,
        subject: `${result.hot ? "🔥 ליד חם" : "ליד חדש"} · ${FUNNEL_LABELS[funnel]} · ${data.name}`,
        html,
        fromName: "Sweetbaby · לידים",
      });
      if (sent) await recordLeadNotice({ phone: data.phone, email, hot: result.hot }, supabaseAdmin);
    } catch (e) {
      console.error("[SWEETBABY] funnel lead email failed", e);
    }
    await linkVisitor();
    return { ok: true };
  });
