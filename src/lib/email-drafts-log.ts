// Pure helpers for the draft assistant's run log and its "give up after N failures" counter (kept apart from
// email-drafts.server.ts so they can be unit-tested).

export const RUN_LOG_KEY = "email_drafts_log";
export const FAIL_COUNT_KEY = "email_drafts_fail";
export const RUN_LOG_MAX = 100;
/** A thread the AI answers with no usable JSON this many times is given up on (and reported) instead of retried forever. */
export const MAX_NO_JSON_ATTEMPTS = 4;
/** How many per-thread outcomes one run keeps in its log entry. */
export const TRACE_MAX = 30;

export type RunLogEntry = {
  at: string;
  ms: number;
  created: number;
  skipped: number;
  visited: number;
  analysed: number;
  pending: number;
  budgetHit: boolean;
  aiDown: boolean;
  /** First few error lines of the run (the status row keeps all of them). */
  errors: string[];
  /** One short code per thread the run touched: "<first 8 chars of the thread id>:<outcome>". */
  trace: string[];
};

export function parseRunLog(raw: string | null | undefined): RunLogEntry[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? (v as RunLogEntry[]).filter((e) => e && typeof e.at === "string") : [];
  } catch {
    return [];
  }
}

/** Appends one run and keeps only the newest `max` entries. */
export function appendRunLog(prev: RunLogEntry[], entry: RunLogEntry, max = RUN_LOG_MAX): RunLogEntry[] {
  return [...prev, entry].slice(-max);
}

/** Records the outcome of one thread; the list is capped so a huge backlog cannot grow the log row. */
export function addTrace(trace: string[], threadId: string, outcome: string, max = TRACE_MAX): void {
  if (trace.length >= max) return;
  trace.push(`${threadId.slice(0, 8)}:${outcome}`);
}

export type FailCounts = Record<string, number>;

export function parseFailCounts(raw: string | null | undefined): FailCounts {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: FailCounts = {};
    for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
      const c = Number(n);
      if (Number.isFinite(c) && c > 0) out[k] = Math.floor(c);
    }
    return out;
  } catch {
    return {};
  }
}

/** One more failed attempt for this message; the map keeps only the newest `max` messages. */
export function bumpFail(counts: FailCounts, messageId: string, max = 100): number {
  const next = (counts[messageId] ?? 0) + 1;
  delete counts[messageId]; // re-insert so the newest message is last
  counts[messageId] = next;
  const keys = Object.keys(counts);
  for (const k of keys.slice(0, Math.max(0, keys.length - max))) delete counts[k];
  return next;
}

export function shouldGiveUp(count: number, limit = MAX_NO_JSON_ATTEMPTS): boolean {
  return count >= limit;
}
