// Server functions of "סטודיו לייפסטייל":
//  - getLifestyleHome (public): the saved page content merged with the defaults (any failure = the defaults)
//  - getLifestyleHomeState / saveLifestyleHome / resetLifestyleHome / resetLifestyleSection (admin only)
//  - submitLifestyleInquiry (public): a booking REQUEST (not a booking): saves a lead and mails the owner notice; the customer
//    gets no automatic mail (the draft assistant prepares a draft for her when she left an e-mail). The price is recomputed
//    here from the saved config; the browser's numbers are never trusted.
// Content is ONE JSON string in app_settings (LIFESTYLE_HOME_KEY); no migration.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  LIFESTYLE_HOME_KEY,
  LIFESTYLE_SECTIONS,
  applyLifestyleSectionDefaults,
  halfHoursLabel,
  lifestyleOn,
  parseLifestyleHome,
  quoteLifestyle,
  sanitizeLifestyleHome,
  type LifestyleHomeConfig,
  type LifestyleSection,
} from "./lifestyle-home";

const NOTIFY_TO = "m0548529277@gmail.com";
const SITE = "https://sweetbabyphoto.shop";
const RATE_KEY = "lifestyle_inquiry_rate";
const RATE_WINDOW_MS = 10 * 60_000;

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

async function readSaved(): Promise<{ config: LifestyleHomeConfig; saved: boolean }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", LIFESTYLE_HOME_KEY).maybeSingle();
  const saved = typeof data?.value === "string" && data.value.trim() !== "";
  return { config: parseLifestyleHome(data?.value), saved };
}

async function writeConfig(config: LifestyleHomeConfig, userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await (supabaseAdmin as any)
    .from("app_settings")
    .upsert(
      { key: LIFESTYLE_HOME_KEY, value: JSON.stringify(config), updated_at: new Date().toISOString(), updated_by: userId },
      { onConflict: "key" },
    );
  if (error) throw new Error("השמירה נכשלה");
}

/** Public: the saved content merged with the defaults. Any failure = the defaults, never an error to the visitor. */
export const getLifestyleHome = createServerFn({ method: "GET" }).handler(async (): Promise<LifestyleHomeConfig> => {
  try {
    return (await readSaved()).config;
  } catch (e) {
    console.error("[SWEETBABY] lifestyle home read failed, using defaults", e instanceof Error ? e.message : "unknown");
    return parseLifestyleHome(null);
  }
});

// ---------- admin ----------

/** Admin: the content plus whether something was ever saved (false = the page shows the built-in defaults). */
export const getLifestyleHomeState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    try {
      return await readSaved();
    } catch {
      return { config: parseLifestyleHome(null), saved: false };
    }
  });

export const saveLifestyleHome = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ config: z.unknown() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const clean = sanitizeLifestyleHome(data.config);
    await writeConfig(clean, context.userId);
    return { ok: true as const, config: clean };
  });

/** Admin: back to the built-in defaults (deletes the saved row). The options switches are not touched. */
export const resetLifestyleHome = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("app_settings").delete().eq("key", LIFESTYLE_HOME_KEY);
    if (error) throw new Error("השחזור נכשל");
    return { ok: true as const, config: parseLifestyleHome(null) };
  });

/** Admin: ONE section (texts / corners / pricing / video / faq / gallery) back to its default; the rest stays as saved. */
export const resetLifestyleSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ section: z.enum(Object.keys(LIFESTYLE_SECTIONS) as [LifestyleSection, ...LifestyleSection[]]) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { config } = await readSaved();
    const next = applyLifestyleSectionDefaults(config, data.section);
    await writeConfig(next, context.userId);
    return { ok: true as const, config: next };
  });

// ---------- booking request (public) ----------

export const LifestyleInquiryInput = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(8).max(20),
  email: z.string().trim().email().max(120).optional().or(z.literal("")),
  /** preferred date, yyyy-mm-dd (optional) and a free-text time wish */
  date: z.string().trim().max(10).optional(),
  time: z.string().trim().max(40).optional(),
  houseHalfHours: z.number().int().min(0).max(24),
  studioHalfHours: z.number().int().min(0).max(24),
  /** ids of the corners the visitor is interested in (the form no longer asks; kept optional for older clients) */
  cornerIds: z.array(z.string().max(40)).max(12).default([]),
  notes: z.string().trim().max(1200).optional(),
  /** honeypot: must stay empty */
  website: z.string().max(200).optional(),
});
export type LifestyleInquiryInputType = z.infer<typeof LifestyleInquiryInput>;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const phoneKeyOf = (p: string) => {
  const d = p.replace(/\D/g, "");
  return d.length >= 9 ? d.slice(-9) : d;
};
const todayIsrael = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });

/** One request per phone number per 10 minutes. State: a small JSON map in app_settings; any failure lets the request through. */
async function rateAllows(db: any, pk: string): Promise<boolean> {
  try {
    const { data } = await db.from("app_settings").select("value").eq("key", RATE_KEY).maybeSingle();
    const map = JSON.parse(typeof data?.value === "string" ? data.value : "{}") as Record<string, number>;
    const t = map[pk];
    return !(typeof t === "number" && Date.now() - t < RATE_WINDOW_MS);
  } catch {
    return true;
  }
}

async function rateRecord(db: any, pk: string): Promise<void> {
  try {
    const { data } = await db.from("app_settings").select("value").eq("key", RATE_KEY).maybeSingle();
    let map: Record<string, number> = {};
    try {
      map = JSON.parse(typeof data?.value === "string" ? data.value : "{}");
    } catch {
      map = {};
    }
    const now = Date.now();
    const kept = Object.entries(map)
      .filter(([, t]) => typeof t === "number" && now - t < 3600_000)
      .slice(-300);
    const next = Object.fromEntries(kept);
    next[pk] = now;
    await db.from("app_settings").upsert({ key: RATE_KEY, value: JSON.stringify(next), updated_at: new Date().toISOString() }, { onConflict: "key" });
  } catch {
    // best effort
  }
}

export const submitLifestyleInquiry = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => LifestyleInquiryInput.parse(d))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    if (data.website) return { ok: true }; // bot

    const { loadSiteOptions } = await import("./site-options.server");
    if (!lifestyleOn(await loadSiteOptions(), "house")) throw new Error("ההזמנה של סטודיו לייפסטייל אינה פעילה כרגע.");

    const digits = data.phone.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) throw new Error("מספר הטלפון אינו תקין");
    if (data.houseHalfHours + data.studioHalfHours <= 0) throw new Error("נא לבחור כמה זמן תרצו");

    let date = "";
    if (data.date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date) || Number.isNaN(Date.parse(`${data.date}T12:00:00Z`))) throw new Error("התאריך אינו תקין");
      if (data.date < todayIsrael()) throw new Error("התאריך שבחרתם כבר עבר");
      date = data.date;
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const pk = phoneKeyOf(data.phone);
    if (!(await rateAllows(db, pk))) throw new Error("הבקשה שלכם כבר התקבלה. מיכל תחזור אליכם בקרוב.");

    // The price is recomputed from the SAVED configuration (the browser's numbers are not trusted).
    let config: LifestyleHomeConfig;
    try {
      config = (await readSaved()).config;
    } catch {
      config = parseLifestyleHome(null);
    }
    const quote = quoteLifestyle(data.houseHalfHours, data.studioHalfHours, config.pricing);
    const corners = config.corners.filter((c) => c.visible && data.cornerIds.includes(c.id)).map((c) => c.name);
    const email = data.email || "";

    // The lead row (always saved, also when the owner mail is skipped below).
    const summary = [
      quote.houseHalfHours ? `סטודיו לייפסטייל: ${halfHoursLabel(quote.houseHalfHours)}` : "",
      quote.studioHalfHours ? `הסטודיו הקלאסי: ${halfHoursLabel(quote.studioHalfHours)}` : "",
      `סה״כ ${quote.total} ₪`,
      corners.length ? `פינות: ${corners.join(", ")}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const { findOrCreateLeadId, leadStatusButtonsHtml } = await import("@/lib/lead-status.server");
    const leadId = await findOrCreateLeadId(db, { name: data.name, phone: data.phone, email, source: "lifestyle_house", message: `בקשה: סטודיו לייפסטייל · ${summary}` });
    await rateRecord(db, pk);

    // The owner and her husband try the page: the lead is kept but no mail is sent for them.
    const { isOwnerTestContact } = await import("@/lib/lead-exclusions");
    if (isOwnerTestContact({ name: data.name, phone: data.phone, email })) return { ok: true };

    try {
      const { sendGmail } = await import("@/integrations/google/gmail.server");
      const { hebrewDate } = await import("@/lib/hebrew-date");
      const statusButtons = leadId ? await leadStatusButtonsHtml(leadId) : "";
      const row = (k: string, v: string) =>
        `<tr><td style="padding:6px 10px;color:#8a7466;vertical-align:top">${esc(k)}</td><td style="padding:6px 10px">${v}</td></tr>`;
      const when = date
        ? `${esc(new Date(`${date}T12:00:00`).toLocaleDateString("he-IL", { weekday: "long", timeZone: "Asia/Jerusalem" }))} · ${esc(hebrewDate(date))} · <span dir="ltr">${esc(date.split("-").reverse().join("."))}</span>${data.time ? ` · ${esc(data.time)}` : ""}`
        : data.time
          ? esc(data.time)
          : "";
      const html = `<div dir="rtl" style="font-family:Arial,sans-serif;color:#4a3a30;max-width:600px;margin:auto;background:#faf6f1;padding:24px;border-radius:14px">
        <h2 style="margin:0 0 4px">בקשה חדשה · סטודיו לייפסטייל</h2>
        <p style="margin:0 0 14px;color:#8a7466">בקשת הזמנה מהעמוד, עדיין לא הזמנה: צריך לחזור ללקוחה ולתאם מועד.</p>
        <table style="border-collapse:collapse;width:100%;background:#fff;border-radius:10px">
          ${row("שם", esc(data.name))}
          ${row("טלפון", `<span dir="ltr">${esc(data.phone)}</span>`)}
          ${row("מייל", esc(email || "—"))}
          ${corners.length ? row("פינות שמעניינות", esc(corners.join(", "))) : ""}
          ${quote.houseHalfHours ? row("זמן בסטודיו לייפסטייל", esc(halfHoursLabel(quote.houseHalfHours))) : ""}
          ${quote.studioHalfHours ? row("זמן בסטודיו הקלאסי", esc(halfHoursLabel(quote.studioHalfHours))) : ""}
          ${quote.lines.map((l) => row(l.label, `${l.amount} ₪`)).join("")}
          ${row("סה״כ לפי המחירון", `<b>${quote.total} ₪</b>`)}
          ${when ? row("מועד מבוקש", when) : ""}
          ${data.notes ? row("הערות", esc(data.notes).replace(/\n/g, "<br>")) : ""}
        </table>
        <p style="text-align:center;margin:20px 0 6px">${
          email
            ? `<a href="mailto:${esc(email)}?subject=${encodeURIComponent("סטודיו לייפסטייל")}" style="background:#4a3221;color:#fff;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:bold;display:inline-block">מענה במייל אל ${esc(data.name)}</a>`
            : `<a href="tel:${esc(digits)}" style="background:#4a3221;color:#fff;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:bold;display:inline-block">התקשרות אל ${esc(data.name)}</a>`
        }</p>
        <div style="text-align:center">${statusButtons}</div>
        <p style="text-align:center;font-size:12px;color:#8a7466">לא נשלחה שום הודעה אוטומטית ללקוחה. המחיר חושב מהמחירון השמור בניהול (${SITE}/admin/lifestyle-home).</p>
      </div>`;
      const sent = await sendGmail({
        to: NOTIFY_TO,
        subject: `פנייה · סטודיו לייפסטייל — ${data.name}`,
        html,
        fromName: "Sweetbaby · לידים",
      });
      if (sent) {
        // Recorded so that other automatic lead mails for the same person are not sent on top of this one. An explicit request is
        // never held back by the 72h rule or the closed-customer check (unlike the marketing funnels): a new request must reach her.
        const { recordLeadNotice } = await import("@/lib/lead-hygiene.server");
        await recordLeadNotice({ phone: data.phone, email, hot: true }, supabaseAdmin);
      }
    } catch (e) {
      console.error("[SWEETBABY] lifestyle inquiry mail failed", e instanceof Error ? e.message : "unknown");
    }
    return { ok: true };
  });
