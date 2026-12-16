/**
 * Family-room ledger (owner request 2026-12-16): the site reads the summary mail Claude sends after it books the family room at
 * Yaner Clinics (Beit Shemesh) for a studio event, and shows "נקבע / נקבע חלקית / לא נקבע / טרם נבדק" in the admin.
 *
 * THE MAIL CONTRACT (full text with examples: docs/family-room-status-mail.md):
 *   - From Michal's address to Michal's address, subject starts with "סיכום קביעת חדר סטודיו" (the rest is free).
 *   - The body is written for Michal; at the bottom, ONE machine line per studio event (the same lines the scheduled task
 *     already writes as its own memory):
 *       ROOM-STATUS event=<google event id> status=BOOKED|NOT_BOOKED start=YYYY-MM-DDTHH:MM end=YYYY-MM-DDTHH:MM
 *                   slots=YYYY-MM-DDTHH:MM,... reason=<code> name="<client>" note="<free Hebrew reason>"
 *     (`event`, `status`, `start`, `end` are required; the rest is optional; `name` and `note` are quoted because they hold spaces.)
 *   - `ROOM-HOLD ...` lines (hours Claude held for Michal) are ignored here.
 * Pure helpers only (no I/O): parsing a mail, keeping the ledger, finding the entry of a booking. The Gmail reading is in
 * `family-room-ledger.server.ts`, the display rules in `family-room-status.ts`.
 */

export const ROOM_MAIL_SUBJECT = "סיכום קביעת חדר סטודיו";
/** app_settings key that holds the ledger (JSON). Admin-only table: names and reasons stay private. */
export const FAMILY_ROOM_LEDGER_KEY = "family_room_ledger";

export type RoomState = "booked" | "partial" | "not_booked";

export type RoomStatusEntry = {
  eventId: string;
  state: RoomState;
  /** Israel wall clock, "YYYY-MM-DDTHH:MM" */
  start: string;
  end: string;
  /** hour slots that were really booked, each "YYYY-MM-DDTHH:MM" (slot = hh:00-hh:55), sorted */
  slots: string[];
  /** machine reason code (NOT_BOOKED / partial only), lower case */
  reason: string | null;
  /** free Hebrew reason written by Claude */
  note: string | null;
  name: string | null;
  /** first 8 characters of the booking id, when Claude knew it */
  order: string | null;
};

export type LedgerEntry = RoomStatusEntry & { mailId: string; mailAt: string };

export type FamilyRoomLedger = {
  v: 1;
  entries: Record<string, LedgerEntry>;
  /** Gmail message ids already read (newest last) */
  seen: string[];
  /** problems found in mails (newest last), for the admin to see why a line was not used */
  issues: Array<{ at: string; mailId: string; text: string }>;
  updatedAt: string | null;
};

// ---------------------------------------------------------------------------------------------------------------------
// Cleaning

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, g: string) => {
    if (g[0] === "#") {
      const code = g[1].toLowerCase() === "x" ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return NAMED_ENTITIES[g.toLowerCase()] ?? m;
  });
}

/** HTML mail body -> text with one line per block (so the machine lines stay on their own lines). */
export function htmlToLines(html: string): string {
  return decodeEntities(
    html
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>|<\/(p|div|tr|h[1-6]|li|pre|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Mail text normalised for parsing: entities, direction marks, no-break spaces, curly double quotes, markdown escapes. */
export function cleanMailText(raw: string): string {
  return decodeEntities(String(raw ?? ""))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\\([_*`])/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/\r\n?/g, "\n");
}

// ---------------------------------------------------------------------------------------------------------------------
// Time helpers

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "2026-12-17T14:00" / "2026-12-17 14:00:00" / "2026-12-17T9:00" -> "2026-12-17T09:00", or null when it is not a real date-time. */
export function normalizeDateTime(s: string): string | null {
  const m = s.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const [y, mo, d, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  return `${y}-${pad2(mo)}-${pad2(d)}T${pad2(h)}:${pad2(mi)}`;
}

const minutesOf = (dt: string) => Number(dt.slice(11, 13)) * 60 + Number(dt.slice(14, 16));

/**
 * The hour slots a session needs: every hh:00-hh:55 slot that overlaps [start, end).
 * 14:00-16:00 -> 14:00, 15:00; 09:45-10:45 -> 09:00, 10:00. Same-day windows only (else []).
 */
export function requiredSlots(start: string, end: string): string[] {
  const s = normalizeDateTime(start);
  const e = normalizeDateTime(end);
  if (!s || !e || s.slice(0, 10) !== e.slice(0, 10)) return [];
  const sm = minutesOf(s);
  const em = minutesOf(e);
  if (em <= sm) return [];
  const out: string[] = [];
  for (let h = Math.floor(sm / 60); h * 60 < em; h++) out.push(`${s.slice(0, 10)}T${pad2(h)}:00`);
  return out;
}

/** "HH:MM-HH:MM" ranges of consecutive hour slots: [14:00, 15:00] -> "14:00–15:55"; [09:00, 11:00] -> "09:00–09:55, 11:00–11:55". */
export function formatSlotRanges(slots: string[]): string {
  const hours = [...new Set(slots.map((x) => Number(x.slice(11, 13))))].sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < hours.length) {
    let j = i;
    while (j + 1 < hours.length && hours[j + 1] === hours[j] + 1) j++;
    parts.push(`${pad2(hours[i])}:00–${pad2(hours[j])}:55`);
    i = j + 1;
  }
  return parts.join(", ");
}

// ---------------------------------------------------------------------------------------------------------------------
// Parsing a mail

export type ParsedRoomMail = {
  entries: RoomStatusEntry[];
  /** human-readable problems (a ROOM-STATUS line that could not be used) */
  issues: string[];
  /** number of ROOM-STATUS lines that carried at least one key=value (0 = not a status mail at all) */
  found: number;
};

const KEYS = ["event", "status", "start", "end", "slots", "reason", "name", "note", "order"] as const;
type Key = (typeof KEYS)[number];
const KEY_RE = new RegExp(`(?:^|[\\s,;(])(${KEYS.join("|")})\\s*=\\s*(?:"([^"]*)"|(\\S+))`, "gi");
const KEY_START_RE = new RegExp(`^\\s*(?:${KEYS.join("|")})\\s*=`, "i");
const MARKER_RE = /ROOM[\s_\-–—‑‒]?(STATUS|HOLD)(?![A-Za-z])/gi;

function tokenize(segment: string): Partial<Record<Key, string>> {
  // "slots=a, b" (a space after the comma) is read as one list.
  // "start=2026-12-18 14:00" (a space between the date and the time) is read as one value.
  const text = segment
    .replace(/,\s+(?=\d{4}-\d{2}-\d{2}[T ]|\d{1,2}:\d{2})/g, ",")
    .replace(/(\d{4}-\d{2}-\d{2})[ \t]+(?=\d{1,2}:\d{2})/g, "$1T");
  const out: Partial<Record<Key, string>> = {};
  KEY_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = KEY_RE.exec(text))) {
    const key = m[1].toLowerCase() as Key;
    if (key in out) continue; // first one wins: a later "name=" in a signature or a URL can never override the line itself
    out[key] = m[2] !== undefined ? m[2].trim() : (m[3] ?? "").replace(/[.,;]+$/, "");
  }
  return out;
}

/** True when the text carries at least one ROOM-STATUS line. */
export function looksLikeRoomStatusMail(subject: string, body: string): boolean {
  const text = cleanMailText(body);
  MARKER_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MARKER_RE.exec(text))) if (/status/i.test(m[1])) return true;
  return cleanMailText(subject).includes(ROOM_MAIL_SUBJECT);
}

export function parseRoomStatusMail(rawBody: string): ParsedRoomMail {
  // Quoted lines ("> ROOM-STATUS ..." inside a reply) never count.
  const text = cleanMailText(rawBody)
    .split("\n")
    .filter((l) => !/^\s*>/.test(l))
    .join("\n");
  const markers: Array<{ kind: "status" | "hold"; at: number; end: number }> = [];
  MARKER_RE.lastIndex = 0;
  let mm: RegExpExecArray | null;
  while ((mm = MARKER_RE.exec(text))) markers.push({ kind: /status/i.test(mm[1]) ? "status" : "hold", at: mm.index, end: mm.index + mm[0].length });

  const result: ParsedRoomMail = { entries: [], issues: [], found: 0 };
  for (let i = 0; i < markers.length; i++) {
    const mk = markers[i];
    if (mk.kind !== "status") continue;
    // The line = from the marker to the next marker / the end of its line; a wrapped continuation line that starts with a key is kept.
    const upto = i + 1 < markers.length ? markers[i + 1].at : text.length;
    const rest = text.slice(mk.end, upto);
    const lines = rest.split("\n");
    let segment = lines[0];
    for (let li = 1; li < lines.length && KEY_START_RE.test(lines[li]); li++) segment += " " + lines[li];
    const tok = tokenize(" " + segment);
    if (Object.keys(tok).length === 0) continue; // the words "ROOM-STATUS" in a sentence
    result.found++;
    const where = tok.event ? `event ${tok.event.slice(0, 12)}` : "שורה בלי event";

    const eventId = (tok.event ?? "").trim();
    if (!/^[A-Za-z0-9_-]{5,120}$/.test(eventId)) {
      result.issues.push(`${where}: מזהה אירוע חסר או לא תקין`);
      continue;
    }
    const statusWord = (tok.status ?? "").toUpperCase().replace(/[\s-]+/g, "_");
    const statusKind =
      statusWord === "BOOKED" ? "booked" : statusWord === "NOT_BOOKED" || statusWord === "NOTBOOKED" ? "not_booked" : statusWord === "PARTIAL" ? "partial" : null;
    if (!statusKind) {
      result.issues.push(`${where}: status חסר או לא מוכר (${(tok.status ?? "").slice(0, 20)})`);
      continue;
    }
    const start = normalizeDateTime(tok.start ?? "");
    const end = normalizeDateTime(tok.end ?? "");
    if (!start || !end) {
      result.issues.push(`${where}: start/end חסר או לא תקין`);
      continue;
    }
    if (start.slice(0, 10) !== end.slice(0, 10) || minutesOf(end) <= minutesOf(start)) {
      result.issues.push(`${where}: חלון הזמן לא תקין (${start} עד ${end})`);
      continue;
    }

    const day = start.slice(0, 10);
    const required = requiredSlots(start, end);
    const slotSet = new Set<string>();
    for (const part of (tok.slots ?? "").split(/[\s,;]+/).filter(Boolean)) {
      const full = normalizeDateTime(part);
      const hhmm = part.match(/^(\d{1,2}):(\d{2})$/);
      const slot = full ?? (hhmm ? normalizeDateTime(`${day}T${hhmm[1]}:${hhmm[2]}`) : null);
      if (!slot || slot.slice(0, 10) !== day) continue;
      slotSet.add(`${day}T${slot.slice(11, 13)}:00`);
    }
    // Only hours that belong to the session count.
    let slots = [...slotSet].filter((s) => required.includes(s)).sort();

    let state: RoomState;
    if (statusKind === "booked") {
      if (!tok.slots) slots = required; // "BOOKED" without a list = all the hours the session needs
      state = slots.length >= required.length ? "booked" : slots.length > 0 ? "partial" : "not_booked";
      if (state === "not_booked") result.issues.push(`${where}: status=BOOKED אבל אין אף שעה ברשימה`);
    } else if (statusKind === "partial") {
      state = slots.length >= required.length ? "booked" : slots.length > 0 ? "partial" : "not_booked";
    } else {
      // NOT_BOOKED with some hours listed = a partial booking. All hours listed contradicts the status: stay on the safe side.
      state = slots.length > 0 && slots.length < required.length ? "partial" : "not_booked";
      if (slots.length >= required.length && required.length > 0) {
        result.issues.push(`${where}: status=NOT_BOOKED אבל כל השעות ברשימה, נשמר כ"לא נקבע"`);
        slots = [];
      }
    }

    const clean = (v: string | undefined, max: number) => {
      const t = (v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
      return t || null;
    };
    const order = (tok.order ?? "").replace(/^#/, "").toLowerCase();
    result.entries.push({
      eventId,
      state,
      start,
      end,
      slots,
      reason: state === "booked" ? null : clean(tok.reason, 60)?.toLowerCase() ?? null,
      note: state === "booked" ? null : clean(tok.note, 200),
      name: clean(tok.name, 80),
      order: /^[0-9a-f]{8}$/.test(order) ? order : null,
    });
  }
  return result;
}

// ---------------------------------------------------------------------------------------------------------------------
// Reasons (the codes the task uses; the site only ever shows Hebrew)

const REASON_LABELS: Record<string, string> = {
  occupied_by_other: "החדר תפוס אצל מטפלת אחרת",
  manual_booking_other_purpose: "השעה כבר נקבעה ידנית לצורך אחר",
  chrome_unavailable: "לא הייתה גישה לאתר ינר (הדפדפן לא מחובר)",
  payment_required: "ינר מבקש תשלום, לכן לא נקבע",
  other: "סיבה אחרת",
};

/** Hebrew text for the reason: Claude's own Hebrew note when there is one, else the label of the code, else a neutral line. */
export function reasonText(reason: string | null, note: string | null): string | null {
  if (note && /[א-ת]/.test(note)) return note;
  if (reason && REASON_LABELS[reason]) return REASON_LABELS[reason];
  if (reason) return "סיבה לא מזוהה";
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// The ledger

const MAX_ENTRIES = 400;
const MAX_SEEN = 200;
const MAX_ISSUES = 20;
const KEEP_DAYS = 60;

export function emptyLedger(): FamilyRoomLedger {
  return { v: 1, entries: {}, seen: [], issues: [], updatedAt: null };
}

/** Reads the stored JSON; anything wrong gives an empty ledger (never throws). */
export function parseLedger(value: string | null | undefined): FamilyRoomLedger {
  if (!value) return emptyLedger();
  try {
    const j = JSON.parse(value);
    if (!j || typeof j !== "object" || j.v !== 1 || typeof j.entries !== "object") return emptyLedger();
    return {
      v: 1,
      entries: j.entries && typeof j.entries === "object" ? j.entries : {},
      seen: Array.isArray(j.seen) ? j.seen.filter((x: unknown) => typeof x === "string") : [],
      issues: Array.isArray(j.issues) ? j.issues : [],
      updatedAt: typeof j.updatedAt === "string" ? j.updatedAt : null,
    };
  } catch {
    return emptyLedger();
  }
}

/**
 * Applies the entries of ONE mail. A later mail replaces an earlier one for the same event; a mail that is OLDER than the stored
 * entry (read late) does not. Within a mail the last line of an event wins. Returns a new ledger.
 */
export function applyMail(
  ledger: FamilyRoomLedger,
  mail: { id: string; at: string; issues?: string[] },
  entries: RoomStatusEntry[],
): FamilyRoomLedger {
  const next: FamilyRoomLedger = { ...ledger, entries: { ...ledger.entries }, seen: [...ledger.seen], issues: [...ledger.issues] };
  const mailTime = Date.parse(mail.at);
  for (const e of entries) {
    const old = next.entries[e.eventId];
    if (old && Date.parse(old.mailAt) > mailTime) continue;
    next.entries[e.eventId] = { ...e, mailId: mail.id, mailAt: mail.at };
  }
  if (!next.seen.includes(mail.id)) next.seen.push(mail.id);
  for (const text of mail.issues ?? []) next.issues.push({ at: mail.at, mailId: mail.id, text });
  next.seen = next.seen.slice(-MAX_SEEN);
  next.issues = next.issues.slice(-MAX_ISSUES);
  return next;
}

/** Drops sessions that ended long ago and caps the size. `today` = "YYYY-MM-DD" (Israel). */
export function pruneLedger(ledger: FamilyRoomLedger, today: string): FamilyRoomLedger {
  const limit = new Date(`${today}T00:00:00Z`).getTime() - KEEP_DAYS * 86_400_000;
  const kept = Object.entries(ledger.entries).filter(([, e]) => Date.parse(`${e.end.slice(0, 10)}T00:00:00Z`) >= limit);
  kept.sort((a, b) => (a[1].end < b[1].end ? 1 : -1));
  return { ...ledger, entries: Object.fromEntries(kept.slice(0, MAX_ENTRIES)) };
}

const norm = (s: string | null | undefined) => String(s ?? "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * The ledger entry of one booking / order. First by Google event id (and only if the event still has the same window: a moved
 * session must be checked again); otherwise by the exact date + start + end, which is unique in a studio with one room (several
 * hits are told apart by the client name). `start`/`end` are "HH:MM".
 */
export function findLedgerEntry(
  ledger: FamilyRoomLedger | null | undefined,
  q: { eventId?: string | null; date: string; start: string; end: string; name?: string | null },
): LedgerEntry | null {
  if (!ledger) return null;
  const s = `${q.date}T${q.start.slice(0, 5)}`;
  const e = `${q.date}T${q.end.slice(0, 5)}`;
  if (q.eventId) {
    const byId = ledger.entries[q.eventId];
    if (byId && byId.start === s && byId.end === e) return byId;
  }
  const hits = Object.values(ledger.entries).filter((x) => x.start === s && x.end === e);
  if (hits.length === 1) return hits[0];
  if (hits.length > 1 && q.name) {
    const n = norm(q.name);
    const named = hits.filter((x) => x.name && (norm(x.name) === n || norm(x.name).includes(n) || n.includes(norm(x.name))));
    if (named.length === 1) return named[0];
  }
  return null;
}
