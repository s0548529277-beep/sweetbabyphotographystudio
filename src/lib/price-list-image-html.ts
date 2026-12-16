// The HTML of the WhatsApp price-list IMAGES (one picture per price list, 1080 px wide, right-to-left). Pure module: no I/O.
// scripts/render-price-list-images.ts opens this HTML in headless Chrome and saves the picture under public/whatsapp-price-lists/.
//
// Same design as the designed price-list mail (email-draft-design.ts `priceBlock` + `buildBrandedMailHtml`), drawn for a phone
// screen: sand frame, cream card, MICHAL SIBONI wordmark, heart divider, four photos on top, arched photo cards (the featured one
// dark brown), the add-ons line, a short fact box and a thin footer. NO personal text (no greeting, thanks or question) and NO
// buttons (a picture cannot be tapped). Every price, package line and text is read from the same constants as the mails and the
// WhatsApp texts (`NEWBORN` / `OUTDOOR` / `LIFESTYLE`, `OUTDOOR_LIKE_HEADINGS`, `PRICE_LIST_EXPLAINERS`, ...); the birth-basket
// picture never shows an amount.
//
// Photos and fonts are files of this site (`/email/...`, `/fonts/...`), so the drawing needs no network: the render script serves
// `public/` on a local port and passes it as `base`.
import { LIFESTYLE, NEWBORN, OUTDOOR, PKG_LABELS, esc, type Pkg } from "./email-draft-design";
import { priceListImagePhotos } from "./price-list-image-photos";
import {
  NEWBORN_TIMING,
  OUTDOOR_LIKE_HEADINGS,
  OUTDOOR_TRAVEL_NOTE,
  PRICE_LIST_EXPLAINERS,
  type PriceListTemplateId,
} from "./price-list-templates";

/** Width of every picture, in pixels. */
export const PRICE_LIST_IMAGE_WIDTH = 1080;

// Brand colours (michal-brand-facts / email-draft-design.ts THEMES.photographer).
const INK = "#3e3029";
const SOFT = "#8a6a52";
const TEXT = "#5a4433";
const ACCENT = "#c23b6d";
const CREAM = "#f7f3ee";
const CARD = "#fbf8f3";
const DARK = "#4a3a2e";
const SAND = "#c4a47e";
const HIGHLIGHT = "#fbeef2";

const PHONE = "053-418-1051";
const SITE_LABEL = "michalsiboni.co.il";

const HEART_SVG =
  `<svg viewBox="0 0 24 22" width="28" height="26" aria-hidden="true" style="display:block"><path fill="${ACCENT}" d="M12 21.4C5.6 16.3 1.2 12.4 1.2 7.4 1.2 4 3.8 1.5 7 1.5c2 0 3.8 1 5 2.8 1.2-1.8 3-2.8 5-2.8 3.2 0 5.8 2.5 5.8 5.9 0 5-4.4 8.9-10.8 14z"/></svg>`;

type Listing = { title: string; note: string; pkgs: Pkg[]; addons: string };

type Plan = {
  eyebrow: string;
  labels: string[];
  list: Listing | null;
  /** Title + note (outdoor-like lists show the outdoor packages under their own heading). */
  heading: { title: string; note: string } | null;
  /** Short fact lines under the cards (pure texts of the price-list replies). */
  facts: string[];
  /** The note under the title; left out when the fact box already says the same (no sentence twice on one picture). */
  showNote: boolean;
};

function planOf(id: PriceListTemplateId): Plan {
  switch (id) {
    case "newborn":
      return { eyebrow: "NEWBORN", labels: PKG_LABELS.newborn, list: NEWBORN, heading: null, facts: [NEWBORN_TIMING], showNote: true };
    case "outdoor":
      return { eyebrow: "FAMILY &amp; KIDS", labels: PKG_LABELS.outdoor, list: OUTDOOR, heading: null, facts: [OUTDOOR_TRAVEL_NOTE], showNote: true };
    case "halaka":
    case "smash":
      // The explainer says what the note says (and a bit more): it goes in the box, the note under the title is left out.
      return { eyebrow: "FAMILY &amp; KIDS", labels: PKG_LABELS.outdoor, list: OUTDOOR, heading: OUTDOOR_LIKE_HEADINGS[id], facts: [PRICE_LIST_EXPLAINERS[id] ?? ""].filter(Boolean), showNote: false };
    case "studio":
      // The studio note already says "in Beit Shemesh" and names the shoots, so it IS the box (the explainer would repeat it).
      return { eyebrow: "FAMILY &amp; KIDS", labels: PKG_LABELS.outdoor, list: OUTDOOR, heading: OUTDOOR_LIKE_HEADINGS.studio, facts: [OUTDOOR_LIKE_HEADINGS.studio.note], showNote: false };
    case "lifestyle":
      return { eyebrow: "LIFESTYLE", labels: PKG_LABELS.lifestyle, list: LIFESTYLE, heading: null, facts: [PRICE_LIST_EXPLAINERS.lifestyle ?? ""].filter(Boolean), showNote: false };
    default:
      return { eyebrow: "NEWBORN", labels: [], list: null, heading: null, facts: [], showNote: false };
  }
}

const css = (b: string) => `
@font-face{font-family:"TelAviv";src:url("${b}/fonts/TelAviv-BrutalistLight.woff2") format("woff2");font-weight:100 300}
@font-face{font-family:"TelAviv";src:url("${b}/fonts/TelAviv-BrutalistRegular.woff2") format("woff2");font-weight:400 500}
@font-face{font-family:"TelAviv";src:url("${b}/fonts/TelAviv-BrutalistBold.woff2") format("woff2");font-weight:600 900}
@font-face{font-family:"RubikHe";src:url("${b}/fonts/rubik-hebrew-wght-normal.woff2") format("woff2");font-weight:300 900;unicode-range:U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F}
@font-face{font-family:"RubikHe";src:url("${b}/fonts/rubik-latin-wght-normal.woff2") format("woff2");font-weight:300 900;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{width:${PRICE_LIST_IMAGE_WIDTH}px;direction:rtl;text-align:right;font-family:"RubikHe",Arial,Helvetica,sans-serif;color:${TEXT};background:#ecd0b8;background-image:linear-gradient(160deg,#f6d8d0 0%,#eccbb4 55%,#d9b898 100%)}
.frame{padding:22px}
.card{background:${CREAM};border:1px solid #efe0d2;border-radius:28px;padding:50px 42px 40px;box-shadow:0 14px 44px rgba(120,86,60,.18)}
.head{text-align:center}
.wm{width:480px;height:auto;display:inline-block}
.tag{font-size:23px;letter-spacing:3px;color:${SOFT};margin-top:14px}
.div{display:flex;align-items:center;gap:16px;margin:26px 0 30px}
.div i{flex:1;height:1px;background:${SOFT};opacity:.35}
.strip{display:flex;gap:10px;margin:0 0 38px}
.strip img{flex:1;min-width:0;width:100%;height:250px;object-fit:cover;border-radius:18px;display:block}
.eyebrow{direction:ltr;text-align:center;font-family:Helvetica,Arial,sans-serif;font-size:20px;letter-spacing:9px;color:${SOFT}}
h1{font-family:"TelAviv","RubikHe",Arial,sans-serif;font-weight:400;font-size:54px;line-height:1.25;margin:10px 0 10px;text-align:center;color:${INK}}
.note{margin:0 auto 30px;max-width:840px;text-align:center;font-size:25px;line-height:1.7;color:${SOFT};text-wrap:balance}
.cards{display:flex;flex-direction:row;flex-wrap:nowrap;gap:16px;align-items:stretch}
.pc{flex:1 1 0;min-width:0;display:flex;flex-direction:column;background:${CARD};border-radius:0 0 22px 22px;overflow:hidden;text-align:center}
.pc.f{background:${DARK}}
.ph{background:${CREAM};line-height:0}
.ph img{width:100%;height:auto;display:block}
.ph img.arch{height:250px;object-fit:cover;border-radius:999px 999px 0 0}
.pb{padding:26px 14px 10px;flex:1}
.lab{direction:ltr;font-family:Helvetica,Arial,sans-serif;font-size:18px;letter-spacing:6px;color:${SOFT}}
.f .lab{color:#d8c3a8}
.nm{font-family:"TelAviv","RubikHe",Arial,sans-serif;font-size:40px;line-height:1.3;margin-top:6px;color:${INK}}
.f .nm{color:${CREAM}}
.rule{height:2px;width:58px;background:${SAND};margin:16px auto}
.f .rule{background:#d8c3a8}
.ln{font-size:25px;line-height:1.7;color:${TEXT};text-wrap:balance}
.f .ln{color:${CREAM}}
.pr{padding:14px 12px 28px;text-align:center}
.price{display:inline-block;white-space:nowrap;border:2px solid ${DARK};color:${DARK};font-family:"TelAviv","RubikHe",Arial,sans-serif;font-size:40px;line-height:1.4;padding:8px 26px;border-radius:5px}
.price small{font-size:28px}
.f .price{background:${CREAM};color:${DARK};border-color:${CREAM}}
.addons{margin:24px 0 0;text-align:center;font-size:23px;line-height:1.7;color:${SOFT}}
.box{margin:30px 0 0;background:${HIGHLIGHT};border-radius:20px;padding:24px 34px;text-align:center;font-size:27px;line-height:1.7;color:${INK}}
.box p{margin:0;text-wrap:balance}
.box p+p{margin-top:8px}
.sec{font-family:"TelAviv","RubikHe",Arial,sans-serif;font-size:36px;font-weight:400;text-align:center;color:${INK};margin:34px 0 14px}
.how{background:${HIGHLIGHT};border-radius:20px;padding:26px 34px;text-align:center;font-size:27px;line-height:1.7;color:${INK}}
.inc{display:flex;flex-direction:row;flex-wrap:nowrap;gap:12px}
.inc div{flex:1 1 0;min-width:0;background:${DARK};color:${CREAM};border-radius:18px;padding:20px 8px;text-align:center;font-size:24px;line-height:1.5}
.inc b{display:block;font-family:"TelAviv","RubikHe",Arial,sans-serif;font-weight:400;font-size:42px;line-height:1.2;color:#f0dfc6}
.steps{margin:0;padding:0;list-style:none;counter-reset:s}
.steps li{counter-increment:s;display:flex;gap:18px;align-items:center;background:${CARD};border:1px solid #efe0d2;border-radius:18px;padding:16px 22px;margin:0 0 10px;font-size:26px;line-height:1.55;color:${INK}}
.steps li::before{content:counter(s);flex:none;width:46px;height:46px;border-radius:50%;background:${DARK};color:${CREAM};text-align:center;line-height:46px;font-family:"TelAviv","RubikHe",Arial,sans-serif;font-size:26px}
.foot{margin-top:38px;text-align:center}
.foot .tel{direction:ltr;font-family:"TelAviv","RubikHe",Arial,sans-serif;font-size:36px;letter-spacing:2px;color:${INK};margin-top:18px}
.foot .site{direction:ltr;font-family:Helvetica,Arial,sans-serif;font-size:23px;letter-spacing:5px;color:${SOFT};margin-top:8px}
`;

function stripHtml(photos: string[], b: string): string {
  return `<div class="strip">${photos.map((u) => `<img src="${b}${esc(u)}" alt="">`).join("")}</div>`;
}

/** One price card: arched photo, English label, name, rule, contents, boxed price (the featured card is dark brown). */
function cardHtml(p: Pkg, i: number, label: string, photo: string, b: string): string {
  const f = !!p.featured;
  // Photos named *-card-* are already cut into an arch (corners = card colour); any other photo gets the arch from CSS.
  const baked = photo.includes("/email/newborn-card-") || photo.includes("/email/outdoor-card-");
  const img = photo ? `<div class="ph"><img src="${b}${esc(photo)}" alt=""${baked ? "" : ' class="arch"'}></div>` : "";
  const price = esc(p.price.replace(/[₪\s]/g, ""));
  return `<div class="pc${f ? " f" : ""}"${photo ? "" : ' style="border-radius:22px"'}>
    ${img}
    <div class="pb">
      ${label ? `<div class="lab">${label}</div>` : ""}
      <div class="nm">${esc(p.name)}</div>
      <div class="rule"></div>
      ${p.lines.map((l) => `<div class="ln">${esc(l)}</div>`).join("")}
    </div>
    <div class="pr"><span class="price"><small>&#8362;</small> ${price}</span></div>
  </div>`;
}

function listBody(id: PriceListTemplateId, b: string): string {
  const plan = planOf(id);
  const list = plan.list!;
  const { cards } = priceListImagePhotos(id);
  const title = plan.heading?.title ?? list.title;
  const note = plan.heading?.note ?? list.note;
  const addons = list.addons.replace(/^תוספות:\s*/, "").split(" · ").join("  |  ");
  return `<div class="eyebrow">${plan.eyebrow}</div>
  <h1>${esc(title)}</h1>
  ${plan.showNote ? `<p class="note">${esc(note)}</p>` : `<div style="height:22px"></div>`}
  <div class="cards">${list.pkgs.map((p, i) => cardHtml(p, i, plan.labels[i] ?? "", cards[i % cards.length] ?? "", b)).join("")}</div>
  <p class="addons">${esc(addons)}</p>
  ${plan.facts.length ? `<div class="box">${plan.facts.map((t) => `<p>${esc(t)}</p>`).join("")}</div>` : ""}`;
}

/** The birth-basket picture: how it works, what the package holds, the next steps. Never an amount. */
function basketBody(b: string): string {
  const { cards } = priceListImagePhotos("newborn_basket");
  const arches = cards.map((u) => `<div class="pc" style="background:${CARD};border-radius:0 0 22px 22px"><div class="ph"><img src="${b}${esc(u)}" alt=""></div></div>`).join("");
  const included: Array<[string, string]> = [
    ["3", "סטים"],
    ["12", "תמונות מעובדות"],
    ["✓", "קולאז׳ מעוצב"],
    ["20/40", "אלבום מעוצב ומודפס"],
    ["✓", "דיסק און קי עם כל התמונות"],
  ];
  const steps = [
    "קודם כול ממלאים את טופס ההרשמה",
    "מעדכנים את מיכל שמילאתם",
    "מיכל מבקשת משולמית לחזור אליכם לתיאום הקורס",
    "אחרי השיחה עם שולמית קובעים מועד צילומים",
  ];
  return `<div class="eyebrow">NEWBORN</div>
  <h1>מימוש סל לידה</h1>
  <p class="note">צילומי ניו בורן במימוש מלא של הסל</p>
  <div class="sec" style="margin-top:6px">איך זה עובד</div>
  <div class="how">לוקחים קורס ייעוץ שינה אצל <b>שולמית בן נאים</b>, ומקבלים במתנה סשן צילומים אצל מיכל סיבוני, במימוש מלא של הסל.<br>שולמית מטפלת מול הקופה ובקבלות, ומיכל אחראית על הצילום.</div>
  <div class="cards" style="margin-top:30px">${arches}</div>
  <div class="sec">מה כוללת החבילה</div>
  <div class="inc">${included.map(([big, small]) => `<div><b>${esc(big)}</b>${esc(small)}</div>`).join("")}</div>
  <div class="box"><p>${esc(NEWBORN_TIMING)}</p></div>
  <div class="sec">הצעד הבא</div>
  <ol class="steps">${steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`;
}

/**
 * The complete HTML document of the price-list picture of `id`, 1080 px wide. `base` is put in front of the site-relative paths of
 * the photos and fonts (`""` = the page is served from the site's `public/` folder; the render script passes its local server).
 */
export function buildPriceListImageHtml(id: PriceListTemplateId, opts: { base?: string } = {}): string {
  const b = opts.base ?? "";
  const { strip } = priceListImagePhotos(id);
  const body = id === "newborn_basket" ? basketBody(b) : listBody(id, b);
  return `<!doctype html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=${PRICE_LIST_IMAGE_WIDTH}"><title>MICHAL SIBONI</title>
<style>${css(b)}</style></head>
<body><div class="frame"><div class="card">
  <div class="head"><img class="wm" src="${b}/email/michal-wordmark.png" alt="MICHAL SIBONI"><div class="tag">צילומי ניו בורן ומשפחה</div></div>
  <div class="div"><i></i>${HEART_SVG}<i></i></div>
  ${stripHtml(strip, b)}
  ${body}
  <div class="foot"><div class="div" style="margin:0"><i></i>${HEART_SVG}<i></i></div>
    <div class="tel" dir="ltr">${PHONE}</div><div class="site" dir="ltr">${SITE_LABEL}</div></div>
</div></div></body></html>`;
}
