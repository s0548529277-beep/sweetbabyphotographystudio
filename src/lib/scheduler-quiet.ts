// Night pause of the external scheduler (the one that calls /api/send-booking-reminders every ~15 minutes around the clock).
// Between 01:00 and 07:00 Israel time the route answers at once WITHOUT touching the database, so the database can rest at
// night (owner request 2026-11-29, to cut Lovable credits). Pure: no server imports, so the admin tile can use it too.

/** First quiet minute of the night (01:00 Israel time). */
export const SCHEDULER_QUIET_START_HOUR = 1;
/** The route works again from this hour (07:00 Israel time). */
export const SCHEDULER_QUIET_END_HOUR = 7;

function israelMinutesOfDay(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

/** true from 01:00 until 06:59 Israel time: the scheduler route does nothing. */
export function isSchedulerQuietHour(date: Date = new Date()): boolean {
  const min = israelMinutesOfDay(date);
  return min >= SCHEDULER_QUIET_START_HOUR * 60 && min < SCHEDULER_QUIET_END_HOUR * 60;
}

/** For the admin warning tile: still "quiet" for `graceMinutes` after 07:00, until the first morning call has arrived. */
export function isSchedulerQuietForWarning(date: Date = new Date(), graceMinutes = 30): boolean {
  const min = israelMinutesOfDay(date);
  return min >= SCHEDULER_QUIET_START_HOUR * 60 && min < SCHEDULER_QUIET_END_HOUR * 60 + graceMinutes;
}
