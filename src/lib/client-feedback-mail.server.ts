// Server-only: the e-mail Michal gets every time someone answers the client quiz (/feedback) of the STUDIO site.
// RTL Hebrew, the Sweetbaby studio look (buildStudioMailHtml: logo, studio signature + buttons at the bottom), who answered +
// every answer she gave, Hebrew date in letters only. Sending never breaks saving the answer: the caller catches errors.
// The subject says "(סטודיו)" so it is easy to tell apart from the photographer site's mail (same recipient).
import { ADDON_NONE, FOUND_LABEL, MISSING_NONE, PRICE_LABEL, RATING_LABEL, type CleanFeedback } from "./client-feedback";
import { hebrewDate } from "./hebrew-date";
import { buildStudioMailHtml } from "./email-draft-design";

export const FEEDBACK_MAIL_TO = "m0548529277@gmail.com";
const SITE = "https://sweetbabyphoto.shop";

const FOREST = "#2d3d2b";
const MUTED = "#7a6a5f";
const GOLD = "#b8893e";
const BOX = "#ffffff";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** `date` = "yyyy-mm-dd" and `time` = "HH:MM", both in Israel. */
export type FeedbackMailWhen = { date: string; time: string };

const weekday = (iso: string) => new Intl.DateTimeFormat("he-IL", { weekday: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));

const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

/** One labelled answer; `html` is already escaped. */
const qa = (label: string, html: string) =>
  `<tr><td style="padding:11px 0;border-bottom:1px solid #e6d8c8;text-align:right"><div style="font-size:13px;color:${MUTED};margin-bottom:3px">${label}</div><div style="font-size:16px;line-height:1.7;color:${FOREST}">${html}</div></td></tr>`;

const quote = (text: string) =>
  `<div style="margin-top:6px;background:${BOX};border-radius:10px;padding:10px 14px;white-space:pre-line">${esc(text)}</div>`;

/** The chosen chips, minus the "nothing" answers (they say nothing worth a row, but a row with only that is kept). */
const tagsLine = (tags: string[]) => esc(tags.join(" · "));

/** Pure: builds the subject and the full studio-designed HTML (no network, no database). */
export function buildStudioFeedbackMail(f: CleanFeedback, when: FeedbackMailWhen): { subject: string; html: string } {
  const name = (f.name ?? "").replace(/\s+/g, " ").trim();
  const shownName = name || "לא כתבה שם";
  const rating = f.rating && f.rating >= 1 && f.rating <= 5 ? f.rating : null;

  const rows: string[] = [];
  if (rating) {
    rows.push(qa("הדירוג", `<span style="color:${GOLD};font-size:20px;letter-spacing:2px">${stars(rating)}</span> &nbsp;${rating}/5 · ${esc(RATING_LABEL[rating] ?? "")}`));
  }

  const liked = [f.liked.length ? tagsLine(f.liked) : "", f.likedText ? quote(f.likedText) : ""].join("");
  if (liked) rows.push(qa("מה הרגיש לה טוב", liked));

  const missing = [f.missing.length ? tagsLine(f.missing) : "", f.missingText ? quote(f.missingText) : ""].join("");
  if (missing) rows.push(qa(f.missing.length === 1 && f.missing[0] === MISSING_NONE && !f.missingText ? "מה היה חסר" : "מה היה חסר או הפריע", missing));

  const addons = [f.addons.length ? tagsLine(f.addons) : "", f.addonOther ? quote(f.addonOther) : ""].join("");
  if (addons) rows.push(qa(f.addons.length === 1 && f.addons[0] === ADDON_NONE && !f.addonOther ? "תוסף שהיה משדרג" : "איזה תוסף היה משדרג לה את החוויה", addons));

  if (f.price) {
    const label = PRICE_LABEL[f.price] ?? "";
    rows.push(
      qa(
        "והמחיר?",
        esc(label) + (f.priceTarget ? `<div style="margin-top:4px;color:${MUTED}">מחיר שהיה מרגיש לה נכון: ${esc(f.priceTarget)}</div>` : ""),
      ),
    );
  }

  if (f.found) {
    const label = FOUND_LABEL[f.found] ?? "";
    rows.push(qa("איך הגיעה אלינו", esc(label) + (f.found === "other" && f.foundOther ? ` · ${esc(f.foundOther)}` : "")));
  }

  if (f.comment) rows.push(qa("הערה או תגובה", quote(f.comment)));

  const consent = f.consent
    ? `<p style="margin:16px 0 0;background:#eaf1e4;border-radius:10px;padding:10px 14px;font-size:15px;color:${FOREST}">✅ הסכימה שתפרסמי את מה שכתבה באתר.</p>`
    : "";

  const nameTip = name
    ? ""
    : `<p style="margin:14px 0 0;font-size:13px;line-height:1.6;color:${MUTED}">השם בשאלון לא חובה. כדי שתדעי מי ענתה, אפשר לשלוח לכל לקוחה קישור עם השם בסוף הכתובת, למשל <span dir="ltr">${SITE}/feedback?n=רחל</span>, והשם יתמלא לבד.</p>`;

  const manage = `<p style="margin:24px 0 6px;text-align:center"><a href="${SITE}/admin/feedback" style="display:inline-block;background:${FOREST};border-radius:999px;padding:13px 36px;color:#ffffff;text-decoration:none;font-size:16px">לכל חוות הדעת</a></p>`;

  const heb = hebrewDate(`${when.date}T12:00:00Z`);
  const dateLine = `יום ${weekday(when.date)}${heb ? `, ${heb}` : ""} · ${esc(when.time)}`;

  const inner = `<div style="text-align:center;margin:0 0 6px">
<div style="font-size:26px;line-height:1.3;color:${FOREST}">${esc(shownName)}</div>
<div style="font-size:14px;color:${MUTED};margin-top:3px">${dateLine}</div></div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="rtl" style="margin-top:12px">${rows.join("")}</table>
${consent}${nameTip}${manage}`;

  const html = buildStudioMailHtml({ title: "חוות דעת חדשה מהשאלון", innerHtml: inner });
  const subjectName = name.slice(0, 40) || "ללא שם";
  return { subject: `חוות דעת חדשה (סטודיו) · ${subjectName}${rating ? ` · ${rating}/5` : ""}`, html };
}

/** Builds and sends the mail to Michal. Returns false (never throws on a mail problem) when Gmail did not send it. */
export async function sendFeedbackMail(f: CleanFeedback): Promise<boolean> {
  const { israelNow } = await import("./availability.server");
  const { sendGmail } = await import("@/integrations/google/gmail.server");
  const now = israelNow();
  const { subject, html } = buildStudioFeedbackMail(f, { date: now.date, time: now.time });
  return sendGmail({ to: FEEDBACK_MAIL_TO, subject, html });
}
