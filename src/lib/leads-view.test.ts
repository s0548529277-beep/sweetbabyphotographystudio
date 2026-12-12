import { describe, test } from "node:test";
import { strictEqual, deepStrictEqual } from "node:assert";
import {
  closedThisMonth,
  durationHe,
  isDueToday,
  isHotLead,
  isOverdueNew,
  isQuiet,
  matchesSearch,
  parseSweepLog,
  sectionOf,
  shorten,
  sortSection,
  sourceGroupOf,
  telHref,
  waLink,
  waitingLabel,
  type LeadRow,
} from "./leads-view";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-12T10:00:00Z");

const lead = (over: Partial<LeadRow> = {}): LeadRow => ({
  id: "1",
  name: "דנה",
  email: null,
  phone: null,
  source: "email",
  topic: "newborn",
  message: null,
  status: "new",
  referred_to_shulamit: false,
  remind_at: null,
  first_contact_at: new Date(NOW - 3 * DAY).toISOString(),
  last_contact_at: null,
  follow_up_sent_at: null,
  gmail_thread_id: null,
  notes: null,
  created_at: new Date(NOW - 3 * DAY).toISOString(),
  ...over,
});

describe("source chips", () => {
  test("real source values land in the right chip", () => {
    strictEqual(sourceGroupOf("phone"), "phone");
    strictEqual(sourceGroupOf("quiz_photographer"), "quiz");
    strictEqual(sourceGroupOf("funnel"), "funnel");
    strictEqual(sourceGroupOf("whatsapp"), "chat");
    for (const s of ["site_form", "site_inquiry", "photography_request"]) strictEqual(sourceGroupOf(s), "form");
    strictEqual(sourceGroupOf("email"), "email");
    for (const s of ["booking_draft", "booking", "shulamit", "other", "", "something_new"]) strictEqual(sourceGroupOf(s), "other");
    strictEqual(sourceGroupOf(null), "other");
  });
});

describe("sections", () => {
  test("every stage has one section", () => {
    strictEqual(sectionOf("new"), "now");
    strictEqual(sectionOf("replied"), "followup");
    strictEqual(sectionOf("follow_up"), "followup");
    strictEqual(sectionOf("in_talk"), "talk");
    strictEqual(sectionOf("booked"), "closed");
    strictEqual(sectionOf("not_relevant"), "closed");
    strictEqual(sectionOf("weird"), "now");
  });

  test("now: oldest first", () => {
    const a = lead({ id: "a", first_contact_at: new Date(NOW - 1 * DAY).toISOString() });
    const b = lead({ id: "b", first_contact_at: new Date(NOW - 5 * DAY).toISOString() });
    deepStrictEqual(sortSection("now", [a, b]).map((l) => l.id), ["b", "a"]);
  });

  test("follow-up: reminders by time first, then the longest quiet", () => {
    const soon = lead({ id: "soon", status: "follow_up", remind_at: new Date(NOW + HOUR).toISOString() });
    const later = lead({ id: "later", status: "follow_up", remind_at: new Date(NOW + DAY).toISOString() });
    const quietOld = lead({ id: "old", status: "replied", last_contact_at: new Date(NOW - 9 * DAY).toISOString() });
    const quietNew = lead({ id: "new", status: "replied", last_contact_at: new Date(NOW - 4 * DAY).toISOString() });
    deepStrictEqual(sortSection("followup", [quietNew, later, quietOld, soon]).map((l) => l.id), ["soon", "later", "old", "new"]);
  });
});

describe("waiting time", () => {
  test("durations in Hebrew", () => {
    strictEqual(durationHe(10 * 60_000), "פחות משעה");
    strictEqual(durationHe(HOUR), "שעה");
    strictEqual(durationHe(2 * HOUR), "שעתיים");
    strictEqual(durationHe(5 * HOUR), "5 שעות");
    strictEqual(durationHe(DAY), "יום");
    strictEqual(durationHe(2 * DAY), "יומיים");
    strictEqual(durationHe(3 * DAY), "3 ימים");
    strictEqual(durationHe(14 * DAY), "שבועיים");
    strictEqual(durationHe(21 * DAY), "3 שבועות");
    strictEqual(durationHe(30 * DAY), "חודש");
    strictEqual(durationHe(60 * DAY), "חודשיים");
    strictEqual(durationHe(120 * DAY), "4 חודשים");
    strictEqual(durationHe(-5), "פחות משעה");
  });

  test("new waits since she reached out, the others since the last contact", () => {
    strictEqual(waitingLabel(lead(), NOW), "מחכה 3 ימים");
    strictEqual(waitingLabel(lead({ status: "replied", last_contact_at: new Date(NOW - 2 * DAY).toISOString() }), NOW), "קשר אחרון לפני יומיים");
  });

  test("overdue and quiet", () => {
    strictEqual(isOverdueNew(lead(), NOW), true);
    strictEqual(isOverdueNew(lead({ first_contact_at: new Date(NOW - 5 * HOUR).toISOString() }), NOW), false);
    strictEqual(isQuiet(lead({ status: "replied", last_contact_at: new Date(NOW - 4 * DAY).toISOString() }), NOW), true);
    strictEqual(isQuiet(lead({ status: "replied", last_contact_at: new Date(NOW - 4 * DAY).toISOString(), follow_up_sent_at: new Date(NOW - DAY).toISOString() }), NOW), false);
    strictEqual(isQuiet(lead({ status: "in_talk", last_contact_at: new Date(NOW - 9 * DAY).toISOString() }), NOW), false);
  });

  test("due today: a reminder up to the end of today, or a quiet answered lead", () => {
    strictEqual(isDueToday(lead({ status: "follow_up", remind_at: new Date(NOW - HOUR).toISOString() }), NOW), true);
    strictEqual(isDueToday(lead({ status: "follow_up", remind_at: new Date(NOW + 2 * HOUR).toISOString() }), NOW), true);
    // tomorrow 08:00 Israel time is not "today"
    strictEqual(isDueToday(lead({ status: "follow_up", remind_at: "2026-12-13T06:00:00Z" }), NOW), false);
    strictEqual(isDueToday(lead({ status: "replied", last_contact_at: new Date(NOW - 5 * DAY).toISOString() }), NOW), true);
    strictEqual(isDueToday(lead(), NOW), false);
  });
});

describe("closed this month", () => {
  test("counts booked leads changed in the current month only", () => {
    const inMonth = lead({ id: "a", status: "booked", updated_at: "2026-12-03T09:00:00Z" });
    const lastMonth = lead({ id: "b", status: "booked", updated_at: "2026-11-30T09:00:00Z" });
    const notBooked = lead({ id: "c", status: "replied", updated_at: "2026-12-03T09:00:00Z" });
    strictEqual(closedThisMonth([inMonth, lastMonth, notBooked], NOW), 1);
  });
});

describe("hot, search, text", () => {
  test("hot only for open leads whose notice says so", () => {
    strictEqual(isHotLead({ message: "🔥 ליד חם · חבילה מפנקת", status: "new" }), true);
    strictEqual(isHotLead({ message: "שלום, ליד חם מהשאלון", status: "replied" }), true);
    strictEqual(isHotLead({ message: "🔥 ליד חם", status: "booked" }), false);
    strictEqual(isHotLead({ message: "מתעניינת בניו בורן", status: "new" }), false);
    strictEqual(isHotLead({ message: null, status: "new" }), false);
  });

  test("search finds name, e-mail, message and phones typed in other formats", () => {
    const l = lead({ name: "רחל כהן", email: "Rachel@Example.com", phone: "050-123-4567", message: "מחפשת צילום ניו בורן", notes: "להתקשר ביום ג׳" });
    for (const q of ["רחל", "rachel@", "ניו בורן", "ביום ג", "0501234567", "501234567", "123-45", "+972501234567"]) strictEqual(matchesSearch(l, q), true, q);
    strictEqual(matchesSearch(l, "משה"), false);
    strictEqual(matchesSearch(l, "0529999999"), false);
    strictEqual(matchesSearch(l, "  "), true);
  });

  test("shorten cuts at a word and says so", () => {
    deepStrictEqual(shorten("קצר", 50), { text: "קצר", truncated: false });
    const long = "מילה ".repeat(60);
    const r = shorten(long, 40);
    strictEqual(r.truncated, true);
    strictEqual(r.text.endsWith("…"), true);
    strictEqual(r.text.length <= 41, true);
  });

  test("phone links", () => {
    strictEqual(telHref("050-123 4567"), "tel:0501234567");
    strictEqual(telHref("+972 50-123-4567"), "tel:+972501234567");
    strictEqual(waLink("050-123-4567"), "https://wa.me/972501234567");
    strictEqual(waLink("+972501234567"), "https://wa.me/972501234567");
  });
});

describe("sweep log", () => {
  test("reads a JSON string or an array, newest first, and drops broken entries", () => {
    const raw = JSON.stringify([
      { t: 1000, name: "א", phone: "050", email: null, source: "funnel", status: "new", reason: "סגרה הזמנה" },
      { t: 3000, name: "ב", reason: "x" },
      { name: "בלי זמן" },
      "junk",
      null,
      { t: "2026-12-12T10:00:00Z", name: "ג", reason: "y" },
    ]);
    const out = parseSweepLog(raw);
    deepStrictEqual(out.map((e) => e.name), ["ג", "ב", "א"]);
    strictEqual(out[2].reason, "סגרה הזמנה");
    strictEqual(out[1].phone, null);
    deepStrictEqual(parseSweepLog("not json"), []);
    deepStrictEqual(parseSweepLog(undefined), []);
    strictEqual(parseSweepLog([{ t: 5, reason: "z" }]).length, 1);
  });
});
