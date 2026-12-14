// Four ready price-list replies, one click each, for WhatsApp (text into the composer) and for e-mail (designed mail).
// Owner request 2026-12-14: "שליחה בלחיצה אחת רק לשים מייל" + "בוואצפ עיצוב" + the 4 saved examples (outdoor, studio,
// newborn, newborn with a birth basket) that sit in her Gmail under the label "מייל מוכן חוץ וסטודיו".
//
// Pure module (no I/O, no server-only imports): the numbers are NOT copied here. Every price and package line comes from
// the same `NEWBORN` / `OUTDOOR` constants that draw the price cards in the draft assistant's mails
// (email-draft-design.ts), so one price change updates the drafts, the bot, the chips and these mails together.
//
// Two rules of the owner shape the wording:
//  - the birth basket (סל לידה) never gets an amount (see the birth-basket skill / photography-options.ts);
//  - the studio price list is the outdoor / studio list (same three packages), only the intro and the photos differ.
import { OUTDOOR, buildDraftHtml, buildDraftText, esc } from "./email-draft-design";
import { buildWhatsAppPriceList } from "./whatsapp-price-list";

export type PriceListTemplateId = "outdoor" | "studio" | "newborn" | "newborn_basket";

export const PRICE_LIST_TEMPLATE_IDS: PriceListTemplateId[] = ["outdoor", "studio", "newborn", "newborn_basket"];

/** Short Hebrew label of each template (WhatsApp chips and mail buttons). */
export const PRICE_LIST_LABELS: Record<PriceListTemplateId, string> = {
  outdoor: "מחירון חוץ",
  studio: "מחירון סטודיו",
  newborn: "מחירון ניו בורן",
  newborn_basket: "ניו בורן עם סל לידה",
};

const SITE = "https://sweetbabyphoto.shop";
const WORKS_URL = "https://michalsiboni.co.il/";
const STUDIO_PAGE_URL = `${SITE}/studio-photography`;

// Photos that already live on the site (public/email/…). The order matches the cards: MAGIC / POPULAR / DREAM.
export const OUTDOOR_CARD_PHOTOS = ["dream", "popular", "magic"].map((n) => `${SITE}/email/outdoor-card-${n}.jpg`);
export const NEWBORN_CARD_PHOTOS = ["mini", "pamper", "luxury"].map((n) => `${SITE}/email/newborn-card-${n}.jpg`);
export const STUDIO_STRIP_PHOTOS = [1, 3].map((n) => `${SITE}/email/studio-photo-${n}.jpg`);
export const STUDIO_CARD_PHOTOS = [`${SITE}/email/studio-photo-2.jpg`, `${SITE}/email/studio-photo-4.jpg`, `${SITE}/email/outdoor-card-magic.jpg`];
/** A child in a stream — the hero photo of the outdoor mail (a photo the site already shows). */
export const OUTDOOR_HERO_PHOTO = `${SITE}/email/family-fish-water.jpg`;

const NEWBORN_TIMING = "מצלמים עד גיל שבועיים, ולבנים מומלץ מאוד לפני הברית.";

// ---- WhatsApp -----------------------------------------------------------------------------------------------------------

/** Greeting line: "היי נועה 💗" when the name is known, otherwise "היי 💗" (never a raw placeholder). */
function waGreeting(name?: string | null): string {
  const n = (name ?? "").trim();
  return n ? `היי ${n} 💗` : "היי 💗";
}

/** The WhatsApp text of a price-list reply. Goes into the composer for a last edit before sending (a free reply inside the 24h window). */
export function buildWhatsAppReply(id: PriceListTemplateId, name?: string | null): string {
  const hello = waGreeting(name);
  if (id === "newborn") {
    return [hello, "תודה שפנית אליי, מזל טוב! 🤍", buildWhatsAppPriceList("newborn"), NEWBORN_TIMING].join("\n\n");
  }
  if (id === "outdoor") {
    return [hello, "תודה שפנית אליי! 🌿", buildWhatsAppPriceList("outdoor")].join("\n\n");
  }
  if (id === "studio") {
    // The same three packages as the outdoor list, introduced as a studio shoot (the list itself says "בסטודיו או בחוץ").
    return [
      hello,
      "תודה שפנית אליי! צילומי הסטודיו שלי מתקיימים בבית שמש 📸",
      buildWhatsAppPriceList("outdoor"),
      `לפרטים על הסטודיו: ${STUDIO_PAGE_URL}`,
    ].join("\n\n");
  }
  // Birth basket: the process and what the package holds, never an amount.
  return [
    hello,
    "מזל טוב! 🤍",
    [
      "💗 *מימוש סל לידה*",
      "לוקחים קורס ייעוץ שינה אצל *שולמית בן נאים*, ומקבלים במתנה סשן צילומים אצלי, במימוש מלא של הסל. שולמית מטפלת מול הקופה ובקבלות, ואני אחראית על הצילום.",
    ].join("\n"),
    ["🎁 *מה כוללת החבילה:*", "4 סטים · קולאז׳ למייל · אלבום מעוצב ומודפס 20/40 · דיסק און קי עם כל התמונות"].join("\n"),
    NEWBORN_TIMING,
    "באיזו קופה את? מכבי, כללית, מאוחדת או לאומית? ספרי לי ואסביר לך את הצעד הבא 💗",
  ].join("\n\n");
}

// ---- E-mail -------------------------------------------------------------------------------------------------------------

export type PriceListMail = { subject: string; html: string; text: string };

/** Greeting line of a mail: "היי נועה," or just "היי,". */
function mailGreeting(name?: string | null): string {
  const n = (name ?? "").trim();
  return n ? `היי ${n},` : "היי,";
}

/** A short, safe display name: no markup, no placeholder brackets, one line. */
export function cleanDisplayName(name?: string | null): string {
  return (name ?? "")
    .replace(/[<>\[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** The first name only ("נועה כהן" -> "נועה"); an address, a number or a generic label gives "" (the greeting is then just "היי"). */
export function firstName(full?: string | null): string {
  const t = cleanDisplayName(full);
  if (!t || /@|\d/.test(t)) return "";
  return t.split(" ")[0] ?? "";
}

const BASKET_BODY = [
  "## איך זה עובד",
  "> לוקחים קורס ייעוץ שינה אצל **שולמית בן נאים**, ומקבלים במתנה סשן צילומים אצלי, במימוש מלא של הסל.\n> שולמית עובדת מול הקופה ומטפלת בכל הבירוקרטיה והקבלות. אני אחראית על הצילום והאמנות.",
  "לפי הפרוספקט של שולמית: משלמים לפי הקבלה, מקבלים החזר מהקופה, ואת ההפרש מקבלים בחזרה בהעברה, כך שכל ההוצאה מכוסה. את המספרים המדויקים לקופה שלך שולמית תעשה איתך בשיחה של כמה דקות.",
  "## מה כוללת החבילה שאת מקבלת ממני",
  "- 4 סטים\n- קולאז׳ למייל\n- אלבום מעוצב ומודפס 20/40\n- דיסק און קי עם כל התמונות",
  "אפשר לממש כסשן ניו בורן או כסשן משפחתי. מי שבוחרת ניו בורן יכולה לקבל גם סט משפחתי אחד.",
  NEWBORN_TIMING,
  "## הצעד הבא",
  "ספרי לי באיזו קופה את (מכבי, כללית, מאוחדת או לאומית) ומה תאריך הלידה המשוער, ואחזור אלייך עם הצעד הבא: שיחה קצרה עם שולמית לתיאום הקורס, ומיד אחר כך נקבע מועד צילומים.",
  "> **שולמית בן נאים**, יועצת שינה: 052-712-6888\n> **מיכל סיבוני**, צלמת ניו בורן: 053-418-1051",
].join("\n\n");

/**
 * The designed mail of one price list. `newbornPhotos` are the sample baby photos the site already keeps (the
 * `email_drafts_sample_photos` setting) — the caller loads them (server) and passes them in; none = no photo strip.
 */
export function buildPriceListMail(
  id: PriceListTemplateId,
  opts: { name?: string | null; newbornPhotos?: string[]; cardPhotos?: { newborn?: string[]; outdoor?: string[] } } = {},
): PriceListMail {
  const name = cleanDisplayName(opts.name);
  const hello = mailGreeting(name);
  const newbornCards = opts.cardPhotos?.newborn?.length ? opts.cardPhotos.newborn : NEWBORN_CARD_PHOTOS;
  const outdoorCards = opts.cardPhotos?.outdoor?.length ? opts.cardPhotos.outdoor : OUTDOOR_CARD_PHOTOS;
  const babies = (opts.newbornPhotos ?? []).slice(0, 4);
  const worksCta = { label: "לעבודות שלי", url: WORKS_URL };

  if (id === "outdoor") {
    const body = [
      hello,
      "תודה שפנית אליי, כיף לשמוע ממך!",
      "ספרי לי איזה סוג צילום מעניין אותך (משפחה, חלאקה, גיל שנה או ילדים), ולאיזה תאריך חשבת. מצרפת לך כאן את החבילות שלי:",
    ].join("\n\n");
    const closing = [
      "ספרי לי מה מעניין אותך ואבדוק לך זמינות.",
      "צילום מחוץ לבית שמש, עד 40 דקות נסיעה, בתוספת נסיעות של 150₪.",
    ];
    const hero = `<div style="margin:0 0 16px"><img src="${esc(OUTDOOR_HERO_PHOTO)}" alt="" width="520" style="width:100%;max-width:100%;height:auto;max-height:300px;object-fit:cover;border-radius:12px;display:block;border:0"></div>`;
    const closingHtml = closing.map((l) => `<p style="margin:0 0 12px;overflow-wrap:anywhere;word-break:break-word">${esc(l)}</p>`).join("");
    const html = buildDraftHtml({
      brand: "photographer",
      body,
      priceList: "outdoor",
      cardPhotos: { outdoor: outdoorCards },
      cta: worksCta,
      extraHtml: closingHtml,
    }).replace(/(<td style="padding:18px 34px 10px;font-size:15px;line-height:1\.8">)/, `$1${hero}`);
    return {
      subject: "מחירון צילומי חוץ ומשפחה — מיכל סיבוני",
      html,
      text: buildDraftText({ brand: "photographer", body: `${body}\n\n${closing.join("\n\n")}`, priceList: "outdoor", cta: worksCta }),
    };
  }

  if (id === "studio") {
    const body = [
      hello,
      "תודה שפנית אליי, כיף לשמוע ממך!",
      "צילומי הסטודיו שלי מתקיימים בבית שמש. מצרפת לך כאן את החבילות:",
    ].join("\n\n");
    const closing = "ספרי לי איזה סוג צילום מעניין אותך ולאיזה תאריך חשבת, ואבדוק לך זמינות.";
    const ctas = [
      { label: "לפרטים על הסטודיו", url: STUDIO_PAGE_URL },
      { label: "לעבודות שלי", url: WORKS_URL },
    ];
    let html = buildDraftHtml({
      brand: "photographer",
      body,
      priceList: "outdoor",
      photos: STUDIO_STRIP_PHOTOS,
      bigPhotos: true,
      cardPhotos: { outdoor: STUDIO_CARD_PHOTOS },
      cta: ctas[0],
      extraCtas: [ctas[1]],
      extraHtml: `<p style="margin:0 0 12px;overflow-wrap:anywhere;word-break:break-word">${esc(closing)}</p>`,
    });
    // The shared list is titled for outdoor + studio; in this mail it is a studio list.
    html = html.replace(OUTDOOR.title, "מחירון צילומי סטודיו").replace(OUTDOOR.note, "משפחה, חלאקה, גיל שנה וילדים — בסטודיו בבית שמש.");
    const text = buildDraftText({ brand: "photographer", body: `${body}\n\n${closing}`, priceList: "outdoor", cta: ctas[0], extraCtas: [ctas[1]] }).replace(
      OUTDOOR.title,
      "מחירון צילומי סטודיו",
    );
    return { subject: "מחירון צילומי סטודיו — מיכל סיבוני", html, text };
  }

  if (id === "newborn") {
    const body = [
      hello,
      "מזל טוב!",
      "ספרי לי כמה סטים תרצי, ואם עם אלבום או בלי. מצרפת לך כאן את החבילות שלי:",
    ].join("\n\n");
    const closing = [NEWBORN_TIMING, "רוצה שאשריין לך תאריך, או שתעדיפי לחשוב על זה?"];
    const closingHtml = closing.map((l) => `<p style="margin:0 0 12px;overflow-wrap:anywhere;word-break:break-word">${esc(l)}</p>`).join("");
    return {
      subject: "מחירון צילומי ניו בורן — מיכל סיבוני",
      html: buildDraftHtml({
        brand: "photographer",
        body,
        priceList: "newborn",
        photos: babies,
        cardPhotos: { newborn: newbornCards },
        cta: worksCta,
        extraHtml: closingHtml,
      }),
      text: buildDraftText({ brand: "photographer", body: `${body}\n\n${closing.join("\n\n")}`, priceList: "newborn", cta: worksCta }),
    };
  }

  // newborn_basket: the process and the package, no price list (no amount is ever quoted for the basket).
  const body = [hello, "מזל טוב!", BASKET_BODY].join("\n\n");
  return {
    subject: "מימוש סל לידה — צילומי ניו בורן עם מיכל סיבוני",
    html: buildDraftHtml({ brand: "photographer", body, priceList: "none", photos: babies, cta: worksCta }),
    text: buildDraftText({ brand: "photographer", body, priceList: "none", cta: worksCta }),
  };
}

/** True when the text still holds a `[[ … ]]` placeholder or a `{ … }` field that nobody filled in. */
export function hasUnfilledPlaceholder(text: string): boolean {
  return /\[\[|\]\]|\{[^}]*\}/.test(text);
}
