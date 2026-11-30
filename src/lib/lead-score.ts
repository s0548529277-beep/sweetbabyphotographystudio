// How warm a lead is (חם / פושר / קר), from fixed and visible rules, so the owner knows whom to answer first.
// Works for EVERY kind of lead: the inquiry leads of /admin/leads (mail, WhatsApp, phone, forms...) and the funnel
// quiz leads of /admin/funnel-leads (until now only those had a "hot" flag). Pure code, no network, covered by tests.
// The weights are editable (app_settings key `lead_score_weights`, see lead-score.server.ts); this file only holds the
// defaults, the clean-up of a saved value and the calculation. Modelled on the nisan portal's lead-score.ts.

export type LeadTier = "hot" | "warm" | "cold";

/** Lead tiers, in the masculine ("ליד חם"), as the rest of the studio admin writes them. */
export const TIER_LABEL: Record<LeadTier, string> = { hot: "חם", warm: "פושר", cold: "קר" };
export const TIER_ORDER: Record<LeadTier, number> = { hot: 0, warm: 1, cold: 2 };

/** The app_settings key that holds the edited weights (one JSON string). */
export const LEAD_SCORE_WEIGHTS_KEY = "lead_score_weights";

export type WeightKey =
  | "source_funnel"
  | "source_whatsapp"
  | "source_phone"
  | "source_form"
  | "source_referral"
  | "source_email"
  | "source_other"
  | "phone"
  | "email"
  | "topic"
  | "detailed_message"
  | "funnel_hot"
  | "engaged"
  | "fresh_day"
  | "fresh_3days"
  | "stale"
  | "hot_at"
  | "warm_at";

export type ScoreWeights = Record<WeightKey, number>;

export const DEFAULT_WEIGHTS: ScoreWeights = {
  source_funnel: 25,
  source_whatsapp: 20,
  source_phone: 20,
  source_form: 15,
  source_referral: 20,
  source_email: 10,
  source_other: 5,
  phone: 20,
  email: 10,
  topic: 10,
  detailed_message: 10,
  funnel_hot: 20,
  engaged: 15,
  fresh_day: 25,
  fresh_3days: 10,
  stale: -20,
  hot_at: 60,
  warm_at: 35,
};

export type WeightField = { key: WeightKey; label: string; hint: string; group: "source" | "details" | "timing" | "limits" };

/** The fields of the editing card, in display order. */
export const WEIGHT_FIELDS: WeightField[] = [
  { key: "source_funnel", label: "מילאה שאלון באתר", hint: "נקודות למי שהגיעה משאלון ההתאמה", group: "source" },
  { key: "source_whatsapp", label: "כתבה בוואטסאפ", hint: "נקודות למי שפנתה בוואטסאפ", group: "source" },
  { key: "source_phone", label: "התקשרה", hint: "נקודות למי שפנתה בטלפון", group: "source" },
  { key: "source_form", label: "טופס, בקשה או שריון באתר", hint: "טופס באתר, בקשת צילום, הזמנה שלא הושלמה", group: "source" },
  { key: "source_referral", label: "הופנתה דרך שולמית", hint: "נקודות למי שהגיעה בהפניה", group: "source" },
  { key: "source_email", label: "כתבה במייל", hint: "נקודות למי שפנתה במייל", group: "source" },
  { key: "source_other", label: "מקור אחר", hint: "כל מקור שלא מופיע למעלה", group: "source" },
  { key: "phone", label: "השאירה טלפון", hint: "יש מספר לחזור אליו", group: "details" },
  { key: "email", label: "השאירה מייל", hint: "יש כתובת מייל", group: "details" },
  { key: "topic", label: "ברור מה היא רוצה", hint: "הנושא נבחר (לא \"אחר\")", group: "details" },
  { key: "detailed_message", label: "כתבה הודעה מפורטת", hint: "הודעה של 40 תווים ומעלה", group: "details" },
  { key: "funnel_hot", label: "השאלון סימן אותה כחמה", hint: "בונוס לליד שהשאלון עצמו סימן כחם", group: "details" },
  { key: "engaged", label: "בשיחה איתה כרגע", hint: "הסטטוס \"בשיחה\" או \"נשלח מעקב\"", group: "details" },
  { key: "fresh_day", label: "פנייה מהיממה האחרונה", hint: "נקודות לפנייה טרייה", group: "timing" },
  { key: "fresh_3days", label: "פנייה מ-3 הימים האחרונים", hint: "נקודות לפנייה בת יום עד שלושה ימים", group: "timing" },
  { key: "stale", label: "פנייה ישנה (מעל שבועיים)", hint: "מספר שלילי מוריד את הציון", group: "timing" },
  { key: "hot_at", label: "מ-כמה נקודות הליד חם", hint: "ציון זה ומעלה = חם", group: "limits" },
  { key: "warm_at", label: "מ-כמה נקודות הליד פושר", hint: "מתחת לזה = קר", group: "limits" },
];

export const WEIGHT_GROUP_TITLE: Record<WeightField["group"], string> = {
  source: "איך הגיעה",
  details: "מה ידוע עליה",
  timing: "כמה זמן עבר",
  limits: "גבולות הדירוג",
};

const POINTS_MIN = -100;
const POINTS_MAX = 100;

/** Keeps only known keys with finite numbers (rounded and kept in range), the rest follow the defaults. Never throws. */
export function sanitizeWeights(input: unknown): ScoreWeights {
  const out: ScoreWeights = { ...DEFAULT_WEIGHTS };
  if (input && typeof input === "object") {
    for (const f of WEIGHT_FIELDS) {
      const v = (input as Record<string, unknown>)[f.key];
      const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
      if (typeof n === "number" && Number.isFinite(n)) {
        out[f.key] = Math.max(POINTS_MIN, Math.min(POINTS_MAX, Math.round(n)));
      }
    }
  }
  // Thresholds are not negative, and "warm" can never be above "hot".
  out.hot_at = Math.max(1, out.hot_at);
  out.warm_at = Math.max(0, Math.min(out.warm_at, out.hot_at));
  return out;
}

/** Parses the app_settings value (a JSON string). Anything unreadable means "nothing saved", i.e. the defaults. */
export function parseWeights(raw: unknown): ScoreWeights {
  if (typeof raw !== "string" || !raw.trim()) return { ...DEFAULT_WEIGHTS };
  try {
    return sanitizeWeights(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_WEIGHTS };
  }
}

export type ScorableLead = {
  /** inquiry stage (new / replied / in_talk / follow_up / booked / not_relevant) or funnel status (new / handled) */
  status: string;
  /** inquiry_leads.source, or "funnel" for a funnel quiz lead */
  source: string;
  phone?: string | null;
  email?: string | null;
  /** inquiry_leads.topic ("other" and empty count as not clear) */
  topic?: string | null;
  message?: string | null;
  created_at: string;
  /** funnel quiz lead that the quiz itself marked as hot */
  funnelHot?: boolean;
};

export type LeadScore = { score: number; tier: LeadTier | null; reasons: string[] };

/** A finished lead (booked, not relevant, handled) gets no tier: there is nothing left to decide. */
const CLOSED_STATUSES = ["booked", "not_relevant", "handled"];
export const isScorableStatus = (status: string): boolean => !CLOSED_STATUSES.includes(status);

const SOURCE_GROUP: Record<string, [WeightKey, string]> = {
  funnel: ["source_funnel", "מילאה שאלון באתר"],
  quiz_photographer: ["source_funnel", "מילאה שאלון באתר"],
  whatsapp: ["source_whatsapp", "כתבה בוואטסאפ"],
  phone: ["source_phone", "התקשרה"],
  site_form: ["source_form", "מילאה טופס באתר"],
  site_inquiry: ["source_form", "מילאה טופס באתר"],
  photography_request: ["source_form", "ביקשה צילום באתר"],
  booking_draft: ["source_form", "התחילה לשריין סטודיו"],
  booking: ["source_form", "שריינה סטודיו"],
  shulamit: ["source_referral", "הופנתה דרך שולמית"],
  email: ["source_email", "כתבה במייל"],
};

const HOUR = 3_600_000;
const has = (v: unknown): boolean => typeof v === "string" && v.trim().length > 0;

export function scoreLead(lead: ScorableLead, weights: ScoreWeights = DEFAULT_WEIGHTS, now: Date = new Date()): LeadScore {
  if (!isScorableStatus(lead.status)) return { score: 0, tier: null, reasons: [] };
  let score = 0;
  const reasons: string[] = [];
  const add = (points: number, reason: string) => {
    if (!points) return;
    score += points;
    if (reason) reasons.push(reason);
  };

  const [sourceKey, sourceReason] = SOURCE_GROUP[lead.source] ?? ["source_other", ""];
  add(weights[sourceKey], sourceReason);
  if (has(lead.phone)) add(weights.phone, "השאירה טלפון");
  if (has(lead.email)) add(weights.email, "השאירה מייל");
  if (has(lead.topic) && lead.topic !== "other") add(weights.topic, "ברור מה היא רוצה");
  if (has(lead.message) && (lead.message ?? "").trim().length >= 40) add(weights.detailed_message, "כתבה הודעה מפורטת");
  if (lead.funnelHot) add(weights.funnel_hot, "השאלון סימן אותה כחמה");
  if (lead.status === "in_talk" || lead.status === "follow_up") add(weights.engaged, "בשיחה איתה");

  const created = Date.parse(lead.created_at);
  if (Number.isFinite(created)) {
    const age = now.getTime() - created;
    if (age < 24 * HOUR) add(weights.fresh_day, "פנייה טרייה");
    else if (age < 72 * HOUR) add(weights.fresh_3days, "פנייה מהימים האחרונים");
    else if (age > 14 * 24 * HOUR) add(weights.stale, "הפנייה ישנה");
  }

  score = Math.max(0, Math.min(100, score));
  const tier: LeadTier = score >= weights.hot_at ? "hot" : score >= weights.warm_at ? "warm" : "cold";
  return { score, tier, reasons };
}

/** Hot first, then warm, then cold, then finished ones; inside a tier the newer lead comes first. */
export function sortByHeat<T extends ScorableLead>(leads: T[], weights: ScoreWeights = DEFAULT_WEIGHTS, now: Date = new Date()): T[] {
  const rank = (l: T) => {
    const { tier } = scoreLead(l, weights, now);
    return tier ? TIER_ORDER[tier] : 3;
  };
  return [...leads].sort((a, b) => rank(a) - rank(b) || Date.parse(b.created_at) - Date.parse(a.created_at));
}

/** An inquiry_leads row (/admin/leads). The time she reached out is first_contact_at. */
export function fromInquiryLead(l: {
  status: string;
  source: string;
  phone?: string | null;
  email?: string | null;
  topic?: string | null;
  message?: string | null;
  first_contact_at?: string | null;
  created_at: string;
}): ScorableLead {
  return {
    status: l.status,
    source: l.source,
    phone: l.phone,
    email: l.email,
    topic: l.topic,
    message: l.message,
    created_at: l.first_contact_at || l.created_at,
  };
}

/** A funnel_leads row (/admin/funnel-leads): status new / handled, is_hot set by the quiz. */
export function fromFunnelLead(l: { status: string; phone?: string | null; email?: string | null; is_hot?: boolean | null; created_at: string }): ScorableLead {
  return { status: l.status, source: "funnel", phone: l.phone, email: l.email, created_at: l.created_at, funnelHot: !!l.is_hot };
}

/** How many open leads are in each tier (for the summary line of the rules card). */
export function countTiers(leads: ScorableLead[], weights: ScoreWeights = DEFAULT_WEIGHTS, now: Date = new Date()): Record<LeadTier, number> {
  const out: Record<LeadTier, number> = { hot: 0, warm: 0, cold: 0 };
  for (const l of leads) {
    const { tier } = scoreLead(l, weights, now);
    if (tier) out[tier] += 1;
  }
  return out;
}
