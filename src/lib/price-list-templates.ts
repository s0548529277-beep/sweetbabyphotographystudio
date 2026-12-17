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
import { BIRTH_BASKET_CALC_URL } from "./birth-basket-calculator";
import { BIRTH_BASKET_FORM_URL, LIFESTYLE, OUTDOOR, OUTDOOR_HERO_PHOTO, buildDraftHtml, buildDraftText, esc } from "./email-draft-design";
import { DEFAULT_STRIPS, type PhotoTopic } from "./price-list-photos";
import { buildWhatsAppPriceList } from "./whatsapp-price-list";

export type PriceListTemplateId = "newborn" | "newborn_basket" | "outdoor" | "halaka" | "smash" | "lifestyle" | "studio";

export const PRICE_LIST_TEMPLATE_IDS: PriceListTemplateId[] = ["newborn", "newborn_basket", "outdoor", "halaka", "smash", "lifestyle", "studio"];

/** Short Hebrew label of each template (WhatsApp chips and mail buttons). */
export const PRICE_LIST_LABELS: Record<PriceListTemplateId, string> = {
  newborn: "מחירון ניו בורן",
  newborn_basket: "ניו בורן עם סל לידה",
  outdoor: "מחירון חוץ",
  halaka: "חלאקה",
  smash: "סמאש קייק",
  lifestyle: "לייף סטייל",
  studio: "מחירון סטודיו",
};

/** Which photo set (see price-list-photos.ts) goes above the mail of each template. */
export function photoTopicOf(id: PriceListTemplateId): PhotoTopic {
  return id === "newborn_basket" ? "newborn" : id;
}

const SITE = "https://sweetbabyphoto.shop";
const WORKS_URL = "https://michalsiboni.co.il/";
const STUDIO_PAGE_URL = `${SITE}/studio-photography`;

// Photos that already live on the site (public/email/…). The order matches the cards: MAGIC / POPULAR / DREAM.
export const OUTDOOR_CARD_PHOTOS = ["dream", "popular", "magic"].map((n) => `${SITE}/email/outdoor-card-${n}.jpg`);
export const NEWBORN_CARD_PHOTOS = ["mini", "pamper", "luxury"].map((n) => `${SITE}/email/newborn-card-${n}.jpg`);
export { OUTDOOR_HERO_PHOTO, BIRTH_BASKET_FORM_URL };

export const NEWBORN_TIMING = "מצלמים עד גיל שבועיים, ולבנים מומלץ מאוד לפני הברית.";
/** Travel line of the outdoor list (mail closing; also on the WhatsApp price-list image). */
export const OUTDOOR_TRAVEL_NOTE = "צילום מחוץ לבית שמש, עד 40 דקות נסיעה, בתוספת נסיעות של 150₪.";

/** Title + note of the three lists that reuse the outdoor packages (the mails and the WhatsApp price-list images share them). */
export const OUTDOOR_LIKE_HEADINGS: Record<"halaka" | "smash" | "studio", { title: string; note: string }> = {
  halaka: { title: "מחירון צילומי חלאקה", note: "בסטודיו או בחוץ, לפי מה שמתאים לכם." },
  smash: { title: "מחירון סמאש קייק וגיל שנה", note: "סמאש קייק, גיל שנה וילדים — בסטודיו או בחוץ." },
  studio: { title: "מחירון צילומי סטודיו", note: "משפחה, חלאקה, גיל שנה וילדים — בסטודיו בבית שמש." },
};

/** The one-line explanation under the WhatsApp price list of some topics (also on the WhatsApp price-list image). */
export const PRICE_LIST_EXPLAINERS: Partial<Record<PriceListTemplateId, string>> = {
  halaka: "את צילומי החלאקה אפשר לעשות בסטודיו או בחוץ, לפי מה שמתאים לכם.",
  smash: "סמאש קייק, גיל שנה וילדים: בסטודיו או בחוץ, לפי מה שמתאים לכם.",
  lifestyle: "צילומי לייף סטייל הם רגעים טבעיים בלי פוזות, כמו שזה קורה אצלכם: בבית, בטבע או בסטודיו.",
  studio: "צילומי הסטודיו מתקיימים בבית שמש.",
};

// ---- WhatsApp -----------------------------------------------------------------------------------------------------------

/** The shared outdoor list with another title (halaka / smash cake / studio share the same three packages). */
function retitled(text: string, title: string): string {
  return text.replace(OUTDOOR.title, title);
}

/**
 * The WhatsApp text of a price-list reply: FIXED text, the price list and a short explanation of the topic, nothing personal
 * (no greeting, no name, no thanks, no questions). Owner request 2026-12-15: "בוואצפ תעשה קבוע מחירון צירוף וזהו, בלי טקסט
 * אישי, רק טקסט מחירון והסבר לפי העניין". Goes into the composer for a last edit (a free reply inside the 24h window).
 * The mails are different: the draft assistant writes their text itself, per inquiry.
 */
export function buildWhatsAppReply(id: PriceListTemplateId): string {
  const list = (kind: "newborn" | "outdoor" | "lifestyle") => buildWhatsAppPriceList(kind, { closing: false });
  if (id === "newborn") return [list("newborn"), NEWBORN_TIMING].join("\n\n");
  if (id === "outdoor") return list("outdoor");
  if (id === "halaka") {
    return [retitled(list("outdoor"), OUTDOOR_LIKE_HEADINGS.halaka.title), PRICE_LIST_EXPLAINERS.halaka].join("\n\n");
  }
  if (id === "smash") {
    return [retitled(list("outdoor"), OUTDOOR_LIKE_HEADINGS.smash.title), PRICE_LIST_EXPLAINERS.smash].join("\n\n");
  }
  if (id === "lifestyle") {
    return [list("lifestyle"), PRICE_LIST_EXPLAINERS.lifestyle].join("\n\n");
  }
  if (id === "studio") {
    // The same three packages as the outdoor list (the list itself says "בסטודיו או בחוץ").
    return [list("outdoor"), PRICE_LIST_EXPLAINERS.studio, `לפרטים על הסטודיו: ${STUDIO_PAGE_URL}`].join("\n\n");
  }
  // Birth basket: the process and what the package holds, never an amount.
  return [
    ["💗 *מימוש סל לידה*", "לוקחים קורס ייעוץ שינה אצל *שולמית בן נאים*, ומקבלים במתנה סשן צילומים אצל מיכל סיבוני, במימוש מלא של הסל. שולמית מטפלת מול הקופה ובקבלות, ומיכל אחראית על הצילום."].join("\n"),
    ["🎁 *מה כוללת החבילה:*", "3 סטים · 12 תמונות מעובדות · קולאז׳ מעוצב · אלבום מעוצב ומודפס 20/40 · דיסק און קי עם כל התמונות"].join("\n"),
    NEWBORN_TIMING,
    ["🧮 *כמה נשאר לך בסל?*", `מחשבון קטן שמראה את ההחזר, הקבלות והזיכוי אצלי: ${BIRTH_BASKET_CALC_URL}`].join("\n"),
    ["📝 *הצעד הבא:*", `קודם כול ממלאים את טופס ההרשמה: ${BIRTH_BASKET_FORM_URL}`, "אחרי המילוי מעדכנים את מיכל (053-418-1051), ומיכל מבקשת משולמית לחזור אליכן לתיאום הקורס. אחרי השיחה עם שולמית קובעים מועד צילומים."].join("\n"),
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
  "לפי הפרוספקט של שולמית: משלמים לפי הקבלה, מקבלים החזר מהקופה, ואת ההפרש מקבלים בחזרה בהעברה, כך שכל ההוצאה מכוסה. את המספרים המדויקים לקופה שלך שולמית תעשה איתך בשיחה של כמה דקות. כדי לראות מראש כמה נשאר לך בסל (למשל אחרי דולה או קורס הכנה ללידה), יש מחשבון קטן, הכפתור למטה.",
  "## מה כוללת החבילה שאת מקבלת ממני",
  "- 3 סטים\n- 12 תמונות מעובדות\n- קולאז׳ מעוצב שנשלח במייל\n- אלבום מעוצב ומודפס 20/40\n- דיסק און קי עם כל התמונות",
  "אפשר לממש כסשן ניו בורן או כסשן משפחתי. מי שבוחרת ניו בורן יכולה לקבל גם סט משפחתי אחד.",
  NEWBORN_TIMING,
  "## הצעד הבא",
  "1. קודם כול ממלאים את טופס ההרשמה (הכפתור למטה).\n2. מעדכנות אותי שמילאת, ואני מבקשת משולמית שתחזור אלייך לתיאום הקורס.\n3. אחרי השיחה איתה נקבע מועד צילומים.",
  "אם עוד לא כתבת לי: באיזו קופה את (מכבי, כללית, מאוחדת או לאומית) ומה תאריך הלידה המשוער?",
].join("\n\n");

const paragraph = (l: string) => `<p style="margin:0 0 12px;overflow-wrap:anywhere;word-break:break-word">${esc(l)}</p>`;

/**
 * The designed mail of one price list: four photos on top, the greeting and a short text, the arched price cards with a photo
 * in every package, the closing question, the buttons, the signature. `photos` = the strip of this topic (see price-list-photos.ts,
 * the caller loads it on the server); without it the photos shipped with the site are used.
 */
export function buildPriceListMail(
  id: PriceListTemplateId,
  opts: { name?: string | null; photos?: string[]; cardPhotos?: { newborn?: string[]; outdoor?: string[]; lifestyle?: string[] } } = {},
): PriceListMail {
  const name = cleanDisplayName(opts.name);
  const hello = mailGreeting(name);
  const newbornCards = opts.cardPhotos?.newborn?.length ? opts.cardPhotos.newborn : NEWBORN_CARD_PHOTOS;
  const outdoorCards = opts.cardPhotos?.outdoor?.length ? opts.cardPhotos.outdoor : OUTDOOR_CARD_PHOTOS;
  const lifestyleCards = opts.cardPhotos?.lifestyle?.length ? opts.cardPhotos.lifestyle : DEFAULT_STRIPS.lifestyle.slice(0, 3);
  const topic = photoTopicOf(id);
  const strip = (opts.photos ?? DEFAULT_STRIPS[topic]).slice(0, 4);
  // Family / outdoor / halaka with no photo at all: one wide photo of a child in a stream stands in for the strip.
  const hero = !strip.length && (topic === "outdoor" || topic === "halaka") ? OUTDOOR_HERO_PHOTO : null;
  const worksCta = { label: "לעבודות שלי", url: WORKS_URL };
  const basketCta = { label: "לטופס הרשמה לסל לידה", url: BIRTH_BASKET_FORM_URL };
  const calcCta = { label: "למחשבון סל לידה", url: BIRTH_BASKET_CALC_URL };

  // The three kids / outdoor packages with another title and note (outdoor, halaka, smash cake and studio share one list).
  const outdoorLike = (
    subject: string,
    intro: string[],
    closing: string[],
    list: { title: string; note: string } | null,
    ctas: Array<{ label: string; url: string }>,
  ): PriceListMail => {
    const body = [hello, ...intro].join("\n\n");
    let html = buildDraftHtml({
      brand: "photographer",
      body,
      priceList: "outdoor",
      photos: strip,
      heroPhoto: hero,
      cardPhotos: { outdoor: outdoorCards },
      cta: ctas[0],
      extraCtas: ctas.slice(1),
      extraHtml: closing.map(paragraph).join(""),
    });
    let text = buildDraftText({ brand: "photographer", body: `${body}\n\n${closing.join("\n\n")}`, priceList: "outdoor", cta: ctas[0], extraCtas: ctas.slice(1) });
    if (list) {
      html = html.replace(OUTDOOR.title, list.title).replace(OUTDOOR.note, list.note);
      text = text.replace(OUTDOOR.title, list.title);
    }
    return { subject, html, text };
  };

  if (id === "outdoor") {
    return outdoorLike(
      "מחירון צילומי חוץ ומשפחה — מיכל סיבוני",
      [
        "תודה שפנית אליי, כיף לשמוע ממך!",
        "ספרי לי איזה סוג צילום מעניין אותך (משפחה, חלאקה, גיל שנה או ילדים), ולאיזה תאריך חשבת. מצרפת לך כאן את החבילות שלי:",
      ],
      ["ספרי לי מה מעניין אותך ואבדוק לך זמינות.", OUTDOOR_TRAVEL_NOTE],
      null,
      [worksCta],
    );
  }

  if (id === "halaka") {
    return outdoorLike(
      "צילומי חלאקה — מחירון ופרטים · מיכל סיבוני",
      ["תודה שפנית אליי, כיף לשמוע ממך!", "את צילומי החלאקה אפשר לעשות בסטודיו או בחוץ, ואני מתאימה אותם לאווירה שלכם. מצרפת לך כאן את החבילות:"],
      ["ספרי לי באיזה תאריך החלאקה (עברי או לועזי), ואבדוק לך זמינות."],
      OUTDOOR_LIKE_HEADINGS.halaka,
      [worksCta],
    );
  }

  if (id === "smash") {
    return outdoorLike(
      "צילומי סמאש קייק — מחירון ופרטים · מיכל סיבוני",
      ["תודה שפנית אליי, כיף לשמוע ממך!", "סמאש קייק הוא צילום חגיגי ומתוק, בדרך כלל סביב יום ההולדת הראשון. מצרפת לך כאן את החבילות:"],
      ["ספרי לי מתי יום ההולדת ומה האווירה שאת חולמת עליה, ואבדוק לך זמינות."],
      OUTDOOR_LIKE_HEADINGS.smash,
      [worksCta],
    );
  }

  if (id === "studio") {
    return outdoorLike(
      "מחירון צילומי סטודיו — מיכל סיבוני",
      ["תודה שפנית אליי, כיף לשמוע ממך!", "צילומי הסטודיו שלי מתקיימים בבית שמש. מצרפת לך כאן את החבילות:"],
      ["ספרי לי איזה סוג צילום מעניין אותך ולאיזה תאריך חשבת, ואבדוק לך זמינות."],
      OUTDOOR_LIKE_HEADINGS.studio,
      [{ label: "לפרטים על הסטודיו", url: STUDIO_PAGE_URL }, worksCta],
    );
  }

  if (id === "lifestyle") {
    const body = [
      hello,
      "תודה שפנית אליי, כיף לשמוע ממך!",
      "צילומי לייף סטייל הם רגעים טבעיים בלי פוזות, כמו שזה קורה אצלכם. מצרפת לך כאן את החבילות:",
    ].join("\n\n");
    const closing = ["ספרי לי כמה אתם במשפחה ואיפה בא לכם לצלם (בבית, בטבע או בסטודיו), ואבדוק לך זמינות."];
    return {
      subject: "צילומי לייף סטייל — מחירון ופרטים · מיכל סיבוני",
      html: buildDraftHtml({
        brand: "photographer",
        body,
        priceList: "lifestyle",
        photos: strip,
        cardPhotos: { lifestyle: lifestyleCards },
        cta: worksCta,
        extraHtml: closing.map(paragraph).join(""),
      }),
      text: buildDraftText({ brand: "photographer", body: `${body}\n\n${closing.join("\n\n")}`, priceList: "lifestyle", cta: worksCta }),
    };
  }

  if (id === "newborn") {
    const body = [hello, "מזל טוב!", "ספרי לי כמה סטים תרצי, ואם עם אלבום או בלי. מצרפת לך כאן את החבילות שלי:"].join("\n\n");
    const closing = [NEWBORN_TIMING, "רוצה שאשריין לך תאריך, או שתעדיפי לחשוב על זה?"];
    return {
      subject: "מחירון צילומי ניו בורן — מיכל סיבוני",
      html: buildDraftHtml({
        brand: "photographer",
        body,
        priceList: "newborn",
        photos: strip,
        cardPhotos: { newborn: newbornCards },
        cta: worksCta,
        extraHtml: closing.map(paragraph).join(""),
      }),
      text: buildDraftText({ brand: "photographer", body: `${body}\n\n${closing.join("\n\n")}`, priceList: "newborn", cta: worksCta }),
    };
  }

  // newborn_basket: the process and the package, no price list (no amount is ever quoted for the basket).
  const body = [hello, "מזל טוב!", BASKET_BODY].join("\n\n");
  return {
    subject: "מימוש סל לידה — צילומי ניו בורן עם מיכל סיבוני",
    // The phone numbers of Shulamit and Michal close the mail (owner, 2026-12-17).
    html: buildDraftHtml({ brand: "photographer", body, priceList: "none", photos: strip, cta: basketCta, extraCtas: [calcCta, worksCta], contactBox: true }),
    text: buildDraftText({ brand: "photographer", body, priceList: "none", cta: basketCta, extraCtas: [calcCta, worksCta], contactBox: true }),
  };
}

/** True when the text still holds a `[[ … ]]` placeholder or a `{ … }` field that nobody filled in. */
export function hasUnfilledPlaceholder(text: string): boolean {
  return /\[\[|\]\]|\{[^}]*\}/.test(text);
}
