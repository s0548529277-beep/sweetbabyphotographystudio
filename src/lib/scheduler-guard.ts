// Who runs the reminders route (/api/send-booking-reminders), and when a call is not needed.
//
// Since 2026-11-29 the route is normally called by pg_cron inside the project's own database (source "db", POST with the
// x-cron-secret header, migration 0053). The old EXTERNAL scheduler (GET ?key=...) stays only as a fallback: it runs the jobs
// only when the database scheduler has been silent for a while, so a silent pg_cron failure can never stop customer reminders,
// and the two never run side by side.
export type SchedulerSource = "db" | "external";

/** The external caller steps in only when pg_cron has not called for this long (pg_cron fires every 15 minutes). */
export const EXTERNAL_FALLBACK_AFTER_MIN = 25;
/** A second call (any source) within this many minutes of the last run is skipped (double firing, manual tests). */
export const MIN_GAP_BETWEEN_RUNS_MIN = 5;

export type SchedulerAges = {
  /** Minutes since the last run of ANY source (scheduler_last_call), null when unknown. */
  sinceAnyMin: number | null;
  /** Minutes since the last run by pg_cron (scheduler_last_db_call), null when unknown / never. */
  sinceDbMin: number | null;
};

/** Returns the reason to skip this call, or null when the jobs should run. */
export function schedulerSkipReason(source: SchedulerSource, ages: SchedulerAges): string | null {
  if (source === "external") {
    if (ages.sinceDbMin !== null && ages.sinceDbMin < EXTERNAL_FALLBACK_AFTER_MIN) return "db scheduler active";
    return null;
  }
  if (ages.sinceAnyMin !== null && ages.sinceAnyMin < MIN_GAP_BETWEEN_RUNS_MIN) return "ran moments ago";
  return null;
}

/** Minutes between an ISO timestamp stored in app_settings and now; null when missing or not a date. */
export function minutesSince(iso: unknown, now: number = Date.now()): number | null {
  const t = Date.parse(String(iso ?? ""));
  return Number.isFinite(t) ? (now - t) / 60_000 : null;
}
