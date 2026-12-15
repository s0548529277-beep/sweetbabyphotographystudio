// The photo sets of the price-list mails and drafts, one set per topic — the strip of four photos at the top of the mail.
// Owner request 2026-12-15: "כל אחד עם תמונות בשבילו" + "ניהול החלפת תמונות באתר שמנהל הכנת טיוטות, וואצפ ושליחה מהירה".
//
// Pure module (no I/O). The saved setting (app_settings key `price_list_photo_sets`, edited in /admin/email-photos) beats the
// defaults; the defaults are the photos the site already keeps: the sample baby / family photos of the draft assistant
// (`email_drafts_sample_photos`) for newborn / family, and photos shipped in public/email/ for the other topics.
import { outdoorStrip } from "./email-draft-design";

export const PHOTO_SETS_KEY = "price_list_photo_sets";
/** The draft assistant's older setting (sample baby / family photos), still the default for newborn / outdoor. */
export const PHOTOS_BASE_KEY_LEGACY = "email_drafts_sample_photos";

export type PhotoTopic = "newborn" | "outdoor" | "halaka" | "smash" | "lifestyle" | "studio";

export const PHOTO_TOPICS: Array<{ id: PhotoTopic; label: string; hint: string }> = [
  { id: "newborn", label: "ניו בורן וסל לידה", hint: "תינוקות. למחירון ניו בורן, למימוש סל לידה ולטיוטות על ניו בורן." },
  { id: "outdoor", label: "צילומי חוץ ומשפחה", hint: "ילדים ומשפחות. אם יש פחות מארבע תמונות, ישלימו אותן תמונה של ילד בנחל ותמונה נוספת מהגלריה." },
  { id: "halaka", label: "חלאקה", hint: "ריק = ארבע תמונות מהגלריה של אתר הצלמת (בנים, חלאקה ולימודים בטבע)." },
  { id: "smash", label: "סמאש קייק וגיל שנה", hint: "תינוקות עם עוגה, בלונים וקישוטים." },
  { id: "lifestyle", label: "לייף סטייל", hint: "רגעים טבעיים של ילדים ומשפחות." },
  { id: "studio", label: "צילומי סטודיו", hint: "תמונות מהסטודיו. לטיוטות ולמייל המחירון של הסטודיו." },
];

const SITE = "https://sweetbabyphoto.shop";
const emailPhoto = (name: string, n: number) => Array.from({ length: n }, (_, i) => `${SITE}/email/${name}-${i + 1}.jpg`);

/** Photos shipped with the site (public/email/). Empty = the sample photos of the draft assistant are used instead (newborn, outdoor). */
export const DEFAULT_STRIPS: Record<PhotoTopic, string[]> = {
  newborn: [],
  outdoor: [],
  halaka: emailPhoto("halaka-photo", 4),
  smash: emailPhoto("smash-photo", 4),
  lifestyle: emailPhoto("lifestyle-photo", 4),
  // The two photos without a child (studio-photo-1 = the empty room, studio-photo-3 = the window room) were replaced by house photos
  // with a child (owner, 2026-12-15): children only. studio-photo-2 and -4 (a child on the sofa / the rattan bed) stay.
  studio: [
    `${SITE}/email/studio-house-1.jpg`,
    `${SITE}/email/studio-photo-2.jpg`,
    `${SITE}/email/studio-house-2.jpg`,
    `${SITE}/email/studio-photo-4.jpg`,
  ],
};

export type PhotoSetsSetting = {
  strips: Partial<Record<PhotoTopic, string[]>>;
  /** Photos of the three arched cards of the lifestyle price list (the newborn / outdoor cards are set in /admin/email-design). */
  cards: { lifestyle?: string[] };
};

const isUrl = (u: unknown): u is string => typeof u === "string" && (/^https:\/\/\S{4,900}$/.test(u) || /^\/[\w\-./%]{2,400}$/.test(u));
const clean = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.filter(isUrl).slice(0, max) : []);

/** Keeps only addresses of this site or https images, at most four per strip and three per card row. */
export function sanitizePhotoSets(raw: unknown): PhotoSetsSetting {
  const r = (raw && typeof raw === "object" ? raw : {}) as { strips?: Record<string, unknown>; cards?: Record<string, unknown> };
  const strips: PhotoSetsSetting["strips"] = {};
  for (const t of PHOTO_TOPICS) {
    const list = clean(r.strips?.[t.id], 4);
    if (list.length) strips[t.id] = list;
  }
  const lifestyleCards = clean(r.cards?.lifestyle, 3);
  return { strips, cards: lifestyleCards.length ? { lifestyle: lifestyleCards } : {} };
}

export type ResolvedPhotoSets = {
  /** The strip of each topic, ready to go above the mail text (at most four). Outdoor already holds the stream photo when it has fewer than four. */
  strips: Record<PhotoTopic, string[]>;
  /** Hero photo only when no outdoor photo is known at all. */
  outdoorHero: string | null;
  lifestyleCards: string[];
};

/**
 * Saved photos beat the defaults. `legacy` = the draft assistant's sample photos (`email_drafts_sample_photos`): babies for
 * newborn, older children for outdoor / family. `absolutize` makes an address work inside a mail (relative -> site address,
 * signed storage address -> the site's /media proxy); the caller passes `emailThumbUrl`, tests pass the identity.
 */
export function resolvePhotoSets(
  saved: PhotoSetsSetting | null | undefined,
  legacy: { newborn: string[]; family: string[] },
  absolutize: (u: string) => string = (u) => u,
): ResolvedPhotoSets {
  const s = saved ?? { strips: {}, cards: {} };
  const abs = (list: string[] | undefined) => (list ?? []).map(absolutize);
  const newborn = abs(s.strips.newborn?.length ? s.strips.newborn : legacy.newborn).slice(0, 4);
  const outdoorBase = abs(s.strips.outdoor?.length ? s.strips.outdoor : legacy.family);
  const out = outdoorStrip(outdoorBase);
  const outdoor = out.photos;
  const pick = (t: PhotoTopic, fallback: string[]) => abs(s.strips[t]?.length ? s.strips[t] : fallback).slice(0, 4);
  const lifestyle = pick("lifestyle", DEFAULT_STRIPS.lifestyle);
  return {
    strips: {
      newborn,
      outdoor,
      halaka: pick("halaka", DEFAULT_STRIPS.halaka),
      smash: pick("smash", DEFAULT_STRIPS.smash),
      lifestyle,
      studio: pick("studio", DEFAULT_STRIPS.studio),
    },
    outdoorHero: out.heroPhoto,
    lifestyleCards: abs(s.cards.lifestyle).length ? abs(s.cards.lifestyle).slice(0, 3) : lifestyle.slice(0, 3),
  };
}
