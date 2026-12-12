import { describe, test } from "node:test";
import { strictEqual, deepStrictEqual, ok } from "node:assert";
import {
  CORRESPONDENCE_SUBJECTS,
  appendTrashLog,
  buildAnsweredQuery,
  buildCorrespondenceQuery,
  buildNoticeListQuery,
  decideNoticeTrash,
  isCustomerWritten,
  isLeadNoticeSubject,
  leadStillOpen,
  markChecked,
  noticeFresh,
  parseCheckedMap,
  parseNoticeState,
  phoneInNotice,
  pruneNoticeState,
  recentlyChecked,
  safeEmailForQuery,
} from "./lead-notice-cleanup";

const base = { customerEmail: "dana@example.com", answeredAfterNotice: false, leadStatus: null as string | null, inClosedIndex: false };

describe("lead notice subjects", () => {
  test("lead alerts are recognised, orders and other mail are not", () => {
    for (const s of [
      "ליד חם · משפך צילום · דנה",
      "ליד חדש · משפך ניו בורן · דנה",
      "ליד חדש מהשאלון — דנה",
      "דנה בחרה בחבילה",
      "🔥 ליד חם: דנה",
      "🔥 חזרה לאתר: דנה",
      "פנייה מטופס יצירת הקשר — דנה",
      "הודעה מצ'אט האתר",
      "הודעה מלקוחה בטלפון",
      "מעוניינת במימוש סל לידה",
    ])
      ok(isLeadNoticeSubject(s), s);
    for (const s of ["בקשת שריון #12ab", "אישור הזמנה — השכרת אביזרים", "החוזה שלך", "שלום", "", "🎯 לידים חדשים — 12.12"]) ok(!isLeadNoticeSubject(s), s);
  });

  test("a message the customer wrote is told apart from a site-made alert", () => {
    for (const s of ["פנייה מטופס יצירת הקשר — דנה", "הודעה מצ'אט האתר", "הודעה מלקוחה בטלפון", "פנייה · צילומים עם מיכל"]) ok(isCustomerWritten(s), s);
    for (const s of ["ליד חדש · משפך צילום · דנה", "🔥 ליד חם: דנה", "דנה בחרה בחבילה"]) ok(!isCustomerWritten(s), s);
  });
});

describe("decideNoticeTrash", () => {
  test("a site-made alert goes after an answer, a handled status, or a closed order", () => {
    const s = "ליד חדש · משפך צילום · דנה";
    strictEqual(decideNoticeTrash({ ...base, subject: s, answeredAfterNotice: true }).trash, true);
    for (const st of ["replied", "in_talk", "booked", "not_relevant"]) strictEqual(decideNoticeTrash({ ...base, subject: s, leadStatus: st }).trash, true, st);
    strictEqual(decideNoticeTrash({ ...base, subject: s, inClosedIndex: true }).trash, true);
  });

  test("an open lead keeps its alert", () => {
    const s = "🔥 ליד חם: דנה";
    strictEqual(decideNoticeTrash({ ...base, subject: s }).trash, false);
    strictEqual(decideNoticeTrash({ ...base, subject: s, leadStatus: "new" }).trash, false);
    strictEqual(decideNoticeTrash({ ...base, subject: s, leadStatus: "follow_up" }).trash, false);
  });

  test("a message the customer wrote stays unless somebody answered her", () => {
    const s = "פנייה מטופס יצירת הקשר — דנה";
    strictEqual(decideNoticeTrash({ ...base, subject: s }).trash, false);
    strictEqual(decideNoticeTrash({ ...base, subject: s, leadStatus: "replied" }).trash, false);
    strictEqual(decideNoticeTrash({ ...base, subject: s, inClosedIndex: true }).trash, false);
    strictEqual(decideNoticeTrash({ ...base, subject: s, answeredAfterNotice: true }).trash, true);
  });

  test("no identified customer e-mail = never removed", () => {
    const s = "ליד חדש · משפך צילום · דנה";
    for (const email of [null, "", "not-an-email", "a b@c.com"]) {
      strictEqual(decideNoticeTrash({ ...base, subject: s, customerEmail: email, answeredAfterNotice: true, inClosedIndex: true }).trash, false, String(email));
    }
  });

  test("something that is not a lead alert is never removed", () => {
    strictEqual(decideNoticeTrash({ ...base, subject: "בקשת שריון #12ab", answeredAfterNotice: true }).trash, false);
    strictEqual(decideNoticeTrash({ ...base, subject: "🎯 לידים חדשים — 12.12", answeredAfterNotice: true }).trash, false);
  });
});

describe("gmail queries", () => {
  test("correspondence query names every confirmation subject and the address", () => {
    const q = buildCorrespondenceQuery("Dana@Example.com")!;
    ok(q.startsWith("in:sent to:dana@example.com "));
    for (const s of CORRESPONDENCE_SUBJECTS) ok(q.includes(`subject:"${s}"`), s);
    ok(q.includes("newer_than:60d"));
  });

  test("answered query uses epoch seconds and skips the site's automatic mails", () => {
    const q = buildAnsweredQuery("dana@example.com", 1_765_000_000_999)!;
    ok(q.includes("after:1765000000"));
    ok(q.includes('-subject:"הפרס שלך"') && q.includes('-subject:"ברוכה הבאה"'));
    strictEqual(buildAnsweredQuery("dana@example.com", 0), null);
    strictEqual(buildAnsweredQuery("dana@example.com", NaN), null);
  });

  test("an address that could break the search is refused", () => {
    for (const bad of ['a" OR in:inbox', "a b@c.com", "x@y", "", null, undefined, "a@b.com) OR (to:me"]) {
      strictEqual(safeEmailForQuery(bad), null, String(bad));
      strictEqual(buildCorrespondenceQuery(bad as any), null);
    }
    strictEqual(safeEmailForQuery(" Dana+tag@Example.COM "), "dana+tag@example.com");
  });

  test("notice list query covers the daily thread and every notice type", () => {
    const q = buildNoticeListQuery();
    for (const s of ["לידים חדשים", "ליד חדש", "ליד חם", "חזרה לאתר", "בחרה בחבילה", "פנייה מטופס", "הודעה מלקוחה"]) ok(q.includes(`subject:"${s}"`), s);
    ok(q.includes("newer_than:10d"));
  });
});

describe("phone in a notice", () => {
  test("takes the customer's phone and skips the owner's number", () => {
    strictEqual(phoneInNotice("טלפון: 052-397-5659"), "052-397-5659");
    strictEqual(phoneInNotice("נשלח מ 054-8529277 ... לקוחה 0501234567"), "0501234567");
    strictEqual(phoneInNotice("בטלפון +972 54 211 1288"), "+972542111288");
    strictEqual(phoneInNotice("054-852-9277 בלבד"), null);
    strictEqual(phoneInNotice("אין כאן מספר 12345"), null);
  });
});

describe("states in app_settings", () => {
  test("checked map: parse, recent window, prune", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    let m = parseCheckedMap('{"a@b.com":"2026-12-12T00:00:00Z","bad":5,"c@d.com":"junk"}');
    deepStrictEqual(Object.keys(m), ["a@b.com"]);
    strictEqual(recentlyChecked(m, "A@b.com", now), true); // 12h ago
    strictEqual(recentlyChecked(m, "a@b.com", now + 13 * 3600_000), false); // 25h ago
    strictEqual(recentlyChecked(m, "x@y.com", now), false);
    strictEqual(recentlyChecked(m, null, now), false);
    m = markChecked({ "old@x.com": "2026-12-01T00:00:00Z", "a@b.com": "2026-12-12T00:00:00Z" }, ["N@x.com"], now);
    deepStrictEqual(Object.keys(m).sort(), ["a@b.com", "n@x.com"]);
    deepStrictEqual(parseCheckedMap("not json"), {});
  });

  test("notice state: fresh depends on whether a customer was found", () => {
    const now = 1_000_000_000_000;
    const st = parseNoticeState(JSON.stringify({ m1: { t: now - 3600_000, email: "a@b.com" }, m2: { t: now - 3600_000, email: null }, bad: { t: "x" } }));
    deepStrictEqual(Object.keys(st).sort(), ["m1", "m2"]);
    strictEqual(noticeFresh(st, "m1", now), true); // 1h < 3h
    strictEqual(noticeFresh(st, "m1", now + 3 * 3600_000), false);
    strictEqual(noticeFresh(st, "m2", now + 10 * 3600_000), true); // no customer: 24h
    strictEqual(noticeFresh(st, "zzz", now), false);
    deepStrictEqual(Object.keys(pruneNoticeState({ old: { t: now - 20 * 24 * 3600_000, email: null }, new: { t: now, email: null } }, now)), ["new"]);
  });

  test("trash log keeps the newest 200, newest first", () => {
    const e = (n: number) => ({ t: n, subject: `s${n}`, email: null, reason: "x", how: "trash" as const });
    let log = appendTrashLog(undefined, [e(1)]);
    log = appendTrashLog(JSON.stringify(log), [e(2), e(3)]);
    deepStrictEqual(log.map((x) => x.t), [2, 3, 1]);
    strictEqual(appendTrashLog(Array.from({ length: 250 }, (_, i) => e(i)), [e(999)]).length, 200);
    strictEqual(appendTrashLog("garbage", [e(1)]).length, 1);
  });

  test("a lead with status booked / not_relevant is no longer open", () => {
    strictEqual(leadStillOpen("new"), true);
    strictEqual(leadStillOpen("replied"), true);
    strictEqual(leadStillOpen("booked"), false);
    strictEqual(leadStillOpen("not_relevant"), false);
    strictEqual(leadStillOpen(null), true);
  });
});
