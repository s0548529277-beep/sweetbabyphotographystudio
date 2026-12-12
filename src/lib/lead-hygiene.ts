// Lead hygiene — pure rules, no dependencies (owner request 2026-12-12: "no duplicate mails on the same lead, remove leads who
// closed an order, reset and start fresh"). The same person can trigger several automatic lead mails (funnel submit, hot-visitor
// alert, returning-visitor alert, WhatsApp first contact ...). This keeps ONE mail per person per window and holds the reset
// "epoch" rule. Server side helpers live in lead-hygiene.server.ts.

export const LEAD_NOTICE_WINDOW_MS = 72 * 3600_000;
export const LEAD_NOTICE_LOG_MAX = 400;
export const LEADS_RESET_KEY = "leads_reset_at";
export const LEAD_NOTICE_LOG_KEY = "lead_notice_log";
export const LEADS_SWEEP_LOG_KEY = "leads_sweep_log";

export type NoticeEntry = { t: number; hot: boolean };
export type NoticeLog = Record<string, NoticeEntry>;

const digits = (raw: unknown) => String(raw ?? "").replace(/\D/g, "");

/** Last 9 digits of a phone, or null when it is too short to identify a person. */
export function phoneKey(raw: unknown): string | null {
  const d = digits(raw);
  return d.length >= 9 ? d.slice(-9) : null;
}

/** Lower-case e-mail without a "+tag", or null. */
export function emailKey(raw: unknown): string | null {
  const e = String(raw ?? "").trim().toLowerCase().replace(/\+[^@]*@/, "@");
  return e.includes("@") ? e : null;
}

/** Keys that identify the same person across senders: p:<last 9 digits> and e:<email>. */
export function contactKeys(phone: unknown, email: unknown): string[] {
  const keys: string[] = [];
  const p = phoneKey(phone);
  const e = emailKey(email);
  if (p) keys.push(`p:${p}`);
  if (e) keys.push(`e:${e}`);
  return keys;
}

export function pruneNoticeLog(log: NoticeLog, now: number): NoticeLog {
  const entries = Object.entries(log).filter(([, v]) => v && typeof v.t === "number" && now - v.t < LEAD_NOTICE_WINDOW_MS * 2);
  entries.sort((a, b) => b[1].t - a[1].t);
  return Object.fromEntries(entries.slice(0, LEAD_NOTICE_LOG_MAX));
}

export function parseNoticeLog(value: unknown): NoticeLog {
  try {
    const v = typeof value === "string" ? JSON.parse(value) : value;
    if (!v || typeof v !== "object") return {};
    const out: NoticeLog = {};
    for (const [k, e] of Object.entries(v as Record<string, any>)) {
      if (e && typeof e.t === "number") out[k] = { t: e.t, hot: !!e.hot };
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * May an automatic lead mail go out for this person now?
 *  - no keys (no phone / e-mail) -> yes (nothing to compare with),
 *  - nobody with these keys was mailed in the last 72h -> yes,
 *  - already mailed -> no, except when the new one is HOT and the earlier ones were not (material news).
 */
export function noticeAllowed(log: NoticeLog, keys: string[], now: number, hot: boolean): boolean {
  if (keys.length === 0) return true;
  const recent = keys.map((k) => log[k]).filter((e): e is NoticeEntry => !!e && now - e.t < LEAD_NOTICE_WINDOW_MS);
  if (recent.length === 0) return true;
  if (hot && !recent.some((e) => e.hot)) return true;
  return false;
}

export function recordNotice(log: NoticeLog, keys: string[], now: number, hot: boolean): NoticeLog {
  const next: NoticeLog = { ...log };
  for (const k of keys) next[k] = { t: now, hot: hot || !!next[k]?.hot && now - next[k].t < LEAD_NOTICE_WINDOW_MS };
  return pruneNoticeLog(next, now);
}

// ---------- reset epoch ----------

/** app_settings.leads_reset_at (ISO) -> ms; 0 when never reset or unreadable. */
export function parseEpoch(value: unknown): number {
  const t = Date.parse(String(value ?? ""));
  return Number.isFinite(t) ? t : 0;
}

/** True when the timestamp is at/after the reset (or there is no reset, or the timestamp is unknown). */
export function afterEpoch(ts: string | number | null | undefined, epoch: number): boolean {
  if (!epoch) return true;
  if (ts == null || ts === "") return true;
  const t = typeof ts === "number" ? ts : Date.parse(ts);
  if (!Number.isFinite(t)) return true;
  return t >= epoch;
}

// ---------- closed customers (moved to an order) ----------

export type ClosedIndex = { phones: Set<string>; emails: Set<string> };

export function emptyClosedIndex(): ClosedIndex {
  return { phones: new Set(), emails: new Set() };
}

/** Adds one contact row (any table) to the index. */
export function addToClosedIndex(index: ClosedIndex, phone: unknown, email: unknown): void {
  const p = phoneKey(phone);
  const e = emailKey(email);
  if (p) index.phones.add(p);
  if (e) index.emails.add(e);
}

export function inClosedIndex(index: ClosedIndex, phone: unknown, email: unknown): boolean {
  const p = phoneKey(phone);
  const e = emailKey(email);
  return !!((p && index.phones.has(p)) || (e && index.emails.has(e)));
}

export type SweepLogEntry = { t: number; name: string | null; phone: string | null; email: string | null; source: string | null; status: string | null; reason: string };

/** Keeps the newest 200 entries of the "removed by the sweep" log. */
export function appendSweepLog(prev: unknown, add: SweepLogEntry[]): SweepLogEntry[] {
  let list: SweepLogEntry[] = [];
  try {
    const v = typeof prev === "string" ? JSON.parse(prev) : prev;
    if (Array.isArray(v)) list = v as SweepLogEntry[];
  } catch {
    list = [];
  }
  return [...add, ...list].slice(0, 200);
}
