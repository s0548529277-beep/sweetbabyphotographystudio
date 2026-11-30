// The e-mail the owner gets when a new lead arrives from a source that sent her nothing until now
// (the /start "בואי נכיר" form and a first plain-text WhatsApp message from a new number). Pure: builds the
// subject and the right-to-left HTML (same look as the quiz lead mail). lead-alert.server.ts decides whether to
// send and sends. Option `lead_alert_all_sources` (off by default). Modelled on the nisan portal's lead-notify.ts.
import { TIER_LABEL, type LeadTier, type ScorableLead } from "./lead-score";

export type NewLeadSource = "start_form" | "whatsapp";

export type LeadAlertInput = {
  source: NewLeadSource;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  /** what she wrote, or how she found the studio */
  message?: string | null;
};

export type LeadAlertScore = { score: number; tier: LeadTier | null; reasons?: string[] };

export const LEAD_ALERT_LABEL: Record<NewLeadSource, string> = {
  start_form: "טופס \"בואי נכיר\"",
  whatsapp: "וואטסאפ",
};

/** The `inquiry_leads.source` value of each source (the labels of /admin/leads know both). */
export const LEAD_ALERT_ROW_SOURCE: Record<NewLeadSource, string> = {
  start_form: "site_form",
  whatsapp: "whatsapp",
};

const SITE = "https://sweetbabyphoto.shop";

const clean = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** "ליד חדש · טופס ... · שם"; with scoring on: "🔥 ליד חם (72) · ..." (the flame only for a hot one). One line, no line breaks. */
export function leadAlertSubject(lead: LeadAlertInput, score?: LeadAlertScore | null): string {
  const who = clean(lead.name, 60) || clean(lead.phone, 30) || "ללא שם";
  const label = LEAD_ALERT_LABEL[lead.source];
  if (score && score.tier) {
    return `${score.tier === "hot" ? "🔥 " : ""}ליד ${TIER_LABEL[score.tier]} (${score.score}) · ${label} · ${who}`;
  }
  return `ליד חדש · ${label} · ${who}`;
}

/** The lead as the scoring function wants it: a brand-new open lead of this source. */
export function toScorable(lead: LeadAlertInput, now: Date = new Date()): ScorableLead {
  return {
    status: "new",
    source: LEAD_ALERT_ROW_SOURCE[lead.source],
    phone: lead.phone,
    email: lead.email,
    message: lead.message,
    created_at: now.toISOString(),
  };
}

/** The mail body (RTL, simple table). `statusButtonsHtml` is the signed "לא רלוונטי / שנה סטטוס" block, empty when unavailable. */
export function leadAlertHtml(lead: LeadAlertInput, opts: { score?: LeadAlertScore | null; statusButtonsHtml?: string } = {}): string {
  const name = clean(lead.name, 100);
  const phone = clean(lead.phone, 40);
  const email = clean(lead.email, 160);
  const message = clean(lead.message, 500);
  const digits = phone.replace(/\D/g, "");
  const row = (label: string, value: string, ltr = false) =>
    value
      ? `<tr><td style="padding:6px 10px;color:#8a7466;white-space:nowrap">${label}</td><td${ltr ? ' dir="ltr"' : ""} style="padding:6px 10px${ltr ? ";text-align:right" : ""}">${esc(value)}</td></tr>`
      : "";
  const scoreLine =
    opts.score && opts.score.tier
      ? `<tr><td style="padding:6px 10px;color:#8a7466;white-space:nowrap">דירוג</td><td style="padding:6px 10px"><b>${TIER_LABEL[opts.score.tier]}</b> · ${opts.score.score}${
          opts.score.reasons?.length ? `<br><span style="color:#8a7466;font-size:12px">${esc(opts.score.reasons.join(", "))}</span>` : ""
        }</td></tr>`
      : "";
  const button = (href: string, text: string) =>
    `<a href="${esc(href)}" style="background:#4a3221;color:#fff;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:bold;display:inline-block">${esc(text)}</a>`;
  const reply =
    lead.source === "whatsapp"
      ? button(`${SITE}/admin/whatsapp`, "מענה בוואטסאפ מהניהול")
      : email
        ? button(`mailto:${email}?subject=${encodeURIComponent("צילומים עם מיכל סיבוני")}`, `מענה במייל אל ${name || email}`)
        : digits
          ? button(`tel:${digits}`, `התקשרות אל ${name || phone}`)
          : "";
  const heading = opts.score?.tier ? `${opts.score.tier === "hot" ? "🔥 " : ""}ליד ${TIER_LABEL[opts.score.tier]}` : "ליד חדש";
  return `<div dir="rtl" style="direction:rtl;text-align:right;font-family:Arial,sans-serif;color:#4a3a30;max-width:600px;margin:auto;background:#faf6f1;padding:24px;border-radius:14px">
    <h2 style="margin:0 0 4px">${heading} · ${esc(LEAD_ALERT_LABEL[lead.source])}</h2>
    <p style="margin:0 0 14px;color:#8a7466">מקור שעד עכשיו לא שלח התראה.</p>
    <table style="border-collapse:collapse;width:100%;background:#fff;border-radius:10px">
      ${row("שם", name)}
      ${row("טלפון", phone, true)}
      ${row("מייל", email, true)}
      ${row(lead.source === "whatsapp" ? "ההודעה" : "איך הגיעה", message)}
      ${scoreLine}
    </table>
    ${reply ? `<p style="text-align:center;margin:20px 0 6px">${reply}</p>` : ""}
    ${opts.statusButtonsHtml ? `<div style="text-align:center">${opts.statusButtonsHtml}</div>` : ""}
    <p style="text-align:center;font-size:12px;color:#8a7466">לא נשלחה שום הודעה אוטומטית ללידה. כל הלידים: ${SITE}/admin/leads</p>
  </div>`;
}
