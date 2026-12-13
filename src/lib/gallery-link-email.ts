/**
 * The mail that sends a client the link to her private gallery (newborn and outdoor orders).
 *
 * Why this exists (owner, 2026-12-13: "למה מגיע לספאם ואיך לשפר" + "אותו ממשק בדיוק עם הצבעוניות והלוגו שלי"):
 * the test mail to a Gmail address landed in SPAM although SPF / DKIM / DMARC all passed — the code mail from the same
 * sender reached the inbox. The old body was almost only images (wordmark, hearts, signature and three buttons) plus a
 * long bare URL, and told the client "no password needed" without mentioning the code. This builder keeps the whole look
 * (the photographer shell with the wordmark, the heart divider, the signature GIF and her three buttons are added by
 * `applyStoredEmailDesign` exactly as before) and only changes the BODY: real readable text, three short steps, a real
 * HTML button in her brown, a small fallback link, a help line, and a clean plain-text twin.
 *
 * Pure (no imports of the heavy design module) so it can be unit tested. The caller wraps `html` with `withEmailHearts`.
 */

/** Her brand colours (see the brand-design-logo skill): button brown, button text cream, ink, soft brown. */
const BROWN = "#4a2f26";
const CREAM = "#f7f3ee";
const INK = "#5a4433";
const SOFT = "#8a6a52";

/** WhatsApp business line of the photographer brand (the number printed in her signature). */
export const GALLERY_HELP_PHONE = "053-418-1051";
export const GALLERY_HELP_WHATSAPP = "https://wa.me/972534181051";

/** What the admin-editable text says when nobody changed it (the link is a button now, so it is not in the text). */
export const DEFAULT_GALLERY_INTRO = "שלום {שם},\nהתמונות שלך מוכנות לצפייה ולבחירה 💗";

const CLOSING_LINE = "מחכה לבחירה שלך 💗";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Turns the (possibly customised) admin text into clean intro lines: the link itself is removed (it is the button now),
 * a colon left hanging after the removed link becomes a full stop, empty lines and the old closing line are dropped.
 */
export function galleryIntroLines(filledText: string, link: string): string[] {
  const lines = filledText
    .split(link)
    .join("")
    .split(/\r?\n/)
    .map((l) => l.replace(/[:：]\s*$/, ".").trim())
    .filter((l) => l && l !== CLOSING_LINE && l !== "." && !/^https?:\/\/\S+$/.test(l));
  return lines;
}

export type GalleryLinkEmail = { html: string; text: string };

export function buildGalleryLinkEmail(opts: {
  /** The admin text with {שם} already filled in (the {קישור} placeholder may still hold the link). */
  filledText: string;
  link: string;
  /** Minutes the emailed sign-in code stays valid (same constant the code mail uses). */
  codeMinutes?: number;
}): GalleryLinkEmail {
  const { link } = opts;
  const minutes = opts.codeMinutes ?? 15;
  const intro = galleryIntroLines(opts.filledText, link);
  const introLines = intro.length ? intro : ["התמונות שלך מוכנות לצפייה ולבחירה 💗"];

  const steps = [
    "לוחצים על הכפתור «כניסה לגלריה».",
    `בפעם הראשונה בכל מכשיר מבקשים קוד כניסה. הוא נשלח לכתובת המייל הזו ותקף ל-${minutes} דקות.`,
    "צופים בתמונות ובוחרים את האהובות עליך.",
  ];

  const p = (s: string, extra = "") => `<p style="margin:0 0 10px;font-size:15px;line-height:1.8;color:${INK};${extra}">${s}</p>`;
  const html = `<div dir="rtl" style="direction:rtl;text-align:right;font-family:Arial,Helvetica,sans-serif;color:${INK}">
  ${introLines.map((l) => p(esc(l))).join("\n  ")}
  <table role="presentation" dir="rtl" align="center" cellpadding="0" cellspacing="0" style="margin:18px auto 16px"><tr><td align="center" bgcolor="${BROWN}" style="background:${BROWN};border-radius:26px"><a href="${esc(link)}" style="display:inline-block;padding:14px 40px;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;line-height:1.2;color:${CREAM};text-decoration:none;border-radius:26px">כניסה לגלריה</a></td></tr></table>
  <p style="margin:0 0 6px;font-size:14px;font-weight:bold;color:${BROWN}">כך נכנסים:</p>
  <ol style="margin:0 0 14px;padding:0 22px 0 0;font-size:14px;line-height:1.8;color:${INK}">
    ${steps.map((s) => `<li style="margin:0 0 4px">${esc(s)}</li>`).join("\n    ")}
  </ol>
  ${p(`לא מצליחים להיכנס? כתבו לי בוואטסאפ: <a href="${GALLERY_HELP_WHATSAPP}" dir="ltr" style="color:${BROWN};font-weight:bold;text-decoration:underline">${GALLERY_HELP_PHONE}</a>`, "font-size:14px")}
  <p style="margin:0 0 12px;font-size:12px;line-height:1.7;color:${SOFT}">אם המייל הגיע לתיקיית הספאם, כדאי ללחוץ «לא ספאם» כדי שגם הקוד יגיע בלי עיכוב.</p>
  <p style="margin:0 0 4px;font-size:12px;line-height:1.7;color:${SOFT};text-align:center">אם הכפתור לא נפתח, אפשר להעתיק את הקישור לדפדפן:<br><a href="${esc(link)}" dir="ltr" style="color:${SOFT};word-break:break-all">${esc(link)}</a></p>
  ${p(CLOSING_LINE, "text-align:center;margin-top:12px")}
</div>`;

  const text = [
    ...introLines,
    "",
    "לכניסה לגלריה:",
    link,
    "",
    "כך נכנסים:",
    ...steps.map((s, i) => `${i + 1}. ${s.replace(/[«»]/g, '"')}`),
    "",
    `לא מצליחים להיכנס? כתבו לי בוואטסאפ: ${GALLERY_HELP_PHONE} (${GALLERY_HELP_WHATSAPP})`,
    "אם המייל הגיע לתיקיית הספאם, כדאי ללחוץ \"לא ספאם\" כדי שגם הקוד יגיע בלי עיכוב.",
    "",
    CLOSING_LINE.replace(" 💗", ""),
    `מיכל סיבוני · צילומי ניו בורן ומשפחה · ${GALLERY_HELP_PHONE} · michalsiboni.co.il`,
  ].join("\n");

  return { html, text };
}

/**
 * The sign-in code mail. The code is big, and under it sits a real button that opens the gallery with the code already
 * filled in (`?code=`) — one tap and she is in, nothing to type (owner 2026-12-13: "במקום קישור תעשה כפתור", and the
 * code step used to disappear when she left the page to read the mail). `link` is the plain gallery address.
 * Returns only the inner body: the caller wraps `html` with `buildBrandedMailHtml` and passes `text` as the plain part.
 */
export function buildGalleryCodeEmail(opts: { name?: string | null; code: string; link: string; minutes: number }): GalleryLinkEmail {
  const { code, minutes } = opts;
  const name = (opts.name ?? "").trim();
  const oneTap = `${opts.link}${opts.link.includes("?") ? "&" : "?"}code=${code}`;
  const hello = name ? `שלום ${esc(name)},` : "שלום,";
  const html = `<div dir="rtl" style="direction:rtl;text-align:center;font-family:Arial,Helvetica,sans-serif;color:${INK}">
  <p style="margin:0 0 6px;font-size:15px;line-height:1.8">${hello}</p>
  <p style="margin:0 0 12px;font-size:14px;line-height:1.8">זה הקוד לכניסה לגלריית התמונות שלך:</p>
  <div dir="ltr" style="margin:0 0 4px;font-size:36px;letter-spacing:8px;font-weight:bold;color:${SOFT}">${esc(code)}</div>
  <p style="margin:0 0 14px;font-size:12px;line-height:1.7;color:${SOFT}">הקוד בתוקף ל-${minutes} דקות.</p>
  <table role="presentation" dir="rtl" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 14px"><tr><td align="center" bgcolor="${BROWN}" style="background:${BROWN};border-radius:26px"><a href="${esc(oneTap)}" style="display:inline-block;padding:14px 40px;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;line-height:1.2;color:${CREAM};text-decoration:none;border-radius:26px">כניסה לגלריה</a></td></tr></table>
  <p style="margin:0 0 6px;font-size:13px;line-height:1.7;color:${INK}">לוחצים על הכפתור וממשיכים ישר לגלריה, בלי להקליד כלום. אפשר גם להקליד את הקוד בעמוד הכניסה.</p>
  <p style="margin:0;font-size:12px;line-height:1.7;color:${SOFT}">אם לא ביקשת קוד, אפשר להתעלם מהמייל.</p>
</div>`;
  const text = [
    name ? `שלום ${name},` : "שלום,",
    "",
    `קוד הכניסה לגלריה שלך: ${code}`,
    `הקוד בתוקף ל-${minutes} דקות.`,
    "",
    "כניסה ישירה בלחיצה אחת, בלי להקליד:",
    oneTap,
    "",
    "אם לא ביקשת קוד, אפשר להתעלם מהמייל.",
  ].join("\n");
  return { html, text };
}
