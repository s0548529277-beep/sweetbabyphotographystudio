// Client feedback quiz (/feedback) and its admin results page (/admin/feedback): the pure logic, no server and no UI.
// Option key: `site_feedback` (OFF by default, see site-options.ts).
// Storage: ONE ROW PER ANSWER in the existing key/value table app_settings, key `feedback:<uuid>`, value = JSON (StoredFeedback).
// No migration. The table is admin-only (RLS), so answers are written with the service role and read only through admin server functions.

export const FEEDBACK_OPTION_KEY = "site_feedback";
export const FEEDBACK_KEY_PREFIX = "feedback:";

/** Length caps. The whole request is also capped, so nobody can use the public form as free storage. */
export const FEEDBACK_LIMITS = {
  name: 80,
  tag: 60,
  tags: 12,
  short: 200,
  text: 1500,
  comment: 2000,
  /** max characters of the raw JSON request */
  payloadChars: 12_000,
  /** max answers kept in the table; past this the public form refuses calmly */
  maxStored: 2000,
} as const;

/** Throttle: per visitor address per minute, and one global brake for the whole form. */
export const FEEDBACK_THROTTLE = { perIpPerMinute: 3, globalMax: 10, globalWindowMs: 10 * 60_000 } as const;

export const CONSENT_LABEL = "מאשרת לפרסם בשמי";

export const RATING_LABEL: Record<number, string> = {
  1: "לא טוב",
  2: "פחות",
  3: "בסדר",
  4: "טוב מאוד",
  5: "מעולה",
};

export const LIKED_OPTIONS = [
  "האווירה הרגועה",
  "היחס והסבלנות",
  "הנוחות והשקט",
  "התמונות עצמן",
  "האביזרים והסטים",
  "ההכוונה והליווי",
  "התקשורת והזמינות",
] as const;

/** Exclusive pick on the "missing" step. */
export const MISSING_NONE = "שום דבר, היה מושלם";
export const MISSING_OPTIONS = [
  MISSING_NONE,
  "עוד זמן",
  "עוד אביזרים וסטים",
  "יותר הסבר מראש",
  "עוד תמונות",
  "מענה מהיר יותר",
  "שעות נוחות יותר",
] as const;

/** Exclusive pick on the add-on step. */
export const ADDON_NONE = "אין תוסף, זה מספיק";
export const ADDON_OPTIONS = [
  "אלבום מעוצב",
  "תמונות גדולות לתלייה",
  "עוד תמונות מעובדות",
  "צילומי אחים",
  "סט אביזרים נוסף",
  "סרטון קצר מהצילום",
  ADDON_NONE,
] as const;

export const PRICE_OPTIONS = [
  { id: "fair", label: "המחיר הוגן ומתאים" },
  { id: "more", label: "קיבלתי הרבה, אפשר היה לבקש יותר" },
  { id: "less", label: "המחיר היה גבוה לי" },
] as const;

export const FOUND_OPTIONS = [
  { id: "friend", label: "המלצה מחברה או משפחה" },
  { id: "whatsapp", label: "קבוצת וואטסאפ" },
  { id: "print", label: "מודעה בדפוס" },
  { id: "google", label: "גוגל או האתר" },
  { id: "returning", label: "הכרנו מקודם" },
  { id: "other", label: "אחר" },
] as const;

export type PriceId = (typeof PRICE_OPTIONS)[number]["id"];
export type FoundId = (typeof FOUND_OPTIONS)[number]["id"];

export const PRICE_LABEL: Record<string, string> = Object.fromEntries(PRICE_OPTIONS.map((o) => [o.id, o.label]));
export const FOUND_LABEL: Record<string, string> = Object.fromEntries(FOUND_OPTIONS.map((o) => [o.id, o.label]));

/** What a visitor's answers look like after validation (nothing is trusted from the request). */
export type CleanFeedback = {
  name: string | null;
  rating: number | null;
  liked: string[];
  likedText: string | null;
  missing: string[];
  missingText: string | null;
  addons: string[];
  addonOther: string | null;
  price: PriceId | null;
  priceTarget: string | null;
  found: FoundId | null;
  foundOther: string | null;
  comment: string | null;
  /** she ticked "מאשרת לפרסם בשמי" (only counts when she wrote something to publish) */
  consent: boolean;
};

/** The JSON kept in app_settings.value. */
export type StoredFeedback = CleanFeedback & {
  v: 1;
  id: string;
  createdAt: string;
  /** the owner's flag "approved for publishing"; nothing reads it yet */
  approved: boolean;
};

export const feedbackKey = (id: string) => `${FEEDBACK_KEY_PREFIX}${id}`;

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

/** Trimmed text, control characters removed, capped by characters (not cut in the middle of an emoji); empty = null. */
export function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!s) return null;
  const chars = Array.from(s);
  return (chars.length > max ? chars.slice(0, max).join("").trim() : s) || null;
}

/** Only known options, no duplicates, at most `FEEDBACK_LIMITS.tags`. When the exclusive "none" option is present it stands alone. */
export function cleanTags(v: unknown, allowed: readonly string[], exclusive?: string): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== "string" || x.length > FEEDBACK_LIMITS.tag) continue;
    if (allowed.includes(x) && !out.includes(x)) out.push(x);
    if (out.length >= FEEDBACK_LIMITS.tags) break;
  }
  if (exclusive && out.includes(exclusive)) return [exclusive];
  return out;
}

const oneOf = <T extends string>(v: unknown, ids: readonly T[]): T | null => (typeof v === "string" && (ids as readonly string[]).includes(v) ? (v as T) : null);

/** The honeypot: a hidden field real visitors never fill. A filled one means a bot, so nothing is stored. */
export function isHoneypotHit(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const w = (raw as Record<string, unknown>)["website"];
  return typeof w === "string" && w.trim().length > 0;
}

export type ValidateResult = { ok: true; value: CleanFeedback } | { ok: false; error: string };

export const ERR_EMPTY = "אפשר לדלג על כל שאלה, אבל צריך לענות על אחת לפחות.";
export const ERR_BAD = "משהו בשאלון לא תקין. אפשר לרענן את העמוד ולנסות שוב.";

/** Validates and cleans what the public form sent. Every question is optional, but at least one answer is required. */
export function validateFeedbackInput(raw: unknown): ValidateResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: ERR_BAD };
  let size = 0;
  try {
    size = JSON.stringify(raw).length;
  } catch {
    return { ok: false, error: ERR_BAD };
  }
  if (size > FEEDBACK_LIMITS.payloadChars) return { ok: false, error: ERR_BAD };

  const r = raw as Record<string, unknown>;
  const ratingRaw = r["rating"];
  const rating = typeof ratingRaw === "number" && Number.isInteger(ratingRaw) && ratingRaw >= 1 && ratingRaw <= 5 ? ratingRaw : null;
  const price = oneOf(r["price"], PRICE_OPTIONS.map((o) => o.id));
  const found = oneOf(r["found"], FOUND_OPTIONS.map((o) => o.id));

  const value: CleanFeedback = {
    name: cleanText(r["name"], FEEDBACK_LIMITS.name),
    rating,
    liked: cleanTags(r["liked"], LIKED_OPTIONS),
    likedText: cleanText(r["likedText"], FEEDBACK_LIMITS.short),
    missing: cleanTags(r["missing"], MISSING_OPTIONS, MISSING_NONE),
    missingText: cleanText(r["missingText"], FEEDBACK_LIMITS.short),
    addons: cleanTags(r["addons"], ADDON_OPTIONS, ADDON_NONE),
    addonOther: cleanText(r["addonOther"], FEEDBACK_LIMITS.short),
    price,
    priceTarget: price === "less" ? cleanText(r["priceTarget"], FEEDBACK_LIMITS.name) : null,
    found,
    foundOther: found === "other" ? cleanText(r["foundOther"], FEEDBACK_LIMITS.short) : null,
    comment: cleanText(r["comment"], FEEDBACK_LIMITS.comment),
    consent: false,
  };
  // Permission to publish only means something when she wrote words of her own.
  value.consent = r["consent"] === true && Boolean(value.comment || value.likedText);

  if (!hasAnyAnswer(value)) return { ok: false, error: ERR_EMPTY };
  return { ok: true, value };
}

export function hasAnyAnswer(v: CleanFeedback): boolean {
  return Boolean(
    v.rating ||
      v.liked.length ||
      v.likedText ||
      v.missing.length ||
      v.missingText ||
      v.addons.length ||
      v.addonOther ||
      v.price ||
      v.found ||
      v.comment,
  );
}

export function toStored(clean: CleanFeedback, id: string, nowIso: string): StoredFeedback {
  return { v: 1, id, createdAt: nowIso, approved: false, ...clean };
}

/** Reads one kv row back. Anything unreadable is skipped (null); the id comes from the key. */
export function parseStored(key: string, value: unknown): StoredFeedback | null {
  if (!key.startsWith(FEEDBACK_KEY_PREFIX) || typeof value !== "string") return null;
  let j: any;
  try {
    j = JSON.parse(value);
  } catch {
    return null;
  }
  if (!j || typeof j !== "object" || typeof j.createdAt !== "string" || Number.isNaN(Date.parse(j.createdAt))) return null;
  const strs = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === "string").slice(0, FEEDBACK_LIMITS.tags) : []);
  const txt = (s: unknown, max: number) => cleanText(s, max);
  const price = oneOf(j.price, PRICE_OPTIONS.map((o) => o.id));
  const found = oneOf(j.found, FOUND_OPTIONS.map((o) => o.id));
  return {
    v: 1,
    id: key.slice(FEEDBACK_KEY_PREFIX.length),
    createdAt: j.createdAt,
    approved: j.approved === true,
    name: txt(j.name, FEEDBACK_LIMITS.name),
    rating: Number.isInteger(j.rating) && j.rating >= 1 && j.rating <= 5 ? j.rating : null,
    liked: strs(j.liked),
    likedText: txt(j.likedText, FEEDBACK_LIMITS.short),
    missing: strs(j.missing),
    missingText: txt(j.missingText, FEEDBACK_LIMITS.short),
    addons: strs(j.addons),
    addonOther: txt(j.addonOther, FEEDBACK_LIMITS.short),
    price,
    priceTarget: txt(j.priceTarget, FEEDBACK_LIMITS.name),
    found,
    foundOther: txt(j.foundOther, FEEDBACK_LIMITS.short),
    comment: txt(j.comment, FEEDBACK_LIMITS.comment),
    consent: j.consent === true,
  };
}

/** Newest first. */
export function sortNewestFirst(rows: StoredFeedback[]): StoredFeedback[] {
  return [...rows].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

// ---------------------------------------------------------------------------------------------
// Throttle (pure parts)
// ---------------------------------------------------------------------------------------------

/**
 * Best-effort per-key (visitor address) limit: at most `limit` hits per `windowMs`. `hits` lives in the server's memory,
 * so it is per running instance, which is enough to stop a script hammering the form.
 */
export function allowHit(
  hits: Map<string, number[]>,
  key: string,
  now: number,
  limit: number = FEEDBACK_THROTTLE.perIpPerMinute,
  windowMs = 60_000,
): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  // Do not let the map grow without bound.
  if (hits.size > 500) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  }
  return true;
}

/** One brake for the whole form: too many answers stored lately (the newest ones are enough to look at). */
export function tooManyRecent(
  createdAts: string[],
  now: number,
  max: number = FEEDBACK_THROTTLE.globalMax,
  windowMs: number = FEEDBACK_THROTTLE.globalWindowMs,
): boolean {
  let n = 0;
  for (const c of createdAts) {
    const t = Date.parse(c);
    if (!Number.isNaN(t) && now - t < windowMs) n++;
  }
  return n >= max;
}

// ---------------------------------------------------------------------------------------------
// Summary for the admin page
// ---------------------------------------------------------------------------------------------

export type Bar = { label: string; n: number };
export type BarGroup = { bars: Bar[]; answered: number };

export type FeedbackSummary = {
  total: number;
  rated: number;
  average: number | null;
  ratings: Bar[];
  liked: BarGroup;
  missing: BarGroup;
  addons: BarGroup;
  price: BarGroup;
  found: BarGroup;
  priceTargets: string[];
  consentCount: number;
  approvedCount: number;
};

function countTags(rows: StoredFeedback[], pick: (r: StoredFeedback) => string[], options: readonly string[]): BarGroup {
  const counts = new Map<string, number>(options.map((o) => [o, 0]));
  let answered = 0;
  for (const r of rows) {
    const list = pick(r);
    if (list.length) answered++;
    for (const t of list) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  // Most chosen first; ties keep the order of the options.
  const bars = [...counts.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  return { bars, answered };
}

export function summarizeFeedback(rows: StoredFeedback[]): FeedbackSummary {
  const rated = rows.filter((r) => r.rating !== null);
  const average = rated.length ? Math.round((rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length) * 10) / 10 : null;
  const priceBars = PRICE_OPTIONS.map((o) => ({ label: o.label, n: rows.filter((r) => r.price === o.id).length }));
  const foundBars = FOUND_OPTIONS.map((o) => ({ label: o.label, n: rows.filter((r) => r.found === o.id).length }));
  return {
    total: rows.length,
    rated: rated.length,
    average,
    ratings: [5, 4, 3, 2, 1].map((v) => ({ label: `${RATING_LABEL[v]} (${v})`, n: rated.filter((r) => r.rating === v).length })),
    liked: countTags(rows, (r) => r.liked, LIKED_OPTIONS),
    missing: countTags(rows, (r) => r.missing, MISSING_OPTIONS),
    addons: countTags(rows, (r) => r.addons, ADDON_OPTIONS),
    price: { bars: priceBars, answered: rows.filter((r) => r.price).length },
    found: { bars: foundBars, answered: rows.filter((r) => r.found).length },
    priceTargets: rows.filter((r) => r.priceTarget).map((r) => r.priceTarget as string),
    consentCount: rows.filter((r) => r.consent).length,
    approvedCount: rows.filter((r) => r.approved).length,
  };
}

/** Share of `n` out of `total`, whole percent; 0 when nothing was answered. */
export function percent(n: number, total: number): number {
  return total > 0 ? Math.round((n / total) * 100) : 0;
}
