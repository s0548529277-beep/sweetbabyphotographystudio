// Mail to the owner when a customer's WhatsApp message stays unanswered for an hour (owner request 2026-12-09).
// Called by the scheduler route (/api/send-booking-reminders, every 15 minutes, nothing between 01:00 and 07:00).
// The rules live in whatsapp-unanswered.ts (pure, tested); this file reads the newest messages, mails ONE message that lists
// every conversation that just crossed the hour, and remembers the reported messages in app_settings so none is mailed twice.
// Does nothing while the options-center switch "whatsapp_unanswered_alert" is off, and not around Shabbat (isQuietForMail).
import { isOwnerTestContact } from "@/lib/lead-exclusions";
import { isQuietForMail } from "@/lib/mail-quiet-hours";
import { findUnanswered, unansweredSubject, waitedHe, type UnansweredItem, type UnansweredRow } from "@/lib/whatsapp-unanswered";

const TO = "m0548529277@gmail.com";
const STATE_KEY = "whatsapp_unanswered_state";
const SITE = "https://sweetbabyphoto.shop";
const KEEP_IDS = 300;

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

export function renderUnansweredHtml(items: UnansweredItem[]): string {
  const rows = items
    .map((i) => {
      const preview = esc(i.preview.length > 400 ? `${i.preview.slice(0, 400)}…` : i.preview);
      return `<div style="border:1px solid #e3d6c4;border-radius:12px;padding:12px 14px;margin:10px 0;background:#fff">
<div style="font-size:15px;font-weight:bold;color:#2d3d2b">${esc(i.name)} <span style="font-weight:normal;color:#6b6b6b;font-size:12px" dir="ltr">${esc(i.phone)}</span></div>
<div style="font-size:12px;color:#8a6a50;margin:2px 0 6px">ממתינה כבר ${esc(waitedHe(i.waitedMinutes))}</div>
<div style="font-size:14px;line-height:1.6;color:#3e3029;white-space:pre-line">${preview || "—"}</div>
<div style="margin-top:8px"><a href="${SITE}/admin/whatsapp?phone=${encodeURIComponent(i.phone)}" style="display:inline-block;background:#2d3d2b;color:#fff;text-decoration:none;font-size:13px;padding:6px 16px;border-radius:14px;margin-left:6px">לענות באתר</a><a href="https://wa.me/${encodeURIComponent(i.phone)}" style="display:inline-block;border:1px solid #2d3d2b;color:#2d3d2b;text-decoration:none;font-size:13px;padding:5px 15px;border-radius:14px">לפתוח בוואטסאפ</a></div>
</div>`;
    })
    .join("");
  return `<div dir="rtl" style="direction:rtl;text-align:right;font-family:Arial,sans-serif;max-width:620px;margin:auto">
<p style="font-size:15px;color:#3e3029;margin:0 0 6px">${items.length === 1 ? "לקוחה כתבה בוואטסאפ ועוד לא נענתה במשך שעה:" : "לקוחות כתבו בוואטסאפ ועוד לא נענו במשך שעה:"}</p>
${rows}
<p style="font-size:12px;color:#6b6b6b">הבוט לא ענה להודעות האלה, או שהשיחה הועברה אלייך, או שתשובה שנשלחה נכשלה ולא הגיעה אליה. אפשר לכבות את ההתראה הזאת ב״מרכז אפשרויות״ בניהול.</p>
</div>`;
}

export async function runWhatsAppUnansweredAlert(): Promise<Record<string, unknown>> {
  const { isSiteOptionOn } = await import("@/lib/site-options.server");
  if (!(await isSiteOptionOn("whatsapp_unanswered_alert"))) return { skipped: "off" };
  if (isQuietForMail()) return { skipped: "quiet" };

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data: msgs, error } = await db
    .from("whatsapp_messages")
    .select("id, phone, contact_name, direction, body, media_type, media_filename, media_mime, media_summary, sent_by, status, created_at")
    .order("created_at", { ascending: false })
    .limit(400);
  if (error) throw new Error(error.message);

  const { data: stateRow } = await db.from("app_settings").select("value").eq("key", STATE_KEY).maybeSingle();
  let reported: string[] = [];
  try {
    const v = JSON.parse(stateRow?.value || "{}");
    if (Array.isArray(v.ids)) reported = v.ids.filter((x: unknown) => typeof x === "string");
  } catch {
    reported = [];
  }

  const found = findUnanswered((msgs ?? []) as UnansweredRow[], new Set(reported));
  // The mail shows the same name as /admin/whatsapp (typed by hand > WhatsApp name > saved record). Best effort: without it the
  // name from the message itself (or the number) stays.
  let named = found;
  if (found.length) {
    try {
      const { resolveWhatsAppNames } = await import("@/lib/whatsapp-names-resolve.server");
      const { phoneKey } = await import("@/lib/whatsapp-names");
      const names = await resolveWhatsAppNames(found.map((i) => i.phone), (msgs ?? []) as UnansweredRow[]);
      named = found.map((i) => ({ ...i, name: names.get(phoneKey(i.phone))?.name ?? i.name }));
    } catch (e) {
      console.warn("[SWEETBABY] whatsapp unanswered: name lookup failed", (e as Error)?.message ?? e);
    }
  }
  const items = named.filter(
    // the owner and her husband try the line themselves — never an alert
    (i) => !isOwnerTestContact({ name: i.name, phone: i.phone }),
  );
  if (items.length === 0) return { sent: false, reason: "nothing_waiting" };

  const { sendGmailDetailed } = await import("@/integrations/google/gmail.server");
  const res = await sendGmailDetailed({
    to: TO,
    subject: unansweredSubject(items),
    html: renderUnansweredHtml(items),
    fromName: "Sweetbaby · וואטסאפ",
  });
  if (!res.ok) return { sent: false, reason: "send_failed", count: items.length };

  const ids = [...reported, ...items.map((i) => i.messageId)].slice(-KEEP_IDS);
  await db.from("app_settings").upsert({ key: STATE_KEY, value: JSON.stringify({ at: new Date().toISOString(), ids }), updated_at: new Date().toISOString() });
  return { sent: true, count: items.length };
}
