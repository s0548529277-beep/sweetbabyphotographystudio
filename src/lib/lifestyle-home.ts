// "סטודיו לייפסטייל": the shared contract of the lifestyle-house feature (types, defaults, sanitizer, price quote).
// Pure and dependency-free so the public page, the home section, the admin editor and the server functions all agree.
// Stored as ONE JSON string in app_settings (key "lifestyle_home"); nothing saved = DEFAULT_LIFESTYLE_HOME.
// Option keys live in site-options.ts (lifestyle_master + one switch per part); lifestyleOn() combines them.

import { isOptionOn, type OptionsMap } from "./site-options";

export const LIFESTYLE_HOME_KEY = "lifestyle_home";

/** The four switches of the options center. A part is on only when the master switch AND its own switch are on. */
export const LIFESTYLE_OPTION = {
  master: "lifestyle_master",
  house: "lifestyle_house",
  video: "lifestyle_video",
  tint: "lifestyle_tint",
} as const;
export type LifestylePart = "house" | "video" | "tint";

export function lifestyleOn(options: OptionsMap | null | undefined, part: LifestylePart): boolean {
  return isOptionOn(options, LIFESTYLE_OPTION.master) && isOptionOn(options, LIFESTYLE_OPTION[part]);
}

export type LifestyleCorner = {
  id: string;
  name: string;
  /** one short evocative line under the name */
  tagline: string;
  description: string;
  /** site-relative paths ("/lifestyle/photos/…") or https URLs; first = cover */
  photos: string[];
  visible: boolean;
};

export type LifestylePricing = {
  /** house: first half hour / each extra half hour (NIS) */
  houseFirstHalfHour: number;
  houseExtraHalfHour: number;
  /** house: price of exactly one hour (a bundle price; 0 = no bundle, first half hour + one extra half hour is used) */
  houseHour: number;
  /** house + studio taken together: price per hour of the whole stay (half hours pro rata; 0 = no combo price, the parts are priced separately) */
  comboHour: number;
  /** studio part when there is no combo price: same rates as the studio rental (first hour / each extra hour; half hours pro rata) */
  studioFirstHour: number;
  studioExtraHour: number;
  maxHouseHalfHours: number;
  maxStudioHalfHours: number;
};

export type LifestyleFaq = { q: string; a: string };

export type LifestyleHomeConfig = {
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  intro: string;
  cornersTitle: string;
  cornersIntro: string;
  corners: LifestyleCorner[];
  pricing: LifestylePricing;
  pricingNote: string;
  comboNote: string;
  videoTitle: string;
  /** site-relative path or https URL of the lifestyle video (empty = no video) */
  videoUrl: string;
  videoPoster: string;
  faq: LifestyleFaq[];
  /** extra photos for the gallery strip */
  gallery: string[];
};

export const DEFAULT_LIFESTYLE_PRICING: LifestylePricing = {
  houseFirstHalfHour: 180,
  houseExtraHalfHour: 80,
  houseHour: 250,
  comboHour: 300,
  studioFirstHour: 180,
  studioExtraHour: 100,
  maxHouseHalfHours: 8,
  maxStudioHalfHours: 8,
};

export const DEFAULT_LIFESTYLE_HOME: LifestyleHomeConfig = {
  heroEyebrow: "סטודיו לייפסטייל · להשכרה",
  heroTitle: "סטודיו לייפסטייל באור טבעי",
  heroSubtitle: "פסנתר לבן, ספה, וילון ומרפסת בוהו שיק, באור טבעי. פינות להשכרה לצילומי לייפסטייל של משפחה, ילדים ותינוקות.",
  intro:
    "סטודיו לייפסטייל עם כמה פינות באור טבעי, שאפשר לשכור לשעה או לחצי שעה, ולשלב עם הסטודיו הקלאסי שלנו באותו יום.",
  cornersTitle: "הפינות בסטודיו",
  cornersIntro: "כל פינה נותנת תחושה אחרת. בוחרים את מה שמתאים לצילום, ואפשר לעבור בין הפינות.",
  // Corner names, taglines and descriptions are drafted from what the photos show (no measurements or equipment were invented);
  // the owner must approve the names (there was no written list of corners). Editable in /admin/lifestyle-home.
  corners: [
    {
      id: "piano",
      name: "הפסנתר הלבן",
      tagline: "פסנתר לבן קטן על שטיח כחול-אפור",
      description:
        "פסנתר כנף קטן ולבן עם קלידים, על שטיח בגווני כחול-אפור. אפשר לצלם אותו מול קיר לבן נקי, עם צמח ירוק לצידו, או מול וילון לבן שקוף וגבוה. מתאים לתינוק שמונח עליו, לאחים שמתקרבים ולפעוט שמנגן.",
      photos: [
        "/lifestyle/photos/piano-08-baby-curtain-blue.jpg",
        "/lifestyle/photos/piano-06-overhead-three-kids.jpg",
        "/lifestyle/photos/piano-02-kids-newborn-white-wall.jpg",
        "/lifestyle/photos/piano-11-toddler-leg-raised-curtain.jpg",
        "/lifestyle/photos/piano-01-family-newborn-white-wall.jpg",
        "/lifestyle/photos/piano-05-bottle-closeup.jpg",
        "/lifestyle/photos/piano-12-toddler-keys-curtain.jpg",
        "/lifestyle/photos/piano-09-baby-on-rug.jpg",
      ],
      visible: true,
    },
    {
      id: "sofa",
      name: "פינת הספה",
      tagline: "ספה קרם עגולה, קיר אפרפר ושטיח",
      description:
        "ספה בצבע קרם בקווים מעוגלים, מול קיר בגוון אפור-בז׳ ולצד וילון שקוף, על שטיח בגווני כחול-אפור. מקום נעים לאמא עם תינוק, להורים יחד ולילדים שמשחקים על השטיח.",
      photos: [
        "/lifestyle/photos/sofa-01-girl-upside-down.jpg",
        "/lifestyle/photos/sofa-03-mother-baby-curtain.jpg",
        "/lifestyle/photos/sofa-02-parents-newborn.jpg",
        "/lifestyle/photos/sofa-07-girl-crawling.jpg",
      ],
      visible: true,
    },
    {
      id: "curtains",
      name: "חלון האור",
      tagline: "וילון שקוף גבוה ושטיח כחול-אפור",
      description: "וילונות לבנים ושקופים, גבוהים, ושטיח בגווני כחול-אפור. רקע רך שמתאים לתנועה: ריצה, ריקוד וחיבוק, וגם לתינוק שנח על פוף לבן.",
      photos: ["/lifestyle/photos/curtain-1.jpg", "/lifestyle/photos/curtain-2.jpg", "/lifestyle/photos/pouf-baby.jpg"],
      visible: true,
    },
    {
      id: "balcony",
      name: "המרפסת בוהו שיק",
      tagline: "ראטן, במבוק ודקלים על ריצוף עץ",
      description:
        "מרפסת בסגנון בוהו שיק: כוננית ראטן עם צעצועי עץ, סולמות במבוק עם סלים סרוגים תלויים, מדפי עץ צפים, דקל וצמחי נוי על ריצוף עץ חם. יש בה ספת ראטן עם כרית לבנה, כיסא ראטן קטן לתינוק וכיסא נמוך ארוג. אווירה טבעית ופתוחה לצילומי ילדים ומשפחה.",
      photos: [
        "/lifestyle/photos/boho-01-kids-loveseat.jpg",
        "/lifestyle/photos/boho-02-toddler-binoculars.jpg",
        "/lifestyle/photos/boho-05-toddler-cars.jpg",
        "/lifestyle/photos/boho-07-girl-reaching-shelf.jpg",
        "/lifestyle/photos/boho-03-sister-baby-chair.jpg",
        "/lifestyle/photos/boho-06-baby-rattan-chair.jpg",
        "/lifestyle/photos/boho-13-stool-window.jpg",
        "/lifestyle/photos/boho-09-overhead-newborn.jpg",
      ],
      visible: true,
    },
    {
      id: "blanket",
      name: "פינת הפוך הלבן",
      tagline: "אפשרות נוספת: פוך לבן ואקססוריז",
      description:
        "פוך לבן גדול ופרוש מול קיר לבן, עם אקססוריז קטנים כמו מברשת עץ לתינוק, בקבוק ומוצץ. מתאים לתינוקות, לאחים שמתכרבלים יחד ולרגעים שקטים קרוב לרצפה. את הפוך והאקססוריז מביאה מיכל.",
      photos: [
        "/lifestyle/photos/duvet-01-sister-holding-newborn.jpg",
        "/lifestyle/photos/duvet-02-lying-overhead-wide.jpg",
        "/lifestyle/photos/duvet-03-sleeping-overhead.jpg",
        "/lifestyle/photos/duvet-04-face-to-face.jpg",
        "/lifestyle/photos/bed-siblings.jpg",
        "/lifestyle/photos/bed-sister.jpg",
      ],
      visible: true,
    },
  ],
  pricing: DEFAULT_LIFESTYLE_PRICING,
  pricingNote: "המחיר לפי זמן השהייה בסטודיו לייפסטייל. אפשר לבחור חצי שעה או יותר.",
  comboNote: "אפשר לשלב עם הסטודיו הקלאסי: 300 ₪ לשעה על כל הזמן, בשני הסטודיואים יחד. בטופס בוחרים כמה זמן בכל מקום, והמחיר מופיע בחישוב.",
  videoTitle: "הצצה אל הסטודיו",
  videoUrl: "/lifestyle/video/lifestyle-home.mp4",
  videoPoster: "/lifestyle/video/poster.jpg",
  faq: [
    {
      q: "כמה זה עולה?",
      a: "סטודיו לייפסטייל: 180 ₪ לחצי שעה, 250 ₪ לשעה שלמה ו-80 ₪ לכל חצי שעה נוספת. אם משלבים עם הסטודיו הקלאסי: 300 ₪ לשעה על כל הזמן. המחיר המדויק מוצג ומתעדכן בחישוב שבעמוד, לפני שליחת הבקשה.",
    },
    {
      q: "אפשר לשלב עם הסטודיו?",
      a: "כן. אפשר להתחיל בסטודיו לייפסטייל ולעבור לסטודיו הקלאסי, למשל חצי שעה בכל אחד. בשילוב המחיר הוא 300 ₪ לשעה על כל הזמן, ובטופס בוחרים כמה זמן בכל מקום.",
    },
    {
      q: "איך מזמינים?",
      a: "ממלאים את בקשת ההזמנה בעמוד. הבקשה מגיעה אל מיכל, והיא חוזרת במייל או בטלפון לתיאום המועד. אפשר גם להתקשר לסטודיו: 054-8529277.",
    },
    {
      q: "האם שליחת הבקשה סוגרת את המועד?",
      a: "לא. שליחת בקשה אינה הזמנה סופית ואינה מבטיחה מועד פנוי. המועד נסגר רק אחרי שמיכל חוזרת אליכם ומאשרת.",
    },
    {
      q: "מה אפשר לצלם בסטודיו לייפסטייל?",
      a: "הסטודיו מתאים לצילומי לייפסטייל של משפחה, ילדים ותינוקות, כמו בתמונות שבעמוד. אפשר לבחור פינה אחת או לעבור בין כמה פינות.",
    },
    {
      q: "והסטודיו הרגיל, ממשיך להיות מושכר?",
      a: "כן. הסטודיו הקלאסי ממשיך להיות מושכר בנפרד, בעמוד השכרת הסטודיו.",
    },
  ],
  gallery: [
    "/lifestyle/photos/boho-12-portrait.jpg",
    "/lifestyle/photos/piano-07-sister-feeding.jpg",
    "/lifestyle/photos/boho-15-family-menorah.jpg",
    "/lifestyle/photos/piano-10-toddler-curtain-sax.jpg",
    "/lifestyle/photos/boho-04-binoculars-smile.jpg",
    "/lifestyle/photos/piano-03-overhead-white-wall.jpg",
    "/lifestyle/photos/boho-17-overhead-binoculars.jpg",
    "/lifestyle/photos/details-1.jpg",
    "/lifestyle/photos/boho-10-three-kids-woven-chair.jpg",
    "/lifestyle/photos/piano-04-blurred-corner.jpg",
    "/lifestyle/photos/boho-08-twirl.jpg",
    "/lifestyle/photos/family-shoulders.jpg",
    "/lifestyle/photos/boho-11-girl-shelf-back.jpg",
    "/lifestyle/photos/boho-14-family-dreidels.jpg",
    "/lifestyle/photos/boho-16-kids-menorah.jpg",
    "/lifestyle/photos/boho-18-floor-detail.jpg",
  ],
};

// ---------- sanitizing ----------

const MAX_TEXT = 1200;
const MAX_CORNERS = 12;
const MAX_PHOTOS = 24;
const MAX_FAQ = 12;

function str(v: unknown, fallback: string, max = MAX_TEXT): string {
  return typeof v === "string" ? v.trim().slice(0, max) : fallback;
}

/** Only site-relative paths and https URLs are ever stored (no javascript:, data:, http:). */
export function safeMediaUrl(v: unknown): string {
  if (typeof v !== "string") return "";
  const s = v.trim().slice(0, 1200);
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  if (/^https:\/\/[^\s]+$/i.test(s)) return s;
  return "";
}

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function sanitizePricing(raw: unknown): LifestylePricing {
  const d = DEFAULT_LIFESTYLE_PRICING;
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    houseFirstHalfHour: num(r.houseFirstHalfHour, d.houseFirstHalfHour, 0, 5000),
    houseExtraHalfHour: num(r.houseExtraHalfHour, d.houseExtraHalfHour, 0, 5000),
    houseHour: num(r.houseHour, d.houseHour, 0, 5000),
    comboHour: num(r.comboHour, d.comboHour, 0, 5000),
    studioFirstHour: num(r.studioFirstHour, d.studioFirstHour, 0, 5000),
    studioExtraHour: num(r.studioExtraHour, d.studioExtraHour, 0, 5000),
    maxHouseHalfHours: num(r.maxHouseHalfHours, d.maxHouseHalfHours, 1, 24),
    maxStudioHalfHours: num(r.maxStudioHalfHours, d.maxStudioHalfHours, 0, 24),
  };
}

function sanitizeCorner(raw: unknown, i: number): LifestyleCorner | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = str(r.name, "", 80);
  if (!name) return null;
  const photos = (Array.isArray(r.photos) ? r.photos : []).map(safeMediaUrl).filter(Boolean).slice(0, MAX_PHOTOS);
  const id = str(r.id, "", 40).replace(/[^a-zA-Z0-9_-]/g, "") || `corner-${i + 1}`;
  return {
    id,
    name,
    tagline: str(r.tagline, "", 160),
    description: str(r.description, "", MAX_TEXT),
    photos,
    visible: r.visible !== false,
  };
}

function cloneDefaults(): LifestyleHomeConfig {
  const d = DEFAULT_LIFESTYLE_HOME;
  return {
    ...d,
    corners: d.corners.map((c) => ({ ...c, photos: [...c.photos] })),
    pricing: { ...d.pricing },
    faq: d.faq.map((f) => ({ ...f })),
    gallery: [...d.gallery],
  };
}

/** Merges a saved (possibly partial or hostile) value with the defaults. Never throws. A MISSING list falls back to the defaults, an explicitly empty one stays empty. */
export function sanitizeLifestyleHome(raw: unknown): LifestyleHomeConfig {
  const d = DEFAULT_LIFESTYLE_HOME;
  if (!raw || typeof raw !== "object") return cloneDefaults();
  const r = raw as Record<string, unknown>;
  let corners: LifestyleCorner[];
  if (Array.isArray(r.corners)) {
    const seen = new Set<string>();
    corners = [];
    r.corners.slice(0, MAX_CORNERS).forEach((c, i) => {
      const s = sanitizeCorner(c, i);
      if (!s) return;
      let id = s.id;
      while (seen.has(id)) id = `${s.id}-${seen.size + 1}`;
      seen.add(id);
      corners.push({ ...s, id });
    });
  } else {
    corners = d.corners.map((c) => ({ ...c, photos: [...c.photos] }));
  }
  const faq: LifestyleFaq[] = Array.isArray(r.faq)
    ? r.faq
        .slice(0, MAX_FAQ)
        .map((f) => {
          const o = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
          return { q: str(o.q, "", 200), a: str(o.a, "", MAX_TEXT) };
        })
        .filter((f) => f.q && f.a)
    : d.faq.map((f) => ({ ...f }));
  return {
    heroEyebrow: str(r.heroEyebrow, d.heroEyebrow, 120),
    heroTitle: str(r.heroTitle, d.heroTitle, 160),
    heroSubtitle: str(r.heroSubtitle, d.heroSubtitle, 400),
    intro: str(r.intro, d.intro),
    cornersTitle: str(r.cornersTitle, d.cornersTitle, 120),
    cornersIntro: str(r.cornersIntro, d.cornersIntro, 400),
    corners,
    pricing: sanitizePricing(r.pricing),
    pricingNote: str(r.pricingNote, d.pricingNote, 400),
    comboNote: str(r.comboNote, d.comboNote, 600),
    videoTitle: str(r.videoTitle, d.videoTitle, 120),
    videoUrl: typeof r.videoUrl === "string" ? safeMediaUrl(r.videoUrl) : d.videoUrl,
    videoPoster: typeof r.videoPoster === "string" ? safeMediaUrl(r.videoPoster) : d.videoPoster,
    faq,
    gallery: Array.isArray(r.gallery) ? r.gallery.map(safeMediaUrl).filter(Boolean).slice(0, 40) : [...d.gallery],
  };
}

/** Parses the app_settings value (a JSON string). Anything unreadable = the defaults. */
export function parseLifestyleHome(raw: unknown): LifestyleHomeConfig {
  if (typeof raw !== "string" || !raw.trim()) return sanitizeLifestyleHome(null);
  try {
    return sanitizeLifestyleHome(JSON.parse(raw));
  } catch {
    return sanitizeLifestyleHome(null);
  }
}

// ---------- price quote ----------

export type LifestyleQuoteLine = { label: string; amount: number };
export type LifestyleQuote = {
  houseHalfHours: number;
  studioHalfHours: number;
  /** with a combo price house + studio are one bundle: house / studio are then only the shares of the total by time */
  house: number;
  studio: number;
  total: number;
  combo: boolean;
  lines: LifestyleQuoteLine[];
};

/**
 * House price: half an hour = the first half hour; one hour = the hour price (when set; else first + one extra half hour);
 * every further half hour = the extra half-hour price. 0 half hours = 0.
 */
export function houseCost(halfHours: number, p: LifestylePricing): number {
  if (halfHours <= 0) return 0;
  if (halfHours === 1) return p.houseFirstHalfHour;
  if (p.houseHour > 0) return p.houseHour + (halfHours - 2) * p.houseExtraHalfHour;
  return p.houseFirstHalfHour + (halfHours - 1) * p.houseExtraHalfHour;
}

/**
 * Studio price for a part of a combo, in half hours: the first two half hours cost half of the first-hour rate each,
 * every further half hour half of the extra-hour rate (the same pro-rata rule as the studio rental; an odd half hour
 * is priced at the half rate). Studio rental itself has a one-hour minimum; inside a combo the owner allows a half hour.
 */
export function studioCost(halfHours: number, p: LifestylePricing): number {
  if (halfHours <= 0) return 0;
  const first = Math.min(halfHours, 2);
  const rest = Math.max(0, halfHours - 2);
  return Math.round((first * p.studioFirstHour) / 2 + (rest * p.studioExtraHour) / 2);
}

export function quoteLifestyle(houseHalfHours: number, studioHalfHours: number, pricing: LifestylePricing): LifestyleQuote {
  const h = Math.min(pricing.maxHouseHalfHours, Math.max(0, Math.round(houseHalfHours) || 0));
  const s = Math.min(pricing.maxStudioHalfHours, Math.max(0, Math.round(studioHalfHours) || 0));
  // house + studio together with a combo price: one rate per hour of the whole stay
  if (h > 0 && s > 0 && pricing.comboHour > 0) {
    const total = Math.round((pricing.comboHour * (h + s)) / 2);
    const studioShare = Math.round((pricing.comboHour * s) / 2);
    return {
      houseHalfHours: h,
      studioHalfHours: s,
      house: total - studioShare,
      studio: studioShare,
      total,
      combo: true,
      lines: [{ label: `סטודיו לייפסטייל והסטודיו הקלאסי יחד · ${halfHoursLabel(h + s)} (${pricing.comboHour} ₪ לשעה)`, amount: total }],
    };
  }
  const house = houseCost(h, pricing);
  const studio = studioCost(s, pricing);
  const lines: LifestyleQuoteLine[] = [];
  if (h > 0) lines.push({ label: `סטודיו לייפסטייל · ${halfHoursLabel(h)}`, amount: house });
  if (s > 0) lines.push({ label: `הסטודיו הקלאסי · ${halfHoursLabel(s)}`, amount: studio });
  return { houseHalfHours: h, studioHalfHours: s, house, studio, total: house + studio, combo: false, lines };
}

/** 1 -> "חצי שעה", 2 -> "שעה", 3 -> "שעה וחצי", 4 -> "שעתיים", 5 -> "שעתיים וחצי", n -> "N שעות [וחצי]". */
export function halfHoursLabel(n: number): string {
  if (n <= 0) return "";
  if (n === 1) return "חצי שעה";
  const hours = Math.floor(n / 2);
  const half = n % 2 === 1;
  const base = hours === 1 ? "שעה" : hours === 2 ? "שעתיים" : `${hours} שעות`;
  return half ? `${base} וחצי` : base;
}

// ---------- admin sections (reset "by parts") ----------

export type LifestyleSection = "texts" | "corners" | "pricing" | "video" | "faq" | "gallery";

/** Which config keys belong to each editable section of /admin/lifestyle-home (each section can be restored to its default on its own). */
export const LIFESTYLE_SECTIONS: Record<LifestyleSection, { label: string; keys: (keyof LifestyleHomeConfig)[] }> = {
  texts: { label: "כותרות וטקסטים", keys: ["heroEyebrow", "heroTitle", "heroSubtitle", "intro", "cornersTitle", "cornersIntro"] },
  corners: { label: "הפינות והתמונות שלהן", keys: ["corners"] },
  pricing: { label: "מחירים והערות מחיר", keys: ["pricing", "pricingNote", "comboNote"] },
  video: { label: "הסרטון", keys: ["videoTitle", "videoUrl", "videoPoster"] },
  faq: { label: "שאלות נפוצות", keys: ["faq"] },
  gallery: { label: "גלריית תמונות", keys: ["gallery"] },
};

/** `config` with ONE section put back to the defaults (everything else untouched). */
export function applyLifestyleSectionDefaults(config: LifestyleHomeConfig, section: LifestyleSection): LifestyleHomeConfig {
  const fresh = sanitizeLifestyleHome(null);
  const next: Record<string, unknown> = { ...config };
  for (const k of LIFESTYLE_SECTIONS[section].keys) next[k] = fresh[k];
  return sanitizeLifestyleHome(next);
}
