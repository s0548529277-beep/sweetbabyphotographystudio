// Pure helpers of the leads screen (/admin/leads): which source chip a lead belongs to, which section it sits in,
// how long she has been waiting, search, sorting and the "removed automatically" log. No React, no network, so it is
// covered by leads-view.test.ts. Stage keys / labels live in lead-status.ts, the sweep log shape in lead-hygiene.ts.
import { OPEN_LEAD_STAGES, israelWallToIso } from "./lead-status";
import type { SweepLogEntry } from "./lead-hygiene";

/** A row of public.inquiry_leads as the screen reads it. */
export type LeadRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  source: string;
  topic: string;
  message: string | null;
  status: string;
  referred_to_shulamit: boolean;
  remind_at: string | null;
  first_contact_at: string;
  last_contact_at: string | null;
  follow_up_sent_at: string | null;
  gmail_thread_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at?: string | null;
};

export const TOPIC_LABEL: Record<string, string> = {
  newborn: "ניו בורן",
  birth_basket: "סל לידה",
  upsherin: "חלאקה",
  family: "משפחה / ילדים",
  outdoor: "צילומי חוץ",
  studio: "השכרת סטודיו",
  props: "השכרת אביזרים",
  other: "אחר",
};

export const SOURCE_LABEL: Record<string, string> = {
  email: "מייל",
  site_form: "טופס באתר",
  whatsapp: "וואטסאפ",
  phone: "טלפון",
  photography_request: "בקשת צילום",
  funnel: "שאלון באתר",
  booking_draft: "הזמנה שלא הושלמה",
  booking: "שריון סטודיו",
  quiz_photographer: "שאלון אתר הצלמת",
  site_inquiry: "פנייה מהאתר",
  lifestyle_house: "הבית — לייפסטייל",
  shulamit: "דרך שולמית",
  other: "אחר",
};

// ---------- source chips ----------

export type SourceGroupKey = "phone" | "quiz" | "funnel" | "chat" | "form" | "email" | "other";

/**
 * The source chips of the filter row. The real `source` values are grouped like this:
 *  - טלפון = phone; שאלון = quiz_photographer (the quiz of the photographer site); משפך = funnel (the studio funnels);
 *  - צ'אט = whatsapp (the site chat's notices share the value site_inquiry with the forms, so they sit under טופס);
 *  - טופס = site_form, site_inquiry, photography_request, lifestyle_house (בקשת הבית כסטודיו לייפסטייל); מייל = email;
 *  - אחר = everything else (unfinished booking, studio hold, via Shulamit, other, any value not listed).
 */
export const SOURCE_GROUPS: { key: SourceGroupKey; label: string; sources: string[] }[] = [
  { key: "phone", label: "טלפון", sources: ["phone"] },
  { key: "quiz", label: "שאלון", sources: ["quiz_photographer"] },
  { key: "funnel", label: "משפך", sources: ["funnel"] },
  { key: "chat", label: "צ'אט", sources: ["whatsapp"] },
  { key: "form", label: "טופס", sources: ["site_form", "site_inquiry", "photography_request", "lifestyle_house"] },
  { key: "email", label: "מייל", sources: ["email"] },
  { key: "other", label: "אחר", sources: [] },
];

export function sourceGroupOf(source: string | null | undefined): SourceGroupKey {
  const s = String(source ?? "");
  for (const g of SOURCE_GROUPS) if (g.sources.includes(s)) return g.key;
  return "other";
}

// ---------- stages, sections ----------

/** The stepper on a card, in order. "לא רלוונטי" is not a step: it is a separate button. */
export const STEPS: { key: string; label: string }[] = [
  { key: "new", label: "חדש" },
  { key: "replied", label: "נענתה" },
  { key: "in_talk", label: "בשיחה" },
  { key: "follow_up", label: "מעקב" },
  { key: "booked", label: "סגרה" },
];
export const stepIndex = (status: string): number => STEPS.findIndex((s) => s.key === status);

/** Side stripe of a card by stage (same colour family as the stage tags). */
export const STAGE_STRIPE: Record<string, string> = {
  new: "border-r-rose-400",
  replied: "border-r-sky-400",
  in_talk: "border-r-violet-400",
  follow_up: "border-r-amber-400",
  booked: "border-r-emerald-400",
  not_relevant: "border-r-stone-300",
};

export type LeadSectionKey = "now" | "followup" | "talk" | "closed";

export const LEAD_SECTIONS: { key: LeadSectionKey; title: string; description: string }[] = [
  { key: "now", title: "דורשות מענה עכשיו", description: "פניות חדשות שעוד לא נענו, מהוותיקה לחדשה." },
  { key: "followup", title: "במעקב / תזכורת", description: "נענו וממתינות לתשובה שלהן, או שקבעת להן תזכורת." },
  { key: "talk", title: "בשיחה", description: "שיחה פעילה כרגע." },
  { key: "closed", title: "סגורות", description: "סגרו הזמנה או שסומנו כלא רלוונטיות." },
];

export function sectionOf(status: string): LeadSectionKey {
  switch (status) {
    case "replied":
    case "follow_up":
      return "followup";
    case "in_talk":
      return "talk";
    case "booked":
    case "not_relevant":
      return "closed";
    default:
      return "now";
  }
}

// ---------- time ----------

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A "נענתה" lead that nobody followed up for this long is "quiet" and shows in the follow-up list as due. */
export const QUIET_DAYS = 3;

const ms = (d: string | null | undefined): number => {
  const t = d ? Date.parse(d) : NaN;
  return Number.isFinite(t) ? t : 0;
};

/** "פחות משעה", "שעה", "שעתיים", "5 שעות", "יום", "יומיים", "3 ימים", "שבוע", "שבועיים", "3 שבועות", "חודש", "חודשיים", "4 חודשים". */
export function durationHe(diffMs: number): string {
  const d = Math.max(0, diffMs);
  const hours = Math.floor(d / HOUR);
  if (hours < 1) return "פחות משעה";
  if (hours === 1) return "שעה";
  if (hours === 2) return "שעתיים";
  if (hours < 24) return `${hours} שעות`;
  const days = Math.floor(d / DAY);
  if (days === 1) return "יום";
  if (days === 2) return "יומיים";
  if (days < 14) return `${days} ימים`;
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return weeks === 2 ? "שבועיים" : `${weeks} שבועות`;
  }
  const months = Math.floor(days / 30);
  if (months === 1) return "חודש";
  if (months === 2) return "חודשיים";
  return `${months} חודשים`;
}

/** The moment the clock of "waiting" started: a new lead waits since she reached out, the others since the last contact. */
export function waitSince(l: Pick<LeadRow, "status" | "first_contact_at" | "last_contact_at">): string {
  return l.status === "new" ? l.first_contact_at : l.last_contact_at ?? l.first_contact_at;
}

/** "מחכה 3 ימים" for a new lead, "קשר אחרון לפני 3 ימים" for the others. */
export function waitingLabel(l: Pick<LeadRow, "status" | "first_contact_at" | "last_contact_at">, now: number): string {
  const dur = durationHe(now - ms(waitSince(l)));
  return l.status === "new" ? `מחכה ${dur}` : `קשר אחרון לפני ${dur}`;
}

/** A new lead nobody answered for over a day. */
export function isOverdueNew(l: Pick<LeadRow, "status" | "first_contact_at">, now: number): boolean {
  return l.status === "new" && now - ms(l.first_contact_at) > DAY;
}

/** Answered, no follow-up sent, and no contact for QUIET_DAYS. */
export function isQuiet(l: Pick<LeadRow, "status" | "follow_up_sent_at" | "last_contact_at" | "first_contact_at">, now: number): boolean {
  return l.status === "replied" && !l.follow_up_sent_at && now - ms(l.last_contact_at ?? l.first_contact_at) > QUIET_DAYS * DAY;
}

/** Midnight at the end of today, Israel time (epoch ms). */
export function endOfTodayMs(now: number): number {
  const tomorrow = new Date(now + DAY).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
  return Date.parse(israelWallToIso(tomorrow, "00:00"));
}

/** "במעקב היום": a reminder that is due today (or was missed), or an answered lead that went quiet. */
export function isDueToday(l: LeadRow, now: number): boolean {
  if (l.status === "follow_up" && l.remind_at) return ms(l.remind_at) < endOfTodayMs(now);
  return isQuiet(l, now);
}

/** Booked leads whose last change was in the current Israeli calendar month. */
export function closedThisMonth(leads: LeadRow[], now: number): number {
  const month = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" }).slice(0, 7);
  const cur = month(now);
  return leads.filter((l) => l.status === "booked" && month(ms(l.updated_at ?? l.last_contact_at ?? l.first_contact_at)) === cur).length;
}

// ---------- hot, search, sort ----------

/** A lead the notice itself marked as hot ("🔥 ליד חם · …" is written by the quiz / funnel / visitor alerts). */
export function isHotLead(l: Pick<LeadRow, "message" | "status">): boolean {
  if (!OPEN_LEAD_STAGES.includes(l.status)) return false;
  const m = String(l.message ?? "").trim();
  return m.startsWith("🔥") || m.includes("ליד חם");
}

const digitsOf = (s: unknown) => String(s ?? "").replace(/\D/g, "");

/** Free-text search over name, phone (also typed with dashes or without the leading zero), e-mail, message, notes. */
export function matchesSearch(l: LeadRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const text = `${l.name ?? ""} ${l.email ?? ""} ${l.phone ?? ""} ${l.message ?? ""} ${l.notes ?? ""}`.toLowerCase();
  if (text.includes(q)) return true;
  const qd = digitsOf(q);
  if (qd.length >= 3) {
    const pd = digitsOf(l.phone);
    const norm = (d: string) => (d.startsWith("972") ? d.slice(3) : d.replace(/^0/, ""));
    return pd.includes(qd) || norm(pd).includes(norm(qd));
  }
  return false;
}

/** Order of the cards inside one section. */
export function sortSection(section: LeadSectionKey, leads: LeadRow[]): LeadRow[] {
  const list = [...leads];
  switch (section) {
    case "now": // oldest first: the one who waited longest is on top
      return list.sort((a, b) => ms(a.first_contact_at) - ms(b.first_contact_at));
    case "followup": // reminders by their time first (the soonest on top), then the ones quiet for longest
      return list.sort((a, b) => {
        const ra = a.status === "follow_up" && a.remind_at ? ms(a.remind_at) : null;
        const rb = b.status === "follow_up" && b.remind_at ? ms(b.remind_at) : null;
        if (ra !== null && rb !== null) return ra - rb;
        if (ra !== null) return -1;
        if (rb !== null) return 1;
        return ms(a.last_contact_at ?? a.first_contact_at) - ms(b.last_contact_at ?? b.first_contact_at);
      });
    case "talk":
      return list.sort((a, b) => ms(b.last_contact_at ?? b.first_contact_at) - ms(a.last_contact_at ?? a.first_contact_at));
    default: // closed: the most recently changed first
      return list.sort((a, b) => ms(b.updated_at ?? b.last_contact_at ?? b.first_contact_at) - ms(a.updated_at ?? a.last_contact_at ?? a.first_contact_at));
  }
}

// ---------- small text helpers ----------

/** Cuts a long text at a word boundary. */
export function shorten(text: string | null | undefined, max = 170): { text: string; truncated: boolean } {
  const t = String(text ?? "").trim();
  if (t.length <= max) return { text: t, truncated: false };
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return { text: `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`, truncated: true };
}

export const leadDisplayName = (l: Pick<LeadRow, "name" | "email" | "phone">): string => l.name?.trim() || l.email?.trim() || l.phone?.trim() || "ללא שם";

/** tel: link that keeps a leading + and drops dashes / spaces. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/** wa.me link for an Israeli (or already international) number. */
export function waLink(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const intl = digits.startsWith("0") ? `972${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
}

// ---------- "removed automatically" log ----------

/** Reads app_settings.leads_sweep_log (a JSON string, or already an array): newest first, broken entries dropped. */
export function parseSweepLog(value: unknown): SweepLogEntry[] {
  let v: unknown = value;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  const out: SweepLogEntry[] = [];
  for (const e of v) {
    if (!e || typeof e !== "object") continue;
    const r = e as Record<string, unknown>;
    const t = typeof r.t === "number" ? r.t : Date.parse(String(r.t ?? ""));
    if (!Number.isFinite(t)) continue;
    const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
    out.push({ t, name: str(r.name), phone: str(r.phone), email: str(r.email), source: str(r.source), status: str(r.status), reason: str(r.reason) ?? "" });
  }
  return out.sort((a, b) => b.t - a.t);
}
