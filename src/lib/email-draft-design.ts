/**
 * Designed reply-draft templates for the site's automatic email assistant
 * (email-drafts.server.ts). Replaces the owner's Claude scheduled task
 * "טיוטות תשובה לכל פנייה" (2026-10-27) — same three brands, same price
 * lists, polished layout. Email-safe: tables + inline styles only, RTL.
 * The AI only writes the text (paragraphs / short lists); everything visual
 * is built here, so every draft looks the same and nothing is invented.
 */

import michalWordmark from "@/assets/michal-logo-wordmark.png";
import sweetbabyLogo from "@/assets/logo-green-hero.png";
import { heartImg, withEmailHearts, type HeartKind } from "@/lib/email-hearts";

// Absolute URLs — email clients can't resolve relative/build-hashed paths
// (same approach as the contract emails, photoContract.ts).
/** "MICHAL SIBONI" as an image in the SAME font as the animated signature (Montserrat, light, wide-spaced) — mail clients ignore web fonts. */
const WORDMARK_IMG = `<div style="line-height:0"><img src="https://sweetbabyphoto.shop/email/michal-wordmark.png" alt="MICHAL SIBONI" width="250" style="width:250px;max-width:75%;height:auto;border:0;display:inline-block"></div>`;
const MICHAL_LOGO_URL = `https://sweetbabyphoto.shop${michalWordmark}`;
// Michal's FIXED email signature (the animated GIF from her Gmail signature: circle photo + "MICHAL SIBONI",
// phone, mail, site and services) — re-coloured to the card colour below by scripts/make-email-signature-gif.py
// (source: Drive "michal-siboni-signature-final-cream2.gif"; first frame = a finished frame for Outlook / blocked
// images). Under it come her three signature buttons, exactly as in her Gmail signature.
const SIGNATURE_GIF_URL = "https://sweetbabyphoto.shop/email/michal-signature.gif";
const STUDIO_SIGNATURE_GIF_URL = "https://sweetbabyphoto.shop/email/studio-signature.gif";
const STUDIO_WAZE = "https://waze.com/ul?q=%D7%AA%D7%9C%D7%9E%D7%95%D7%93%20%D7%99%D7%A8%D7%95%D7%A9%D7%9C%D7%9E%D7%99%2024%2C%20%D7%91%D7%99%D7%AA%20%D7%A9%D7%9E%D7%A9&navigate=yes";
const SITE_PHONE = "053-418-1051";
/** The sleep consultant of the birth-basket arrangement; shown at the bottom of the birth-basket mails (owner, 2026-12-17). */
export const SHULAMIT_PHONE = "052-712-6888";
const SITE_MAIL = "m0548529277@gmail.com";
const SIG_BROWN = "#3e3029";
const SIG_CREAM = "#f7f3ee";
const STUDIO_LOGO_URL = `https://sweetbabyphoto.shop${sweetbabyLogo}`;

export type DraftBrand = "photographer" | "studio" | "general";
export type PriceList = "newborn" | "outdoor" | "lifestyle" | "both" | "none";

type Theme = {
  pageBg: string;
  cardBg: string;
  border: string;
  headerBg: string;
  wordmark: string;
  accent: string;
  text: string;
  soft: string;
  highlight: string;
};

const THEMES: Record<DraftBrand, Theme> = {
  // Contract-email palette (owner liked it, 2026-10-30), softened 2026-11-04: a light sand frame instead of
  // the full brown one. Personal ("general") replies use the same look. cardBg is Michal's brand cream
  // (#f7f3ee) and must equal the colour the signature GIF was re-coloured to (scripts/make-email-signature-gif.py).
  photographer: {
    pageBg: "#e8dccb",
    cardBg: "#f7f3ee",
    border: "#e2cfb6",
    headerBg: "",
    wordmark: "#c23b6d",
    accent: "#c23b6d",
    text: "#5a4433",
    soft: "#8a6a52",
    highlight: "#fbeef2",
  },
  studio: {
    pageBg: "#2d3d2b",
    cardBg: "#f8ede4",
    border: "#e3cfc0",
    headerBg: "",
    wordmark: "#1c3a2e",
    accent: "#2d3d2b",
    text: "#2d3d2b",
    soft: "#6b5a4c",
    highlight: "#f3ddd2",
  },
  general: {
    pageBg: "#f7f7f7",
    cardBg: "#ffffff",
    border: "#e5e5e5",
    headerBg: "",
    wordmark: "#333333",
    accent: "#333333",
    text: "#333333",
    soft: "#777777",
    highlight: "#f3f3f3",
  },
};

const FONT = "Arial,Helvetica,sans-serif";

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * The AI's body text → safe HTML. Supported: blank-line paragraphs,
 * lines starting with "- " → bullet list, "## title" → small heading,
 * "> text" → highlighted box, **bold**. Everything else is escaped.
 */
export function bodyToHtml(body: string, t: Theme): string {
  const blocks = body.replace(/\r/g, "").split(/\n{2,}/);
  const WRAP = "overflow-wrap:anywhere;word-break:break-word;";
  const inline = (s: string) =>
    esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      // placeholders for the owner ("[[מיכל: …]]") are shown as a highlighted note, never as mail text
      .replace(
        /\[\[(.+?)\]\]/g,
        `<span style="background:#fff3c4;color:#7a5a00;border-radius:6px;padding:1px 6px;font-weight:bold">✎ לפני שליחה: $1</span>`,
      )
      // long links wrap instead of running off the card
      .replace(
        /(https?:\/\/[^\s<]+)/g,
        `<a href="$1" style="color:${t.accent};${WRAP}direction:ltr;unicode-bidi:isolate">$1</a>`,
      );
  return blocks
    .map((b) => {
      const lines = b.split("\n").filter((l) => l.trim());
      if (!lines.length) return "";
      if (lines.every((l) => /^\s*[-•]\s+/.test(l))) {
        return `<ul style="padding-right:20px;margin:6px 0 12px">${lines
          .map((l) => `<li style="margin:3px 0">${inline(l.replace(/^\s*[-•]\s+/, ""))}</li>`)
          .join("")}</ul>`;
      }
      if (/^##\s+/.test(lines[0]) && lines.length === 1) {
        return `<h3 style="color:${t.accent};font-size:17px;margin:20px 0 6px;font-family:${FONT}">${inline(lines[0].replace(/^##\s+/, ""))}</h3>`;
      }
      if (lines.every((l) => /^>\s?/.test(l))) {
        return `<div style="background:${t.highlight};border-radius:12px;padding:12px 16px;margin:12px 0">${lines
          .map((l) => inline(l.replace(/^>\s?/, "")))
          .join("<br>")}</div>`;
      }
      return `<p style="margin:0 0 12px;${WRAP}">${lines.map(inline).join("<br>")}</p>`;
    })
    .join("");
}

export type Pkg = { name: string; price: string; lines: string[]; featured?: boolean };

export const NEWBORN: { title: string; note: string; pkgs: Pkg[]; addons: string } = {
  title: "מחירון ניו בורן",
  note: "בצילומים נחליט על סוג האווירה, אביזרים וביגוד לפי הטעם שלך, כך שהבייבי יהיה מובלט בצורה נעימה ורכה עד ליצירת תמונה מושלמת.",
  pkgs: [
    { name: "חבילה מיני", price: "970₪", lines: ["2 סטים", "8 תמונות מעובדות", "קולאז׳ מעוצב"] },
    {
      name: "חבילה מפנקת",
      price: "1,300₪",
      lines: ["3 סטים", "12 תמונות מעובדות", "סט הורים / אחים", "קולאז׳ מעוצב", "אלבום"],
      featured: true,
    },
    {
      name: "חבילה חלומית",
      price: "1,650₪",
      lines: ["4 סטים", "15 תמונות מעובדות", "סט הורים", "סט אחים", "קולאז׳ מעוצב", "אלבום"],
    },
  ],
  addons: "תוספות: אלבום 280₪ · תמונה נוספת 40₪ · תוספת צילומי אחים 200₪",
};

export const OUTDOOR: { title: string; note: string; pkgs: Pkg[]; addons: string } = {
  title: "מחירון צילומי חוץ וסטודיו",
  note: "משפחה, חלאקה, גיל שנה וילדים — בסטודיו או בחוץ.",
  pkgs: [
    { name: "קסם", price: "1,250₪", lines: ["3 סשנים", "15 תמונות מעובדות בעיבוד אומנותי", "כל התמונות באיכות", "קולאז׳ מעוצב"] },
    {
      name: "פופולארית",
      price: "1,750₪",
      lines: ["שיחת סטיילינג", "4 סשנים", "25 תמונות מעובדות בעיבוד אומנותי", "כל התמונות באיכות", "קולאז׳ מעוצב", "אלבום דיגיטלי, כריכת בוק 21/56"],
      featured: true,
    },
    {
      name: "חלום",
      price: "2,350₪",
      lines: ["5 סשנים — חוץ + סטודיו", "30 תמונות מעובדות בעיבוד אומנותי", "כל התמונות באיכות", "קולאז׳ מעוצב", "אלבום דיגיטלי, כריכת בוק 21/56"],
    },
  ],
  addons: "צילום שאינו בחבילה — בהתאמה אישית, בפנייה.",
};

/**
 * The lifestyle price list (owner's third price-list image, 2026-12-05; the same three packages as in Frame, frame-studio/src/lib/content.ts).
 * "Middle package featured" follows the other two lists: the owner's image was not available to check which one she marks.
 */
export const LIFESTYLE: typeof NEWBORN = {
  title: "מחירון לייף סטייל",
  note: "רגעים טבעיים בלי פוזות, כמו שזה קורה אצלכם.",
  pkgs: [
    { name: "חבילה א׳", price: "1,250₪", lines: ["גלריה של 30 תמונות", "2 לוקים"] },
    { name: "חבילה ב׳", price: "1,900₪", lines: ["גלריה של 100 תמונות", "3 לוקים"], featured: true },
    {
      name: "חבילה ג׳",
      price: "2,500₪",
      lines: ["גלריה של 150 תמונות", "4 לוקים", "2 קולאזים", "קליפ מהצילומים", "הדפסה 50×70 ס״מ", "אלבום עם התמונות"],
    },
  ],
  addons: "צילום שאינו בחבילה — בהתאמה אישית, בפנייה.",
};

export const PKG_LABELS: Record<string, string[]> = {
  newborn: ["MINI", "PAMPER", "LUXURY"],
  outdoor: ["MAGIC", "POPULAR", "DREAM"],
  lifestyle: ["PACKAGE A", "PACKAGE B", "PACKAGE C"],
};

/**
 * Photographer price list in the style of the owner's newborn price-list image (11-08): an arched photo on top of
 * every card, a small English label, the package name, a thin divider, the contents and a boxed price; the
 * featured card is dark brown with cream text. Cards are inline-blocks (not table cells) so on a phone they wrap.
 * Photos from `/email/newborn-card-*.jpg` are already cut into an arch (corners = card colour); any other photo
 * gets the arch from CSS (fixed height + big top radius). Without a photo the card starts at the label.
 */
function priceBlock(list: typeof NEWBORN, t: Theme, kind: keyof typeof PKG_LABELS = "newborn", photos: string[] = []): string {
  const DARK = "#4a3a2e";
  const CREAM = "#f7f3ee";
  const card = (p: Pkg, i: number) => {
    const f = !!p.featured;
    const fg = f ? CREAM : t.text;
    const photo = photos.length ? photos[i % photos.length] : "";
    const baked = photo.includes("/email/newborn-card-") || photo.includes("/email/outdoor-card-");
    const label = (PKG_LABELS[kind] ?? [])[i] ?? "";
    const img = photo
      ? `<tr><td style="padding:0;text-align:center;background:${CREAM}"><img src="${esc(photo)}" alt="" width="190"${baked ? "" : ' class="cp"'} style="width:100%;max-width:100%;${baked ? "height:auto;" : "height:170px;object-fit:cover;border-radius:999px 999px 0 0;"}display:block;border:0"></td></tr>`
      : "";
    return `<div class="pc" style="display:inline-block;vertical-align:top;width:31%;min-width:150px;box-sizing:border-box;padding:6px;direction:rtl;text-align:center;font-size:15px;line-height:1.5;-webkit-text-size-adjust:100%;text-size-adjust:100%">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${f ? DARK : "#fbf8f3"};border-radius:${photo ? "0 0" : "14px 14px"} 14px 14px;overflow:hidden">
      ${img}
      <tr><td style="padding:16px 10px 6px;text-align:center">
        ${label ? `<div dir="ltr" style="font-family:Helvetica,Arial,sans-serif;font-size:11px;line-height:1.5;letter-spacing:4px;color:${f ? "#d8c3a8" : t.soft}">${label}</div>` : ""}
        <div style="font-size:19px;line-height:1.4;color:${f ? CREAM : SIG_BROWN};margin-top:4px">${esc(p.name)}</div>
        <div style="height:1px;width:34px;background:${f ? "#d8c3a8" : "#c4a47e"};margin:11px auto"></div>
        ${p.lines.map((l) => `<div style="font-size:13px;color:${fg};line-height:1.8">${esc(l)}</div>`).join("")}
      </td></tr>
      <tr><td style="padding:10px 10px 20px;text-align:center">
        <span style="display:inline-block;white-space:nowrap;${f ? `background:${CREAM};color:${DARK};border:1px solid ${CREAM}` : `background:transparent;color:${DARK};border:1px solid ${DARK}`};font-size:19px;line-height:1.4;padding:7px 24px;border-radius:3px"><span style="font-size:15px;line-height:1.4">&#8362;</span> ${esc(p.price.replace(/[₪\s]/g, ""))}</span>
      </td></tr>
    </table>
  </div>`;
  };
  // On a phone (Gmail / Apple Mail honour this) every card takes the full width instead of a narrow strip.
  const phoneCss = `<style>@media only screen and (max-width:520px){.pc{width:100%!important;min-width:0!important}.pc img.cp{height:230px!important}}</style>`;
  const addons = list.addons.replace(/^תוספות:\s*/, "").split(" · ").join("  |  ");
  return `<div style="margin:26px 0 10px">${phoneCss}
    <div dir="ltr" style="text-align:center;font-family:Helvetica,Arial,sans-serif;font-size:11px;letter-spacing:5px;color:${t.soft}">${kind === "outdoor" ? "FAMILY &amp; KIDS" : kind === "lifestyle" ? "LIFESTYLE" : "NEWBORN"}</div>
    <h3 style="color:${SIG_BROWN};font-size:24px;font-weight:normal;margin:6px 0 6px;text-align:center;font-family:${FONT}">${esc(list.title)}</h3>
    <p style="margin:0 auto 14px;max-width:520px;text-align:center;font-size:13px;line-height:1.7;color:${t.soft}">${esc(list.note)}</p>
    <div dir="rtl" style="text-align:center;font-size:0;line-height:0;-webkit-text-size-adjust:100%">${list.pkgs.map(card).join("")}</div>
    <p style="margin:12px 0 0;text-align:center;font-size:12px;color:${t.soft};line-height:1.7">${esc(addons)}</p>
  </div>`;
}

function photoStrip(urls: string[], big: boolean): string {
  if (!urls.length) return "";
  if (big) {
    const rows: string[] = [];
    for (let i = 0; i < urls.length; i += 2) {
      rows.push(
        `<tr>${urls
          .slice(i, i + 2)
          .map(
            (u) =>
              `<td width="50%" style="padding:4px"><img src="${esc(u)}" alt="" width="260" style="width:100%;height:160px;object-fit:cover;border-radius:12px;display:block"></td>`,
          )
          .join("")}</tr>`,
      );
    }
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px">${rows.join("")}</table>`;
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr>${urls
    .slice(0, 4)
    .map(
      (u) =>
        `<td width="25%" style="padding:3px"><img src="${esc(u)}" alt="" width="140" style="width:100%;height:110px;object-fit:cover;border-radius:10px;display:block"></td>`,
    )
    .join("")}</tr></table>`;
}

const SIGNATURES: Record<DraftBrand, { name: string; lines: string[]; site?: { label: string; url: string } }> = {
  photographer: {
    name: "מיכל סיבוני",
    lines: ["צילומי ניו בורן ומשפחה", "053-418-1051"],
    site: { label: "michalsiboni.co.il", url: "https://michalsiboni.co.il" },
  },
  studio: {
    name: "סטודיו Sweetbaby · מיכל סיבוני",
    lines: ["תלמוד ירושלמי 24, בית שמש", "054-8529277"],
    site: { label: "sweetbabyphoto.shop", url: "https://sweetbabyphoto.shop" },
  },
  general: { name: "מיכל סיבוני", lines: ["053-418-1051"] },
};

export { RB_STUDIO, RB_MICHAL, RB2_STUDIO, RB2_MICHAL, RB_CSS } from "@/lib/email-design";
import { RB_STUDIO, RB_MICHAL, RB_CSS } from "@/lib/email-design";

/** Animated (colour-rotating) button image — e-mail clients ignore CSS animation, a GIF wrapped in a link works everywhere. */
function animBtn(href: string, gif: string, label: string): string {
  return `<td width="33%" align="center" valign="top" style="padding:0 2px;line-height:0"><a href="${href}" style="display:block;text-decoration:none"><img src="https://sweetbabyphoto.shop/email/${gif}" alt="${label}" width="160" height="50" style="width:100%;max-width:160px;height:auto;border:0;display:block;margin:0 auto"></a></td>`;
}

/** Three animated buttons in ONE row (a table: works in Gmail Android, which ignores percentage widths on inline links). */
function animBtnRow(...btns: string[]): string {
  return `<table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;table-layout:fixed"><tr>${btns.join("")}</tr></table>`;
}

/**
 * Michal's fixed e-mail signature (animated GIF + her three buttons), as one RTL block. Used by the reply drafts
 * AND by the site's automatic mails (reminders etc.) so every mail closes the same way.
 */
export function signatureBlockHtml(): string {
  return `<div style="line-height:0"><img src="${SIGNATURE_GIF_URL}" alt="MICHAL SIBONI · ${SITE_PHONE} · ${SITE_MAIL} · michalsiboni.co.il" width="560" style="width:100%;max-width:560px;height:auto;border:0;display:inline-block"></div>
      <div style="margin-top:14px;line-height:0">
        ${animBtnRow(animBtn("https://michalsiboni.co.il/", "btn-michal-gallery.gif", "לגלריה שלי"), animBtn("https://sweetbabyphoto.shop/", "btn-michal-site.gif", "לאתר הסטודיו"), animBtn(`mailto:${SITE_MAIL}`, "btn-michal-mail.gif", "שליחת מייל"))}
      </div>`;
}

/**
 * The photographer-site look (sand frame, cream card, MICHAL SIBONI wordmark, heart divider, pink heading) around
 * ready-made inner HTML — used by the site's automatic mails (reminders, payment, gallery nudge) so they match the
 * reply drafts, the photographer site and the newborn page. RTL is forced on every wrapper (Gmail strips the
 * attribute on <html>), and Michal's fixed signature closes the mail.
 */
export function buildBrandedMailHtml(opts: { title: string; innerHtml: string; tagline?: string }): string {
  const t = THEMES.photographer;
  const heartKind: HeartKind = "michal";
  const rtl = "direction:rtl;text-align:right";
  // Soft blush-to-sand gradient behind the card (solid colour first as the fallback for clients without gradients).
  const html = `<div dir="rtl" data-mail="photographer" style="background:#ecd0b8;background-image:linear-gradient(160deg,#f6d8d0 0%,#eccbb4 55%,#d9b898 100%);padding:12px 8px;${rtl}">${RB_CSS}
  <table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:${t.cardBg};border:1px solid #efe0d2;border-radius:12px;overflow:hidden;box-shadow:0 8px 28px rgba(120,86,60,0.16);font-family:${FONT};color:${t.text};${rtl}">
    <tr><td align="center" style="padding:30px 28px 6px">${WORDMARK_IMG}
      <div style="font-size:12px;letter-spacing:2px;color:${t.soft};margin-top:8px">${esc(opts.tagline ?? "צילומי ניו בורן ומשפחה")}</div></td></tr>
    <tr><td style="padding:6px 28px 0"><div style="border-top:1px solid ${t.soft}55;text-align:center;line-height:0"><span style="position:relative;top:-1px;background:${t.cardBg};padding:0 10px;color:${t.accent};font-size:12px;line-height:1">${heartImg(heartKind, 14)}</span></div></td></tr>
    <tr><td dir="rtl" style="padding:14px 34px 10px;font-size:15px;line-height:1.8;${rtl}">
      ${opts.title ? `<h2 style="margin:0 0 14px;text-align:center;font-size:21px;font-weight:bold;color:${SIG_BROWN};font-family:${FONT}">${esc(opts.title)}</h2>` : ""}
      ${opts.innerHtml}
    </td></tr>
    <tr><td style="padding:14px 28px 26px;font-size:13px;color:${t.soft};text-align:center;line-height:1.6">${signatureBlockHtml()}</td></tr>
  </table>
</div>`;
  return withEmailHearts(html, heartKind, 14);
}

/**
 * Studio-brand shell (thick gradient frame, Sweetbaby logo, studio colours, the colour-rotating studio signature and
 * three buttons: site / Waze / mail) around ready-made inner HTML — for the studio's own mails (props orders,
 * studio bookings). The photographer mails keep the thinner Michal look above.
 */
export function buildStudioMailHtml(opts: { title: string; innerHtml: string; thin?: boolean }): string {
  const t = THEMES.studio;
  const rtl = "direction:rtl;text-align:right";
  const btn = (href: string, label: string, primary = false) =>
    `<a href="${href}" style="display:inline-block;background:${primary ? t.accent : t.cardBg};color:${primary ? t.cardBg : t.accent};border:1px solid ${t.accent};font-family:Arial,sans-serif;font-size:14px;font-weight:bold;text-decoration:none;padding:9px 22px;border-radius:18px;white-space:nowrap;margin:4px">${label}</a>`;
  // thin = prepared drafts: NO background and NO padding around the card (not even white — owner 11-28), only a thin
  // border line on the card itself. The outer wrapper has no `padding:` on purpose: applyEmailDesignToHtml swaps the
  // first padding after the data-mail marker for the saved frame, and with no padding there it has nothing to swap.
  // The card's own spacing is the full original one (owner 11-28: keep the box as it was, only lighter files).
  const thin = !!opts.thin;
  const outer = thin
    ? "margin:0;"
    : "background:#e9dcc8;background-image:linear-gradient(160deg,#dfe8d3 0%,#f3d9d2 55%,#e9d3b9 100%);padding:26px 16px;";
  const cardFrame = thin
    ? "border:1px solid #d8c9b6;border-radius:14px;overflow:hidden;"
    : "border:1px solid #efddd0;border-radius:22px;overflow:hidden;box-shadow:0 8px 28px rgba(90,70,50,0.16);";
  const pad = { head: "28px 28px 6px", heart: "6px 28px 0", body: "14px 30px 10px", foot: "14px 20px 24px", logoH: 52, sigGap: 14 };
  const html = `<div dir="rtl" data-mail="studio" style="${outer}${rtl}">${RB_CSS}
  <table role="presentation" dir="rtl" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:${t.cardBg};${cardFrame}font-family:${FONT};color:${t.text};${rtl}">
    <tr><td align="center" style="padding:${pad.head}"><img src="${STUDIO_LOGO_URL}" alt="Sweetbaby" height="${pad.logoH}" style="height:${pad.logoH}px;width:auto;border:0">
      <div style="font-size:12px;letter-spacing:2px;color:${t.soft};margin-top:8px">סטודיו בוטיק לצילום · בית שמש</div></td></tr>
    <tr><td style="padding:${pad.heart}"><div style="border-top:1px solid ${t.soft}55;text-align:center;line-height:0"><span style="position:relative;top:-1px;background:${t.cardBg};padding:0 10px;font-size:12px;line-height:1">${heartImg("bot", 14)}</span></div></td></tr>
    <tr><td dir="rtl" style="padding:${pad.body};font-size:15px;line-height:1.8;${rtl}">
      ${opts.title ? `<h2 style="margin:0 0 14px;text-align:center;font-size:21px;font-weight:bold;color:${t.accent};font-family:${FONT}">${esc(opts.title)}</h2>` : ""}
      ${opts.innerHtml}
    </td></tr>
    <tr><td style="padding:${pad.foot};font-size:13px;color:${t.soft};text-align:center;line-height:1.6">
      <div style="line-height:0"><img src="${STUDIO_SIGNATURE_GIF_URL}" alt="Sweetbaby · תלמוד ירושלמי 24, בית שמש · 054-8529277" width="560" style="width:100%;max-width:560px;height:auto;border:0;display:inline-block"></div>
      <div style="margin-top:${pad.sigGap}px;line-height:0">${animBtnRow(animBtn("https://sweetbabyphoto.shop/", "btn-studio-site.gif", "לאתר הסטודיו"), animBtn(STUDIO_WAZE, "btn-studio-waze.gif", "ניווט בוויז"), animBtn("mailto:m0548529277@gmail.com", "btn-studio-mail.gif", "שליחת מייל"))}</div>
    </td></tr>
  </table>
</div>`;
  return withEmailHearts(html, "bot", 14);
}

/** A child in a stream — the hero photo of the outdoor / family price-list mails (a photo the site already shows). */
export const OUTDOOR_HERO_PHOTO = "https://sweetbabyphoto.shop/email/family-fish-water.jpg";

/** A built-in outdoor photo (a child in a wheelbarrow, from the owner's own gallery) that completes a strip with fewer than four photos. */
export const OUTDOOR_EXTRA_PHOTO = "https://sweetbabyphoto.shop/email/outdoor-photo-1.jpg";

/**
 * The photo strip above a family / outdoor price list: the owner's own photos first (up to four); when she has fewer than four, the
 * child-in-a-stream photo and one more built-in photo complete it to four, like the newborn drafts (owner 2026-12-15: "יש גם 4 תמונות
 * למעלה"). No photo at all -> only the single wide hero photo.
 */
export function outdoorStrip(family: string[]): { photos: string[]; heroPhoto: string | null } {
  const own = family.filter((u) => typeof u === "string" && (u.startsWith("http") || u.startsWith("/")) && u !== OUTDOOR_HERO_PHOTO && u !== OUTDOOR_EXTRA_PHOTO);
  if (!own.length) return { photos: [], heroPhoto: OUTDOOR_HERO_PHOTO };
  return { photos: [...own, OUTDOOR_HERO_PHOTO, OUTDOOR_EXTRA_PHOTO].slice(0, 4), heroPhoto: null };
}

/** The two people a birth-basket customer may need, with their numbers (owner, 2026-12-17: "תחזיר את מספרי מיכל ושולמית למיילים בהכנה אוטומטית, שיהיה את המספרים למטה"). */
export const BASKET_CONTACTS: Array<{ name: string; role: string; phone: string }> = [
  { name: "שולמית בן נאים", role: "יועצת שינה", phone: SHULAMIT_PHONE },
  { name: "מיכל סיבוני", role: "צלמת ניו בורן", phone: SITE_PHONE },
];

/** The small contact box at the bottom of a birth-basket mail (inside the card, above the signature). RTL, numbers kept left-to-right. */
export function basketContactBoxHtml(t: { border: string; text: string; soft: string; accent: string }): string {
  const rows = BASKET_CONTACTS.map(
    (c) =>
      `<div style="margin:3px 0"><strong>${esc(c.name)}</strong>, ${esc(c.role)}: <a href="tel:${c.phone.replace(/-/g, "")}" dir="ltr" style="color:${t.accent};text-decoration:none;white-space:nowrap">${esc(c.phone)}</a></div>`,
  ).join("");
  return `<div dir="rtl" style="margin:18px 0 4px;padding:12px 16px;background:#f8ece8;border:1px solid ${t.border};border-radius:12px;direction:rtl;text-align:right;font-size:14px;line-height:1.7;color:${t.text}"><div style="font-weight:bold;margin-bottom:4px;color:${t.accent}">לשאלות ולתיאום</div>${rows}</div>`;
}

/** The same box as plain text (the text/plain part of the mail). */
export function basketContactBoxText(): string {
  return `\nלשאלות ולתיאום:\n${BASKET_CONTACTS.map((c) => `${c.name}, ${c.role}: ${c.phone}`).join("\n")}\n`;
}

/**
 * The registration form of the birth-basket course (the link inside the owner's own "פרוספקט מימוש סל לידה" PDF, under
 * "רוצה להצטרף? לחצי כאן למילוי טופס הרשמה"). Verified from the PDF's link annotations on 2026-12-15.
 */
export const BIRTH_BASKET_FORM_URL = "https://forms.fillout.com/t/wLzp3NE7Asus";

export function buildDraftHtml(opts: {
  brand: DraftBrand;
  body: string;
  priceList?: PriceList;
  photos?: string[];
  bigPhotos?: boolean;
  /** Photos for the arched price-list cards (newborn / outdoor lists); no photo -> text-only cards. */
  cardPhotos?: { newborn?: string[]; outdoor?: string[]; lifestyle?: string[] };
  cta?: { label: string; url: string } | null;
  /** More buttons next to the main one (e.g. gallery + details + chat in the automatic first reply). */
  extraCtas?: Array<{ label: string; url: string }>;
  /**
   * Photographer brand only: close with the signature block shown in the site's footer (animated logo with
   * Michal's heart, tagline, phone, mail). ON by default for every photographer draft / reply (regular,
   * follow-up and automatic); pass `false` to fall back to the small static-logo signature.
   */
  siteSignature?: boolean;
  /** Raw HTML placed under the body / buttons, inside the card (e.g. the rotating-photos GIF). */
  extraHtml?: string;
  /** One wide photo above the text (photographer brand only), e.g. the child-in-a-stream photo of the outdoor mails. */
  heroPhoto?: string | null;
  /** Birth-basket mails (photographer brand): Shulamit's and Michal's phone numbers in a small box at the bottom of the card. */
  contactBox?: boolean;
}): string {
  // Personal replies ("general": suppliers, colleagues, everything else) look exactly like the photographer's
  // — soft contract-style frame, Michal's animated signature logo, her heart. Only the studio brand differs.
  const look: DraftBrand = opts.brand === "general" ? "photographer" : opts.brand;
  const useSiteSig = look === "photographer" && opts.siteSignature !== false;
  const t = THEMES[look];
  const sig = SIGNATURES[look];
  // Michal's own heart for every photographer / personal mail, the bot's colourful heart for the studio.
  const heartKind: HeartKind = look === "photographer" ? "michal" : "bot";
  const logo = (h: number) =>
    look === "photographer"
      ? `<img src="${MICHAL_LOGO_URL}" alt="מיכל סיבוני" height="${h}" style="height:${h}px;width:auto;border:0">`
      : look === "studio"
        ? `<img src="${STUDIO_LOGO_URL}" alt="Sweetbaby" height="${h}" style="height:${h}px;width:auto;border:0">`
        : "";
  // Personal replies: no big logo on top (it would repeat the signature) — the signature logo closes the mail.
  const header = opts.brand === "general" ? "" : `<tr><td align="center" style="padding:30px 28px 6px">${
    look === "studio"
      ? logo(52)
      : `${WORDMARK_IMG}`
  }
          <div style="font-size:12px;letter-spacing:2px;color:${t.soft};margin-top:8px">${
            look === "studio" ? "סטודיו בוטיק לצילום · בית שמש" : "צילומי ניו בורן ומשפחה"
          }</div></td></tr>`;
  const heart = `<tr><td style="padding:6px 28px 0"><div style="border-top:1px solid ${t.soft}55;text-align:center;line-height:0"><span style="position:relative;top:-1px;background:${t.cardBg};padding:0 10px;color:${t.accent};font-size:12px;line-height:1">${heartImg(heartKind, 14)}</span></div></td></tr>`;
  const lists =
    opts.brand === "photographer" && opts.priceList && opts.priceList !== "none"
      ? (opts.priceList === "newborn" || opts.priceList === "both" ? priceBlock(NEWBORN, t, "newborn", opts.cardPhotos?.newborn) : "") +
        (opts.priceList === "outdoor" || opts.priceList === "both" ? priceBlock(OUTDOOR, t, "outdoor", opts.cardPhotos?.outdoor) : "") +
        (opts.priceList === "lifestyle" ? priceBlock(LIFESTYLE, t, "lifestyle", opts.cardPhotos?.lifestyle) : "")
      : "";
  const ctaButtons = [...(opts.cta ? [opts.cta] : []), ...(opts.extraCtas ?? [])];
  const cta = ctaButtons.length
    ? `<div style="text-align:center;margin:20px 0 6px">${ctaButtons
        .map(
          (c) =>
            `<a class="rb" href="${esc(c.url)}" style="display:inline-block;background:${look === "studio" ? "#f5d5cf" : "#4a2f26"};background-image:${look === "studio" ? RB_STUDIO : RB_MICHAL};color:${look === "studio" ? "#2d3d2b" : "#ffffff"};padding:11px 26px;border-radius:24px;text-decoration:none;font-weight:bold;margin:4px">${esc(c.label)}</a>`,
        )
        .join("")}</div>`
    : "";
  const photos = opts.brand === "photographer" ? photoStrip(opts.photos ?? [], !!opts.bigPhotos) : "";
  const hero =
    opts.brand === "photographer" && opts.heroPhoto
      ? `<div style="margin:0 0 16px"><img src="${esc(opts.heroPhoto)}" alt="" width="520" style="width:100%;max-width:100%;height:auto;max-height:300px;object-fit:cover;border-radius:12px;display:block;border:0"></div>`
      : "";
  // Studio drafts use the same new studio shell as the order / booking mails (thick gradient frame, Sweetbaby
  // logo, animated studio signature + buttons).
  if (look === "studio") return buildStudioMailHtml({ title: "", innerHtml: `${bodyToHtml(opts.body, t)}${cta}`, thin: true });
  const branded = true;
  // No background and no padding around the card — not even white (owner 11-28). The outer wrapper deliberately has no
  // `padding:` (applyEmailDesignToHtml would swap the first one after the marker for the saved frame).
  const html = `<div dir="rtl" data-mail="${look}" style="margin:0;direction:rtl">${RB_CSS}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:${t.cardBg};border:1px solid #d8c9b6;border-radius:14px;overflow:hidden;font-family:${FONT};color:${t.text};direction:rtl;text-align:right">
    ${header}
    <tr><td style="padding:${opts.brand === "general" ? "30px 34px 10px" : "18px 34px 10px"};font-size:15px;line-height:1.8">
      ${hero}
      ${photos}
      ${bodyToHtml(opts.body, t)}
      ${lists}
      ${cta}
      ${opts.extraHtml ?? ""}
      ${opts.contactBox && opts.brand !== "studio" ? basketContactBoxHtml(t) : ""}
    </td></tr>
    ${heart}
    <tr><td style="padding:${branded ? "14px 28px 26px" : "16px 28px 20px"};${branded ? "" : `border-top:1px solid ${t.border};`}font-size:13px;color:${t.soft};text-align:center;line-height:1.6">
      ${
        useSiteSig
          ? signatureBlockHtml()
          : `<div style="font-weight:bold;color:${t.accent}">${esc(sig.name)}</div>
      ${sig.lines.map((l) => `<div>${esc(l)}</div>`).join("")}
      ${sig.site ? `<div><a href="${sig.site.url}" style="color:${t.soft}">${esc(sig.site.label)}</a></div>` : ""}
      ${branded ? `<div style="margin-top:12px">${logo(26)}</div>` : ""}`
      }
    </td></tr>
  </table>
</div>`;
  return withEmailHearts(html, heartKind, 14);
}

/** Plain-text twin of the draft (for the text/plain part). */
export function buildDraftText(opts: {
  brand: DraftBrand;
  body: string;
  priceList?: PriceList;
  cta?: { label: string; url: string } | null;
  extraCtas?: Array<{ label: string; url: string }>;
  siteSignature?: boolean;
  /** Birth-basket mails: the phone numbers of Shulamit and Michal before the signature. */
  contactBox?: boolean;
}): string {
  const sig = SIGNATURES[opts.brand];
  const listText = (l: typeof NEWBORN) =>
    `\n${l.title}\n${l.pkgs.map((p) => `• ${p.name} — ${p.price}: ${p.lines.join(", ")}`).join("\n")}\n${l.addons}\n`;
  const lists =
    opts.brand === "photographer" && opts.priceList && opts.priceList !== "none"
      ? (opts.priceList === "newborn" || opts.priceList === "both" ? listText(NEWBORN) : "") +
        (opts.priceList === "outdoor" || opts.priceList === "both" ? listText(OUTDOOR) : "") +
        (opts.priceList === "lifestyle" ? listText(LIFESTYLE) : "")
      : "";
  const body = opts.body.replace(/^##\s+/gm, "").replace(/^>\s?/gm, "").replace(/\*\*/g, "");
  return `${body}\n${lists}${[...(opts.cta ? [opts.cta] : []), ...(opts.extraCtas ?? [])].map((c) => `\n${c.label}: ${c.url}`).join("")}${opts.cta || opts.extraCtas?.length ? "\n" : ""}${opts.contactBox && opts.brand !== "studio" ? basketContactBoxText() : ""}\n--\n${
    opts.brand !== "studio" && opts.siteSignature !== false
      ? `MICHAL SIBONI\nצילומי ניו בורן | משפחה | מימוש סל לידה | סטודיו סוויט בייבי\n${SITE_PHONE} · ${SITE_MAIL} · michalsiboni.co.il`
      : `${sig.name}\n${sig.lines.join(" · ")}${sig.site ? `\n${sig.site.label}` : ""}`
  }\n`;
}
