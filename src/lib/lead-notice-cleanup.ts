// Lead-notice cleanup — pure decision rules, no dependencies on the server (owner request 2026-12-12: "the site will delete the
// lead-alert mail after a reply to the customer", and "delete a lead that closed and moved to an order"). The part that talks to
// Gmail and the database lives in lead-notice-cleanup.server.ts; everything that DECIDES lives here so it can be tested.
//
// Standing rules (do not loosen without the owner):
//  - only the individual MESSAGE of a lead notice is ever removed, and only to the Gmail trash (30 days to restore);
//  - a notice without an identified customer e-mail is never removed;
//  - a message the customer wrote herself (contact form, chat, phone message) is removed ONLY after a mail was sent to her.
import { classifySiteMail, type SiteMailKind } from "./mail-labels";
import { SITE_INQUIRY_SUBJECT } from "./site-inquiry";
import { OWNER_TEST_PHONE_KEYS } from "./lead-exclusions";
import { emailKey, phoneKey } from "./lead-hygiene";

export const LEAD_NOTICE_TRASH_LOG_KEY = "lead_notice_trash_log";
export const LEAD_MAIL_CHECKED_KEY = "lead_mail_checked";
export const LEAD_NOTICE_STATE_KEY = "lead_notice_state";

/** An e-mail that was checked for "closed by correspondence" is not looked at again for this long. */
export const LEAD_MAIL_RECHECK_MS = 24 * 3600_000;
/** A notice message that was looked at and kept is looked at again after this long (she may reply in the meantime). */
export const NOTICE_RECHECK_MS = 3 * 3600_000;
/** A notice message with no identifiable customer is not fetched again for this long. */
export const NOTICE_NO_EMAIL_RECHECK_MS = 24 * 3600_000;
export const NOTICE_WINDOW_DAYS = 10;
export const CORRESPONDENCE_WINDOW_DAYS = 60;
export const LEAD_WINDOW_DAYS = 30;
export const TRASH_LOG_MAX = 200;

/** Lead statuses that mean "this person was handled" (lead-status.ts: replied / in_talk / booked / not_relevant). */
export const HANDLED_LEAD_STATUSES = ["replied", "in_talk", "booked", "not_relevant"] as const;

/** Mails the site sends by itself to a person — they do not count as "Michal answered". */
export const AUTOMATIC_MAIL_SUBJECTS = ["הפרס שלך", "ברוכה הבאה"] as const;

/** Subjects of the mails that prove the customer moved to an order / contract (checked in Gmail "sent"). */
export const CORRESPONDENCE_SUBJECTS = ["אישור הזמנה", "החוזה שלך", "הכנה ליום הצילומים", "תיאום ציפיות"] as const;

/** Notices the customer wrote herself: the body is HER message, so they only go after an answer. */
const CUSTOMER_WRITTEN_KINDS: SiteMailKind[] = ["lead_form", "lead_chat", "lead_phone"];
const LEAD_KINDS: SiteMailKind[] = ["lead_quiz", "lead_chat", "lead_form", "lead_phone", "lead_visitor"];

export function noticeKind(subject: string): SiteMailKind | null {
  const k = classifySiteMail(subject || "");
  if (k && LEAD_KINDS.includes(k)) return k;
  // The studio's own matcher (the draft assistant uses it) is a subset of the labels above; if it ever matches something the labels
  // miss, treat it as a message the customer wrote (the careful side: it only goes after an answer).
  return SITE_INQUIRY_SUBJECT.test(subject || "") ? "lead_form" : null;
}

/** True for the automatic mails the sites send to the studio inbox about a lead (not orders, not other mail). */
export function isLeadNoticeSubject(subject: string): boolean {
  return noticeKind(subject) !== null;
}

/** True when the body of the notice is a message the customer wrote herself. */
export function isCustomerWritten(subject: string): boolean {
  const k = noticeKind(subject);
  return !!k && CUSTOMER_WRITTEN_KINDS.includes(k);
}

/** A string safe to place inside a Gmail search (a plain e-mail address, nothing else). */
export function safeEmailForQuery(raw: unknown): string | null {
  const e = String(raw ?? "").trim().toLowerCase();
  return /^[a-z0-9._%+\-]+@[a-z0-9\-]+(?:\.[a-z0-9\-]+)*\.[a-z]{2,}$/.test(e) ? e : null;
}

/** Gmail search: a mail that confirms an order / contract was sent to this address (leads closed "by correspondence"). */
export function buildCorrespondenceQuery(email: string): string | null {
  const e = safeEmailForQuery(email);
  if (!e) return null;
  const subjects = CORRESPONDENCE_SUBJECTS.map((s) => `subject:"${s}"`).join(" OR ");
  return `in:sent to:${e} (${subjects}) newer_than:${CORRESPONDENCE_WINDOW_DAYS}d`;
}

/** Gmail search: any real mail sent to this address after the notice (epoch ms), without the site's automatic mails. */
export function buildAnsweredQuery(email: string, noticeMs: number): string | null {
  const e = safeEmailForQuery(email);
  if (!e || !Number.isFinite(noticeMs) || noticeMs <= 0) return null;
  const excl = AUTOMATIC_MAIL_SUBJECTS.map((s) => `-subject:"${s}"`).join(" ");
  return `in:sent to:${e} after:${Math.floor(noticeMs / 1000)} ${excl}`;
}

/** Gmail search listing the lead notices of the last days that the site mailed to the studio inbox. */
export function buildNoticeListQuery(days = NOTICE_WINDOW_DAYS): string {
  return (
    `newer_than:${days}d (from:me OR from:s0548529277@gmail.com) (` +
    ['לידים חדשים', 'ליד חדש', 'ליד חם', 'חזרה לאתר', 'בחרה בחבילה', 'מהשאלון', 'פנייה מטופס', "הודעה מצ'אט", 'הודעה מהצ׳אט', 'צילומים עם מיכל', 'מימוש סל לידה', 'הודעה מלקוחה']
      .map((s) => `subject:"${s}"`)
      .join(" OR ") +
    ")"
  );
}

/** The first Israeli mobile number in the text that is not the owner's own (the footers carry her number). */
export function phoneInNotice(text: string): string | null {
  for (const m of String(text || "").matchAll(/(?<![\d-])(?:\+?972[-\s]?|0)5\d[-\s]?\d{3}[-\s]?\d{4}(?!\d)/g)) {
    const key = phoneKey(m[0]);
    if (key && !OWNER_TEST_PHONE_KEYS.has(key)) return m[0].replace(/\s+/g, "");
  }
  return null;
}

export type NoticeDecisionInput = {
  /** The notice's real subject (the original one for a message inside the daily thread). */
  subject: string;
  customerEmail: string | null;
  /** A real mail was sent to her after the notice (checked in Gmail "sent"). */
  answeredAfterNotice: boolean;
  /** inquiry_leads.status of this person, when she has a lead row. */
  leadStatus: string | null;
  /** She already has an order / paid package on the site. */
  inClosedIndex: boolean;
};

export type NoticeDecision = { trash: boolean; reason: string };

/** Should this lead notice go to the Gmail trash? Pure; the order of the checks is the safety order. */
export function decideNoticeTrash(i: NoticeDecisionInput): NoticeDecision {
  if (!isLeadNoticeSubject(i.subject)) return { trash: false, reason: "לא התראת ליד" };
  if (!safeEmailForQuery(i.customerEmail)) return { trash: false, reason: "לא זוהתה לקוחה" };
  if (i.answeredAfterNotice) return { trash: true, reason: "נשלח אליה מייל אחרי ההתראה" };
  // Her own words are only removed after somebody answered her.
  if (isCustomerWritten(i.subject)) return { trash: false, reason: "הודעה שכתבה הלקוחה וטרם נענתה" };
  if (i.leadStatus && (HANDLED_LEAD_STATUSES as readonly string[]).includes(i.leadStatus)) return { trash: true, reason: `סטטוס הליד: ${i.leadStatus}` };
  if (i.inClosedIndex) return { trash: true, reason: "סגרה הזמנה באתר" };
  return { trash: false, reason: "הליד עדיין פתוח" };
}

/** Does this lead status mean the lead is still open (worth checking Gmail for a confirmation mail)? */
export function leadStillOpen(status: string | null | undefined): boolean {
  return status !== "booked" && status !== "not_relevant";
}

// ---------- small JSON states kept in app_settings ----------

export type CheckedMap = Record<string, string>;

/** {email: ISO} of the leads whose Gmail correspondence was checked; unreadable input = empty. */
export function parseCheckedMap(value: unknown): CheckedMap {
  try {
    const v = typeof value === "string" ? JSON.parse(value) : value;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: CheckedMap = {};
    for (const [k, t] of Object.entries(v as Record<string, unknown>)) if (typeof t === "string" && Number.isFinite(Date.parse(t))) out[k] = t;
    return out;
  } catch {
    return {};
  }
}

/** True when the e-mail was checked less than LEAD_MAIL_RECHECK_MS ago. */
export function recentlyChecked(map: CheckedMap, email: unknown, now: number, ttl = LEAD_MAIL_RECHECK_MS): boolean {
  const key = emailKey(email);
  if (!key) return false;
  const t = Date.parse(map[key] ?? "");
  return Number.isFinite(t) && now - t < ttl;
}

/** Marks e-mails as checked and drops entries older than 3 days so the map stays small. */
export function markChecked(map: CheckedMap, emails: string[], now: number): CheckedMap {
  const out: CheckedMap = {};
  for (const [k, t] of Object.entries(map)) if (now - Date.parse(t) < 3 * 24 * 3600_000) out[k] = t;
  for (const e of emails) {
    const key = emailKey(e);
    if (key) out[key] = new Date(now).toISOString();
  }
  return out;
}

export type NoticeStateEntry = { t: number; email: string | null };
export type NoticeState = Record<string, NoticeStateEntry>;

export function parseNoticeState(value: unknown): NoticeState {
  try {
    const v = typeof value === "string" ? JSON.parse(value) : value;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: NoticeState = {};
    for (const [id, e] of Object.entries(v as Record<string, any>)) {
      if (e && typeof e.t === "number" && (e.email === null || typeof e.email === "string")) out[id] = { t: e.t, email: e.email };
    }
    return out;
  } catch {
    return {};
  }
}

/** True when this message was looked at recently enough that it does not need to be fetched again. */
export function noticeFresh(state: NoticeState, id: string, now: number): boolean {
  const e = state[id];
  if (!e) return false;
  return now - e.t < (e.email ? NOTICE_RECHECK_MS : NOTICE_NO_EMAIL_RECHECK_MS);
}

/** Keeps only entries from the last 12 days (the list query looks 10 days back). */
export function pruneNoticeState(state: NoticeState, now: number): NoticeState {
  const out: NoticeState = {};
  for (const [id, e] of Object.entries(state)) if (now - e.t < 12 * 24 * 3600_000) out[id] = e;
  return out;
}

export type TrashLogEntry = { t: number; subject: string; email: string | null; reason: string; how: "trash" | "archive" };

/** Newest first, at most 200 (same shape of rule as the sweep log). */
export function appendTrashLog(prev: unknown, add: TrashLogEntry[]): TrashLogEntry[] {
  let list: TrashLogEntry[] = [];
  try {
    const v = typeof prev === "string" ? JSON.parse(prev) : prev;
    if (Array.isArray(v)) list = v as TrashLogEntry[];
  } catch {
    list = [];
  }
  return [...add, ...list].slice(0, TRASH_LOG_MAX);
}
