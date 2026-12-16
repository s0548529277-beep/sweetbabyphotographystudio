import test from "node:test";
import assert from "node:assert/strict";
import {
  applyMail,
  emptyLedger,
  findLedgerEntry,
  formatSlotRanges,
  htmlToLines,
  looksLikeRoomStatusMail,
  normalizeDateTime,
  parseLedger,
  parseRoomStatusMail,
  pruneLedger,
  reasonText,
  requiredSlots,
} from "./family-room-ledger";

// The two ROOM-STATUS lines of a real summary mail sent on 2026-12-16 (the ids are opaque Google calendar ids).
const REAL_1 = `### הזמנות סטודיו

*נקבע חדר משפחה* – סטודיו · דנה לוי
יום רביעי, כ׳ בטבת (30.12.2026), 08:00–10:00.
נקבעו שתי שעות במרכז בית שמש, ללא תשלום: 08:00–08:55 ו-09:00–09:55.

*לא נקבע חדר משפחה* – סשן צילומים · רבקה כהן
יום חמישי, ז׳ בטבת (17.12.2026), 09:45–10:45.
סיבה: השעות 09:00–09:55 ו-10:00–10:55 עדיין תפוסות באתר על ידי מטפלת אחרת.
ROOM-STATUS event=tmg9131olhtofbjjqhjcgq3gr4 status=BOOKED start=2026-12-30T08:00 end=2026-12-30T10:00 slots=2026-12-30T08:00,2026-12-30T09:00
ROOM-STATUS event=k77dmsb8rmcqcm0gkgprm3kieg status=NOT_BOOKED start=2026-12-17T09:45 end=2026-12-17T10:45 reason=occupied_by_other

| MICHAL SIBONI צילומי ניו בורן ומשפחה |
| היי, |`;

const REAL_2 = `ROOM-STATUS event=737k7o1bobs1otu3s0rnruq0js status=BOOKED start=2026-12-17T14:00 end=2026-12-17T16:00 slots=2026-12-17T14:00,2026-12-17T15:00
ROOM-STATUS event=k77dmsb8rmcqcm0gkgprm3kieg status=NOT_BOOKED start=2026-12-17T09:45 end=2026-12-17T10:45 reason=occupied_by_other
ROOM-HOLD date=2026-12-20 slots=08:00,09:00,11:00,12:00 unavailable=10:00
ROOM-HOLD date=2026-12-21 slots=08:00,09:00,10:00,11:00,12:00`;

test("real mail 1: a booked and a not-booked event", () => {
  const r = parseRoomStatusMail(REAL_1);
  assert.equal(r.found, 2);
  assert.deepEqual(r.issues, []);
  assert.equal(r.entries.length, 2);
  const [a, b] = r.entries;
  assert.equal(a.eventId, "tmg9131olhtofbjjqhjcgq3gr4");
  assert.equal(a.state, "booked");
  assert.deepEqual(a.slots, ["2026-12-30T08:00", "2026-12-30T09:00"]);
  assert.equal(b.state, "not_booked");
  assert.equal(b.reason, "occupied_by_other");
  assert.deepEqual(b.slots, []);
  assert.equal(b.start, "2026-12-17T09:45");
});

test("real mail 2: ROOM-HOLD lines are ignored", () => {
  const r = parseRoomStatusMail(REAL_2);
  assert.equal(r.entries.length, 2);
  assert.equal(r.found, 2);
  assert.deepEqual(r.entries.map((e) => e.state), ["booked", "not_booked"]);
});

test("the whole mail collapsed into ONE line (HTML stripped without line breaks) still parses", () => {
  const collapsed = REAL_1.replace(/\n+/g, " ");
  const r = parseRoomStatusMail(collapsed);
  assert.equal(r.entries.length, 2);
  assert.equal(r.entries[1].eventId, "k77dmsb8rmcqcm0gkgprm3kieg");
  assert.equal(r.entries[1].reason, "occupied_by_other");
  // the signature words after the last line are not read as values
  assert.equal(r.entries[1].name, null);
});

test("HTML body: entities, <br>, quoted name and Hebrew note", () => {
  const html =
    '<div dir="rtl"><p>שלום</p></div><div dir="ltr" style="font-size:11px">ROOM-STATUS event=abc12345 status=NOT_BOOKED start=2026-12-18T10:00 end=2026-12-18T12:00 slots=2026-12-18T10:00 reason=occupied_by_other name=&quot;דנה לוי&quot; note=&quot;11:00 תפוס אצל מטפלת אחרת&quot;<br>ROOM-STATUS event=def67890 status=BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00</div>';
  const r = parseRoomStatusMail(htmlToLines(html));
  assert.equal(r.entries.length, 2);
  assert.equal(r.entries[0].state, "partial");
  assert.equal(r.entries[0].name, "דנה לוי");
  assert.equal(r.entries[0].note, "11:00 תפוס אצל מטפלת אחרת");
  assert.deepEqual(r.entries[0].slots, ["2026-12-18T10:00"]);
  assert.equal(r.entries[1].state, "booked");
  assert.deepEqual(r.entries[1].slots, ["2026-12-18T14:00"]); // no slots= on a BOOKED line = all the hours the session needs
});

test("tolerates direction marks, odd spacing, lower case, curly quotes, hyphen variants and 'slots=a, b'", () => {
  const body =
    "‏ROOM–STATUS  event = ev123456   STATUS=booked  Start=2026-12-18 14:00  end=2026-12-18T16:00:00  slots=2026-12-18T14:00, 2026-12-18T15:00 name=“דנה לוי”‏";
  const r = parseRoomStatusMail(body);
  assert.deepEqual(r.issues, []);
  assert.equal(r.entries.length, 1);
  assert.equal(r.entries[0].state, "booked");
  assert.equal(r.entries[0].start, "2026-12-18T14:00");
  assert.equal(r.entries[0].end, "2026-12-18T16:00");
  assert.equal(r.entries[0].name, "דנה לוי");
});

test("markdown escapes in the reason code are removed", () => {
  const r = parseRoomStatusMail("ROOM-STATUS event=ev123456 status=NOT_BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00 reason=occupied\\_by\\_other");
  assert.equal(r.entries[0].reason, "occupied_by_other");
});

test("partial: NOT_BOOKED with some hours, BOOKED with missing hours, PARTIAL", () => {
  const mk = (line: string) => parseRoomStatusMail(line).entries[0];
  const base = "event=ev123456 start=2026-12-18T09:00 end=2026-12-18T12:00";
  assert.equal(mk(`ROOM-STATUS ${base} status=NOT_BOOKED slots=2026-12-18T09:00`).state, "partial");
  assert.equal(mk(`ROOM-STATUS ${base} status=BOOKED slots=2026-12-18T09:00,2026-12-18T10:00`).state, "partial");
  assert.equal(mk(`ROOM-STATUS ${base} status=PARTIAL slots=2026-12-18T10:00`).state, "partial");
  assert.equal(mk(`ROOM-STATUS ${base} status=BOOKED slots=09:00,10:00,11:00`).state, "booked"); // HH:MM slots take the date of the session
  // hours outside the session are dropped
  assert.deepEqual(mk(`ROOM-STATUS ${base} status=NOT_BOOKED slots=2026-12-18T08:00,2026-12-18T10:00`).slots, ["2026-12-18T10:00"]);
});

test("contradictions stay on the safe side: NOT_BOOKED with every hour listed is 'not booked'; BOOKED with no usable hour too", () => {
  const a = parseRoomStatusMail("ROOM-STATUS event=ev123456 status=NOT_BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00 slots=2026-12-18T14:00");
  assert.equal(a.entries[0].state, "not_booked");
  assert.equal(a.issues.length, 1);
  const b = parseRoomStatusMail("ROOM-STATUS event=ev123456 status=BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00 slots=2026-12-18T09:00");
  assert.equal(b.entries[0].state, "not_booked");
  assert.equal(b.issues.length, 1);
});

test("wrong lines give an issue and no entry", () => {
  const cases = [
    "ROOM-STATUS status=BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00", // no event
    "ROOM-STATUS event=ab status=BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00", // id too short
    "ROOM-STATUS event=ev123456 status=MAYBE start=2026-12-18T14:00 end=2026-12-18T15:00",
    "ROOM-STATUS event=ev123456 status=BOOKED start=18.12.2026 end=2026-12-18T15:00",
    "ROOM-STATUS event=ev123456 status=BOOKED start=2026-12-18T16:00 end=2026-12-18T15:00", // end before start
    "ROOM-STATUS event=ev123456 status=BOOKED start=2026-12-18T22:00 end=2026-12-19T01:00", // two days
    "ROOM-STATUS event=ev123456 status=BOOKED start=2026-13-18T14:00 end=2026-13-18T15:00", // month 13
  ];
  for (const c of cases) {
    const r = parseRoomStatusMail(c);
    assert.equal(r.entries.length, 0, c);
    assert.equal(r.issues.length, 1, c);
    assert.equal(r.found, 1, c);
  }
});

test("an unrelated mail or the words in a sentence change nothing", () => {
  assert.equal(parseRoomStatusMail("שלום, תודה רבה על ההזמנה").found, 0);
  assert.equal(parseRoomStatusMail("השורות ROOM-STATUS מופיעות בתחתית המייל").found, 0);
  assert.equal(looksLikeRoomStatusMail("", "שלום").valueOf(), false);
  assert.equal(looksLikeRoomStatusMail("", "ROOM-STATUS event=ev123456 status=BOOKED").valueOf(), true);
  assert.equal(looksLikeRoomStatusMail("סיכום קביעת חדר סטודיו: 1 נקבע", "").valueOf(), true);
  // a hold line alone is not a status mail
  assert.equal(looksLikeRoomStatusMail("", "ROOM-HOLD date=2026-12-20 slots=08:00").valueOf(), false);
});

test("quoted lines (a reply that quotes the summary) are ignored", () => {
  const r = parseRoomStatusMail("תודה!\n> ROOM-STATUS event=ev123456 status=BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00");
  assert.equal(r.entries.length, 0);
});

test("the first key wins: a later name= (a link in the signature) never replaces the line's own value", () => {
  const r = parseRoomStatusMail('ROOM-STATUS event=ev123456 status=BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00 name="דנה לוי"\nhttps://example.com/?name=evil status=NOT_BOOKED');
  assert.equal(r.entries[0].name, "דנה לוי");
  assert.equal(r.entries[0].state, "booked");
});

test("a wrapped line continues when the next line starts with a key", () => {
  const r = parseRoomStatusMail("ROOM-STATUS event=ev123456 status=BOOKED start=2026-12-18T14:00 end=2026-12-18T16:00\n  slots=2026-12-18T14:00,2026-12-18T15:00\nהערה בסוף");
  assert.deepEqual(r.entries[0].slots, ["2026-12-18T14:00", "2026-12-18T15:00"]);
});

test("name, note and order are trimmed and bounded; a bad order id is dropped", () => {
  const long = "א".repeat(300);
  const r = parseRoomStatusMail(`ROOM-STATUS event=ev123456 status=NOT_BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00 name="  דנה   לוי " note="${long}" order=#ABCDEF12`);
  assert.equal(r.entries[0].name, "דנה לוי");
  assert.equal(r.entries[0].note?.length, 200);
  assert.equal(r.entries[0].order, "abcdef12");
  const r2 = parseRoomStatusMail("ROOM-STATUS event=ev123456 status=BOOKED start=2026-12-18T14:00 end=2026-12-18T15:00 order=xyz");
  assert.equal(r2.entries[0].order, null);
});

test("requiredSlots / formatSlotRanges", () => {
  assert.deepEqual(requiredSlots("2026-12-17T14:00", "2026-12-17T16:00"), ["2026-12-17T14:00", "2026-12-17T15:00"]);
  assert.deepEqual(requiredSlots("2026-12-17T09:45", "2026-12-17T10:45"), ["2026-12-17T09:00", "2026-12-17T10:00"]);
  assert.deepEqual(requiredSlots("2026-12-17T10:00", "2026-12-17T10:00"), []);
  assert.deepEqual(requiredSlots("2026-12-17T22:00", "2026-12-18T01:00"), []);
  assert.equal(formatSlotRanges(["2026-12-17T14:00", "2026-12-17T15:00"]), "14:00–15:55");
  assert.equal(formatSlotRanges(["2026-12-17T09:00", "2026-12-17T11:00"]), "09:00–09:55, 11:00–11:55");
  assert.equal(normalizeDateTime("2026-12-17 9:05:00"), "2026-12-17T09:05");
  assert.equal(normalizeDateTime("2026-02-30x"), null);
});

test("reasonText: Hebrew note first, then the code label, never raw English", () => {
  assert.equal(reasonText("occupied_by_other", "תפוס עד 11:00"), "תפוס עד 11:00");
  assert.equal(reasonText("occupied_by_other", null), "החדר תפוס אצל מטפלת אחרת");
  assert.equal(reasonText("chrome_unavailable", "english only"), "לא הייתה גישה לאתר ינר (הדפדפן לא מחובר)");
  assert.equal(reasonText("weird_code", null), "סיבה לא מזוהה");
  assert.equal(reasonText(null, null), null);
});

test("applyMail: a later mail replaces, an older one does not, the last line of a mail wins", () => {
  const e = (state: "booked" | "not_booked") => ({
    eventId: "ev123456", state, start: "2026-12-18T14:00", end: "2026-12-18T15:00", slots: state === "booked" ? ["2026-12-18T14:00"] : [], reason: null, note: null, name: null, order: null,
  });
  let l = applyMail(emptyLedger(), { id: "m1", at: "2026-12-16T10:00:00Z" }, [e("not_booked")]);
  assert.equal(l.entries.ev123456.state, "not_booked");
  l = applyMail(l, { id: "m2", at: "2026-12-16T11:00:00Z" }, [e("booked")]);
  assert.equal(l.entries.ev123456.state, "booked");
  assert.equal(l.entries.ev123456.mailId, "m2");
  l = applyMail(l, { id: "m0", at: "2026-12-16T09:00:00Z" }, [e("not_booked")]); // read late, but older
  assert.equal(l.entries.ev123456.state, "booked");
  l = applyMail(emptyLedger(), { id: "m3", at: "2026-12-16T10:00:00Z" }, [e("booked"), e("not_booked")]);
  assert.equal(l.entries.ev123456.state, "not_booked");
  assert.deepEqual(l.seen, ["m3"]);
});

test("applyMail keeps the seen list and the issue list bounded", () => {
  let l = emptyLedger();
  for (let i = 0; i < 260; i++) l = applyMail(l, { id: `m${i}`, at: "2026-12-16T10:00:00Z", issues: ["x"] }, []);
  assert.equal(l.seen.length, 200);
  assert.equal(l.seen.at(-1), "m259");
  assert.equal(l.issues.length, 20);
});

test("pruneLedger drops sessions that ended more than 60 days ago", () => {
  const mk = (id: string, day: string) => ({
    eventId: id, state: "booked" as const, start: `${day}T10:00`, end: `${day}T12:00`, slots: [], reason: null, note: null, name: null, order: null, mailId: "m", mailAt: "2026-12-16T10:00:00Z",
  });
  const l = { ...emptyLedger(), entries: { old: mk("old", "2026-09-01"), fresh: mk("fresh", "2026-12-20") } };
  const p = pruneLedger(l, "2026-12-16");
  assert.deepEqual(Object.keys(p.entries), ["fresh"]);
});

test("parseLedger never throws and gives an empty ledger for garbage", () => {
  assert.deepEqual(parseLedger("not json").entries, {});
  assert.deepEqual(parseLedger(null).entries, {});
  assert.deepEqual(parseLedger('{"v":2}').entries, {});
  const l = applyMail(emptyLedger(), { id: "m1", at: "2026-12-16T10:00:00Z" }, parseRoomStatusMail(REAL_1).entries);
  assert.equal(Object.keys(parseLedger(JSON.stringify(l)).entries).length, 2);
});

test("findLedgerEntry: by event id, stale window, by unique window, by name when two share a window", () => {
  const entries = parseRoomStatusMail(REAL_1).entries;
  const l = applyMail(emptyLedger(), { id: "m1", at: "2026-12-16T10:00:00Z" }, entries);
  // by id
  assert.equal(findLedgerEntry(l, { eventId: "tmg9131olhtofbjjqhjcgq3gr4", date: "2026-12-30", start: "08:00", end: "10:00" })?.state, "booked");
  // the event moved: same id but another window -> not found by id; no other entry has that window
  assert.equal(findLedgerEntry(l, { eventId: "tmg9131olhtofbjjqhjcgq3gr4", date: "2026-12-30", start: "09:00", end: "11:00" }), null);
  // no event id on the row: unique window match, seconds in the time are fine
  assert.equal(findLedgerEntry(l, { date: "2026-12-17", start: "09:45:00", end: "10:45:00" })?.state, "not_booked");
  // two entries with the same window are told apart by name
  const two = applyMail(
    emptyLedger(),
    { id: "m2", at: "2026-12-16T10:00:00Z" },
    [
      { ...entries[0], eventId: "evA12345", start: "2026-12-30T08:00", end: "2026-12-30T10:00", name: "דנה לוי" },
      { ...entries[0], eventId: "evB12345", start: "2026-12-30T08:00", end: "2026-12-30T10:00", name: "רבקה כהן", state: "not_booked", slots: [] },
    ],
  );
  assert.equal(findLedgerEntry(two, { date: "2026-12-30", start: "08:00", end: "10:00" }), null);
  assert.equal(findLedgerEntry(two, { date: "2026-12-30", start: "08:00", end: "10:00", name: "רבקה כהן" })?.eventId, "evB12345");
  assert.equal(findLedgerEntry(null, { date: "2026-12-30", start: "08:00", end: "10:00" }), null);
});
