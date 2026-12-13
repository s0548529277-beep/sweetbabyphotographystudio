// "הבית כסטודיו לייפסטייל": the shared contract of the lifestyle-house feature (types, defaults, sanitizer, price quote).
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
  /** studio part of a combo, same rates as the studio rental (first hour / each extra hour; half hours pro rata) */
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
  houseFirstHalfHour: 250,
  houseExtraHalfHour: 50,
  studioFirstHour: 180,
  studioExtraHour: 100,
  maxHouseHalfHours: 8,
  maxStudioHalfHours: 8,
};

export const DEFAULT_LIFESTYLE_HOME: LifestyleHomeConfig = {
  heroEyebrow: "סטודיו לייפסטייל · להשכרה",
  heroTitle: "הבית שלי, הסטודיו שלכם",
  heroSubtitle: "אור טבעי, פינות חמות וקירות לבנים. מקום להשכרה לצילומי לייפסטייל, בבית אמיתי.",
  intro:
    "בנינו בבית שלנו סטודיו לייפסטייל: פינות שונות עם אור טבעי, שאפשר לשכור לשעה או לחצי שעה, ולשלב עם הסטודיו הקלאסי שלנו באותו יום.",
  cornersTitle: "הפינות בבית",
  cornersIntro: "כל פינה נותנת תחושה אחרת. בוחרים את מה שמתאים לצילום, ואפשר לעבור בין הפינות.",
  // Corner names, taglines and descriptions are drafted from what the photos show (no measurements or equipment were invented);
  // the owner must approve the names (there was no written list of corners). Editable in /admin/lifestyle-home.
  corners: [
    {
      id: "piano",
      name: "פינת הפסנתר",
      tagline: "ריהוט לבן, קיר נקי ואור רך",
      description: "קיר לבן נקי, הריהוט הלבן המעוגל של הפינה, צמח ירוק לצד הקיר ושטיח בגווני כחול ואפור. רקע שקט שמתאים למשפחה עם תינוק ולאחים שרצים סביב.",
      photos: ["/lifestyle/photos/piano-1.jpg", "/lifestyle/photos/piano-2.jpg", "/lifestyle/photos/family-table.jpg"],
      visible: true,
    },
    {
      id: "sofa",
      name: "פינת הספה",
      tagline: "ספה קרם עגולה ליד החלון",
      description: "ספה בצבע קרם בקווים מעוגלים, וילון שקוף וחלון לצידה. מקום נעים לאמא עם תינוק, לילדים שמשחקים על השטיח וללחיצת יד בין כולם.",
      photos: ["/lifestyle/photos/sofa-1.jpg", "/lifestyle/photos/sofa-2-crop.jpg", "/lifestyle/photos/sofa-3.jpg", "/lifestyle/photos/family-floor.jpg"],
      visible: true,
    },
    {
      id: "curtains",
      name: "קיר הווילונות והחלון",
      tagline: "וילון שקוף גבוה ושטיח כחול-אפור",
      description: "וילונות לבנים ושקופים, גבוהים, ושטיח בגווני כחול-אפור. רקע רך שמתאים לתנועה: ריצה, ריקוד וחיבוק, וגם לתינוק שנח על פוף לבן.",
      photos: ["/lifestyle/photos/curtain-1.jpg", "/lifestyle/photos/curtain-2.jpg", "/lifestyle/photos/pouf-baby.jpg"],
      visible: true,
    },
    {
      id: "balcony",
      name: "המרפסת",
      tagline: "ראטן, במבוק וריצוף עץ",
      description: "מרפסת עם ריצוף עץ, כוננית ראטן, סולמות במבוק, דקל וכיסא ראטן. אווירה טבעית ופתוחה לצילומי ילדים ומשפחה.",
      photos: ["/lifestyle/photos/balcony-2-crop.jpg", "/lifestyle/photos/balcony-1.jpg"],
      visible: true,
    },
    {
      id: "blanket",
      name: "פינת השמיכה הלבנה",
      tagline: "שמיכה לבנה, קרוב לרצפה",
      description: "שמיכה לבנה על רקע של קיר לבן. מתאימה לתינוקות, לאחים שמתכרבלים יחד ולרגעים שקטים ברמת הרצפה.",
      photos: ["/lifestyle/photos/bed-siblings.jpg", "/lifestyle/photos/bed-sister.jpg"],
      visible: true,
    },
  ],
  pricing: DEFAULT_LIFESTYLE_PRICING,
  pricingNote: "המחיר לפי זמן השהייה בבית. אפשר לבחור חצי שעה או יותר.",
  comboNote: "אפשר לשלב: חצי שעה בבית ואחריה זמן בסטודיו. מחיר חלק הסטודיו לפי מחירון הסטודיו (חצאי שעות באופן יחסי), והוא מופיע בחישוב.",
  videoTitle: "הצצה אל הבית",
  videoUrl: "/lifestyle/video/lifestyle-home.mp4",
  videoPoster: "/lifestyle/video/poster.jpg",
  faq: [
    {
      q: "כמה זה עולה?",
      a: "הבית: 250 ₪ לחצי השעה הראשונה ו-50 ₪ לכל חצי שעה נוספת. המחיר המדויק מוצג ומתעדכן בחישוב שבעמוד, לפני שליחת הבקשה.",
    },
    {
      q: "אפשר לשלב עם הסטודיו?",
      a: "כן. אפשר להתחיל בבית ולעבור לסטודיו, למשל חצי שעה בבית ועוד חצי שעה או שעה בסטודיו. חלק הסטודיו מתומחר לפי מחירון הסטודיו, ובטופס בוחרים כמה זמן בכל מקום.",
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
      q: "מה אפשר לצלם בבית?",
      a: "הבית מתאים לצילומי לייפסטייל של משפחה, ילדים ותינוקות, כמו בתמונות שבעמוד. אפשר לבחור פינה אחת או לעבור בין כמה פינות.",
    },
    {
      q: "והסטודיו הרגיל, ממשיך להיות מושכר?",
      a: "כן. הסטודיו הקלאסי ממשיך להיות מושכר בנפרד, בעמוד השכרת הסטודיו.",
    },
  ],
  gallery: [
    "/lifestyle/photos/family-shoulders.jpg",
    "/lifestyle/photos/details-1.jpg",
    "/lifestyle/photos/curtain-1.jpg",
    "/lifestyle/photos/sofa-1.jpg",
    "/lifestyle/photos/balcony-2-crop.jpg",
    "/lifestyle/photos/bed-siblings.jpg",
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
  house: number;
  studio: number;
  total: number;
  lines: LifestyleQuoteLine[];
};

/** House price: first half hour + each extra half hour. 0 half hours = 0. */
export function houseCost(halfHours: number, p: LifestylePricing): number {
  if (halfHours <= 0) return 0;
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
  const house = houseCost(h, pricing);
  const studio = studioCost(s, pricing);
  const lines: LifestyleQuoteLine[] = [];
  if (h > 0) lines.push({ label: `הבית · ${halfHoursLabel(h)}`, amount: house });
  if (s > 0) lines.push({ label: `הסטודיו · ${halfHoursLabel(s)}`, amount: studio });
  return { houseHalfHours: h, studioHalfHours: s, house, studio, total: house + studio, lines };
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
