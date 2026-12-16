import { familyRoomIsPartial } from "./orderSummary";
import { findLedgerEntry, formatSlotRanges, reasonText, requiredSlots, type FamilyRoomLedger } from "./family-room-ledger";

export type FamilyRoomStatus = { kind: "full" | "partial" | "none"; text: string };

/**
 * What to show owner/client about the family room of a studio booking (the OLD flow, read from the booking's own columns; the
 * client area still uses this).
 * - slots filled  -> booked (all session hours = "full", fewer = "partial", with the booked hours)
 * - slots empty but `family_room_booked_at` set -> the answer came back "not booked" -> "none"
 * - both empty -> null (nothing decided yet, show nothing)
 */
export function familyRoomStatus(
  b: { family_room_slots?: string | null; family_room_booked_at?: string | null; start_time?: string; end_time?: string },
): FamilyRoomStatus | null {
  const slots = (b.family_room_slots ?? "").trim();
  if (slots) {
    const partial = b.start_time && b.end_time ? familyRoomIsPartial(slots, String(b.start_time), String(b.end_time)) : false;
    return partial
      ? { kind: "partial", text: `נקבע חלקית — רק בשעות: ${slots}` }
      : { kind: "full", text: `נקבע לשעות: ${slots}` };
  }
  if (b.family_room_booked_at) return { kind: "none", text: "לא נקבע" };
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// ADMIN VIEW (owner request 2026-12-16): booked / partial / not booked (with the reason) / not checked yet, for every studio
// booking, newborn session in the studio and custom-studio package. Source = the ledger filled from Claude's summary mail
// (`family-room-ledger.ts`), falling back to the booking's own columns of the old flow. Display only: nothing is mailed to a client.

export type FamilyRoomViewState = "booked" | "partial" | "not_booked" | "unchecked";
export type FamilyRoomView = {
  state: FamilyRoomViewState;
  /** short tag text */
  tag: string;
  /** hours or reason shown under / next to the tag (never the door code) */
  detail: string | null;
  tone: "ok" | "warn" | "bad" | "muted";
  source: "ledger" | "legacy" | "none";
  /** when the summary mail that decided this was sent (ISO), ledger only */
  checkedAt: string | null;
};

export const FAMILY_ROOM_TAGS: Record<FamilyRoomViewState, string> = {
  booked: "נקבע חדר משפחה",
  partial: "נקבע חדר משפחה חלקית",
  not_booked: "לא נקבע חדר משפחה",
  unchecked: "טרם נבדק חדר משפחה",
};

const TONES: Record<FamilyRoomViewState, FamilyRoomView["tone"]> = { booked: "ok", partial: "warn", not_booked: "bad", unchecked: "muted" };

/** Israel date ("YYYY-MM-DD") and minutes since midnight now. */
export function israelClock(now: Date = new Date()): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

const hhmm = (t: string | null | undefined) => String(t ?? "").slice(0, 5);
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export type FamilyRoomSubject = {
  /** Google calendar event id of the booking / order, when it has one */
  eventId?: string | null;
  /** YYYY-MM-DD */
  date: string | null | undefined;
  /** "HH:MM" or "HH:MM:SS" */
  start: string | null | undefined;
  end: string | null | undefined;
  name?: string | null;
  cancelled?: boolean;
  /** the booking's own columns of the old flow (studio rentals only) */
  legacy?: { family_room_slots?: string | null; family_room_booked_at?: string | null } | null;
};

/**
 * The admin view of one booking / order. Returns null when there is nothing to say: no date / hours, cancelled, or the session is
 * over and nothing was ever recorded for it.
 */
export function resolveFamilyRoom(
  s: FamilyRoomSubject,
  ledger: FamilyRoomLedger | null | undefined,
  now: Date = new Date(),
): FamilyRoomView | null {
  if (s.cancelled || !s.date || !s.start || !s.end) return null;
  const date = String(s.date).slice(0, 10);
  const start = hhmm(s.start);
  const end = hhmm(s.end);
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return null;

  const entry = findLedgerEntry(ledger, { eventId: s.eventId, date, start, end, name: s.name });
  if (entry) {
    const required = requiredSlots(`${date}T${start}`, `${date}T${end}`);
    if (entry.state === "booked") {
      return {
        state: "booked",
        tag: FAMILY_ROOM_TAGS.booked,
        detail: entry.slots.length ? `שעות: ${formatSlotRanges(entry.slots)}` : null,
        tone: "ok",
        source: "ledger",
        checkedAt: entry.mailAt,
      };
    }
    if (entry.state === "partial") {
      const missing = required.filter((x) => !entry.slots.includes(x));
      const why = reasonText(entry.reason, entry.note);
      return {
        state: "partial",
        tag: FAMILY_ROOM_TAGS.partial,
        detail: [`נקבע רק ב-${formatSlotRanges(entry.slots)}`, missing.length ? `חסר ${formatSlotRanges(missing)}` : null, why ? `סיבה: ${why}` : null]
          .filter(Boolean)
          .join(" · "),
        tone: "warn",
        source: "ledger",
        checkedAt: entry.mailAt,
      };
    }
    const why = reasonText(entry.reason, entry.note);
    return {
      state: "not_booked",
      tag: FAMILY_ROOM_TAGS.not_booked,
      detail: why ? `סיבה: ${why}` : null,
      tone: "bad",
      source: "ledger",
      checkedAt: entry.mailAt,
    };
  }

  const legacy = s.legacy ? familyRoomStatus({ ...s.legacy, start_time: start, end_time: end }) : null;
  if (legacy) {
    const state: FamilyRoomViewState = legacy.kind === "full" ? "booked" : legacy.kind === "partial" ? "partial" : "not_booked";
    return {
      state,
      tag: FAMILY_ROOM_TAGS[state],
      detail: state === "not_booked" ? null : legacy.text.replace(/^[^:]*:\s*/, "שעות: "),
      tone: TONES[state],
      source: "legacy",
      checkedAt: s.legacy?.family_room_booked_at ?? null,
    };
  }

  // Nothing recorded: "not checked yet", but only while the session is still ahead of us.
  const nowIL = israelClock(now);
  const over = date < nowIL.date || (date === nowIL.date && toMin(end) <= nowIL.minutes);
  if (over) return null;
  return { state: "unchecked", tag: FAMILY_ROOM_TAGS.unchecked, detail: null, tone: "muted", source: "none", checkedAt: null };
}

// ---------------------------------------------------------------------------------------------------------------------
// Windows of the three kinds of studio session in the unified client page (the same numbers the calendar sync uses).

const DEFAULT_START = "10:00";
const fmt = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Newborn session in the studio: session_time (default 10:00) + 3 hours (see `newbornSessionWindow` in newborn-orders.functions.ts). */
export function newbornWindow(sessionTime: string | null | undefined): [string, string] {
  const start = hhmm(sessionTime) || DEFAULT_START;
  return [start, fmt(toMin(start) + 180)];
}

/** Custom studio package: session_time (default 10:00) + duration_hours (default 2), see `studioCustomWindow`. */
export function customStudioWindow(sessionTime: string | null | undefined, durationHours: number | null | undefined): [string, string] {
  const start = hhmm(sessionTime) || DEFAULT_START;
  const hours = durationHours && durationHours > 0 ? durationHours : 2;
  const endMin = Math.min(toMin(start) + Math.round(hours * 60), 23 * 60 + 59);
  return [start, fmt(endMin)];
}

/**
 * The family-room subject of a row of the unified client page, or null for kinds that never use the studio room
 * (outdoor, general clients, newborn at the client's home, or no date yet).
 */
export function hubFamilyRoomSubject(row: { kind: string; name?: string | null; date: string | null; raw: any }): FamilyRoomSubject | null {
  const o = row.raw ?? {};
  if (!row.date) return null;
  if (row.kind === "newborn") {
    if (o.session_place === "home") return null;
    const [start, end] = newbornWindow(o.session_time);
    return { eventId: o.google_event_id ?? null, date: row.date, start, end, name: row.name ?? o.contact_name ?? null };
  }
  if (row.kind === "studio") {
    const [start, end] = customStudioWindow(o.session_time, Number(o.duration_hours) || null);
    return { eventId: o.google_event_id ?? null, date: row.date, start, end, name: row.name ?? o.contact_name ?? null };
  }
  return null;
}
