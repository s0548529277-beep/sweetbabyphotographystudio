import test from "node:test";
import assert from "node:assert/strict";
import { applyMail, emptyLedger, parseRoomStatusMail, type FamilyRoomLedger } from "./family-room-ledger";
import {
  FAMILY_ROOM_TAGS,
  customStudioWindow,
  hubFamilyRoomSubject,
  israelClock,
  newbornWindow,
  resolveFamilyRoom,
} from "./family-room-status";

// "now" for every test: 2026-12-16 12:00 Israel (winter time, UTC+2) = 10:00 UTC.
const NOW = new Date("2026-12-16T10:00:00Z");

const ledgerOf = (...lines: string[]): FamilyRoomLedger =>
  applyMail(emptyLedger(), { id: "m1", at: "2026-12-16T09:00:00Z" }, parseRoomStatusMail(lines.join("\n")).entries);

const BOOKED = "ROOM-STATUS event=evBook123 status=BOOKED start=2026-12-17T14:00 end=2026-12-17T16:00 slots=2026-12-17T14:00,2026-12-17T15:00";
const NOT = "ROOM-STATUS event=evNot1234 status=NOT_BOOKED start=2026-12-17T09:45 end=2026-12-17T10:45 reason=occupied_by_other";
const PART = 'ROOM-STATUS event=evPart123 status=NOT_BOOKED start=2026-12-18T09:00 end=2026-12-18T12:00 slots=2026-12-18T09:00,2026-12-18T10:00 reason=occupied_by_other note="11:00 תפוס"';

test("israelClock reads the Israel wall clock", () => {
  assert.deepEqual(israelClock(NOW), { date: "2026-12-16", minutes: 12 * 60 });
  // 23:30 UTC on the 16th is already 01:30 on the 17th in Israel
  assert.deepEqual(israelClock(new Date("2026-12-16T23:30:00Z")), { date: "2026-12-17", minutes: 90 });
});

test("booked / not booked / partial from the ledger, with Hebrew tags", () => {
  const l = ledgerOf(BOOKED, NOT, PART);
  const b = resolveFamilyRoom({ eventId: "evBook123", date: "2026-12-17", start: "14:00:00", end: "16:00:00" }, l, NOW);
  assert.equal(b?.state, "booked");
  assert.equal(b?.tag, "נקבע חדר משפחה");
  assert.equal(b?.tone, "ok");
  assert.equal(b?.detail, "שעות: 14:00–15:55");
  assert.equal(b?.source, "ledger");

  const n = resolveFamilyRoom({ eventId: "evNot1234", date: "2026-12-17", start: "09:45", end: "10:45" }, l, NOW);
  assert.equal(n?.state, "not_booked");
  assert.equal(n?.tag, "לא נקבע חדר משפחה");
  assert.equal(n?.tone, "bad");
  assert.match(n?.detail ?? "", /^סיבה: /);
  assert.match(n?.detail ?? "", /תפוס/);

  const p = resolveFamilyRoom({ eventId: "evPart123", date: "2026-12-18", start: "09:00", end: "12:00" }, l, NOW);
  assert.equal(p?.state, "partial");
  assert.equal(p?.tone, "warn");
  assert.match(p?.detail ?? "", /09:00–10:55/);
  assert.match(p?.detail ?? "", /חסר 11:00–11:55/);
  assert.match(p?.detail ?? "", /11:00 תפוס/);
});

test("no recorded answer: 'not checked yet' only while the session is still ahead", () => {
  const future = resolveFamilyRoom({ date: "2026-12-17", start: "10:00", end: "12:00" }, emptyLedger(), NOW);
  assert.equal(future?.state, "unchecked");
  assert.equal(future?.tag, FAMILY_ROOM_TAGS.unchecked);
  assert.equal(future?.tone, "muted");
  // later today: still ahead
  assert.equal(resolveFamilyRoom({ date: "2026-12-16", start: "15:00", end: "17:00" }, null, NOW)?.state, "unchecked");
  // earlier today / yesterday: nothing to say any more
  assert.equal(resolveFamilyRoom({ date: "2026-12-16", start: "09:00", end: "11:00" }, null, NOW), null);
  assert.equal(resolveFamilyRoom({ date: "2026-12-15", start: "09:00", end: "11:00" }, null, NOW), null);
});

test("a past session that WAS recorded still shows its answer", () => {
  const l = ledgerOf("ROOM-STATUS event=evOld1234 status=BOOKED start=2026-12-10T10:00 end=2026-12-10T11:00");
  assert.equal(resolveFamilyRoom({ eventId: "evOld1234", date: "2026-12-10", start: "10:00", end: "11:00" }, l, NOW)?.state, "booked");
});

test("cancelled or incomplete rows show nothing", () => {
  const l = ledgerOf(BOOKED);
  assert.equal(resolveFamilyRoom({ eventId: "evBook123", date: "2026-12-17", start: "14:00", end: "16:00", cancelled: true }, l, NOW), null);
  assert.equal(resolveFamilyRoom({ date: null, start: "14:00", end: "16:00" }, l, NOW), null);
  assert.equal(resolveFamilyRoom({ date: "2026-12-17", start: null, end: "16:00" }, l, NOW), null);
  assert.equal(resolveFamilyRoom({ date: "2026-12-17", start: "x", end: "y" }, l, NOW), null);
});

test("a moved session (same event id, new hours) is NOT matched to the old answer", () => {
  const l = ledgerOf(BOOKED);
  const moved = resolveFamilyRoom({ eventId: "evBook123", date: "2026-12-17", start: "16:00", end: "18:00" }, l, NOW);
  assert.equal(moved?.state, "unchecked");
});

test("a row without an event id is matched by its exact date and hours", () => {
  const l = ledgerOf(NOT);
  assert.equal(resolveFamilyRoom({ date: "2026-12-17", start: "09:45", end: "10:45" }, l, NOW)?.state, "not_booked");
  assert.equal(resolveFamilyRoom({ date: "2026-12-17", start: "10:00", end: "11:00" }, l, NOW)?.state, "unchecked");
});

test("old-flow columns still work when the ledger knows nothing", () => {
  const full = resolveFamilyRoom(
    { date: "2026-12-17", start: "14:00", end: "16:00", legacy: { family_room_slots: "14:00-15:55", family_room_booked_at: "2026-12-10T08:00:00Z" } },
    emptyLedger(),
    NOW,
  );
  assert.equal(full?.state, "booked");
  assert.equal(full?.source, "legacy");
  const none = resolveFamilyRoom(
    { date: "2026-12-17", start: "14:00", end: "16:00", legacy: { family_room_slots: null, family_room_booked_at: "2026-12-10T08:00:00Z" } },
    emptyLedger(),
    NOW,
  );
  assert.equal(none?.state, "not_booked");
  assert.equal(none?.tone, "bad");
  // the ledger wins over the old columns
  const l = ledgerOf(BOOKED);
  const both = resolveFamilyRoom(
    { eventId: "evBook123", date: "2026-12-17", start: "14:00", end: "16:00", legacy: { family_room_slots: null, family_room_booked_at: "2026-12-10T08:00:00Z" } },
    l,
    NOW,
  );
  assert.equal(both?.state, "booked");
  assert.equal(both?.source, "ledger");
});

test("the door code never appears in what the badge shows", () => {
  const l = ledgerOf(BOOKED, NOT, PART);
  for (const s of [
    { eventId: "evBook123", date: "2026-12-17", start: "14:00", end: "16:00" },
    { eventId: "evNot1234", date: "2026-12-17", start: "09:45", end: "10:45" },
    { eventId: "evPart123", date: "2026-12-18", start: "09:00", end: "12:00" },
  ]) {
    const v = resolveFamilyRoom(s, l, NOW);
    assert.ok(v);
    assert.doesNotMatch(`${v.tag} ${v.detail ?? ""}`, /קוד|\d{4,}(?!:)/);
  }
});

test("newbornWindow / customStudioWindow follow the calendar sync defaults", () => {
  assert.deepEqual(newbornWindow("09:30:00"), ["09:30", "11:30"]);
  assert.deepEqual(newbornWindow(null), ["10:00", "12:00"]);
  assert.deepEqual(customStudioWindow("11:00", 3), ["11:00", "14:00"]);
  assert.deepEqual(customStudioWindow(null, null), ["10:00", "12:00"]);
  assert.deepEqual(customStudioWindow("22:00", 5), ["22:00", "23:59"]);
});

test("hubFamilyRoomSubject: newborn in the studio and custom studio only", () => {
  const nb = hubFamilyRoomSubject({ kind: "newborn", name: "דנה", date: "2026-12-20", raw: { session_time: "09:00:00", google_event_id: "evNb12345", session_place: "studio" } });
  assert.deepEqual(nb, { eventId: "evNb12345", date: "2026-12-20", start: "09:00", end: "11:00", name: "דנה" });
  // newborn at the family's home never uses the studio room
  assert.equal(hubFamilyRoomSubject({ kind: "newborn", name: "דנה", date: "2026-12-20", raw: { session_time: "09:00", session_place: "home" } }), null);
  const st = hubFamilyRoomSubject({ kind: "studio", name: "רבקה", date: "2026-12-21", raw: { session_time: "10:00", duration_hours: 3, google_event_id: "evSt12345" } });
  assert.deepEqual(st, { eventId: "evSt12345", date: "2026-12-21", start: "10:00", end: "13:00", name: "רבקה" });
  // other kinds and rows without a date
  assert.equal(hubFamilyRoomSubject({ kind: "outdoor", name: "x", date: "2026-12-21", raw: {} }), null);
  assert.equal(hubFamilyRoomSubject({ kind: "general", name: "x", date: "2026-12-21", raw: {} }), null);
  assert.equal(hubFamilyRoomSubject({ kind: "newborn", name: "x", date: null, raw: {} }), null);
});
