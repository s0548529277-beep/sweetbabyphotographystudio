import { describe, test } from "node:test";
import { strictEqual, deepStrictEqual } from "node:assert";
import {
  LEAD_NOTICE_WINDOW_MS,
  addToClosedIndex,
  afterEpoch,
  appendSweepLog,
  contactKeys,
  emptyClosedIndex,
  inClosedIndex,
  noticeAllowed,
  parseEpoch,
  parseNoticeLog,
  recordNotice,
} from "./lead-hygiene";

describe("lead hygiene", () => {
  test("contact keys: phone by last 9 digits, e-mail lower-case without +tag", () => {
    deepStrictEqual(contactKeys("+972-54-852-9277", "A+x@B.com"), ["p:548529277", "e:a@b.com"]);
    deepStrictEqual(contactKeys("123", null), []);
  });

  test("one mail per person per 72h, a hot upgrade is allowed", () => {
    const now = 1_000_000_000_000;
    const keys = contactKeys("0501234567", "x@y.com");
    let log = {};
    strictEqual(noticeAllowed(log, keys, now, false), true);
    log = recordNotice(log, keys, now, false);
    strictEqual(noticeAllowed(log, keys, now + 3600_000, false), false);
    strictEqual(noticeAllowed(log, keys, now + 3600_000, true), true); // became hot
    strictEqual(noticeAllowed(log, [keys[1]], now + 3600_000, false), false); // same e-mail only
    strictEqual(noticeAllowed(log, keys, now + LEAD_NOTICE_WINDOW_MS + 1, false), true);
    strictEqual(noticeAllowed(log, [], now, false), true);
  });

  test("a hot notice already sent blocks another hot one", () => {
    const now = 5_000_000_000_000;
    const keys = contactKeys("0501234567", null);
    const log = recordNotice({}, keys, now, true);
    strictEqual(noticeAllowed(log, keys, now + 1000, true), false);
  });

  test("notice log parsing is forgiving", () => {
    deepStrictEqual(parseNoticeLog("not json"), {});
    deepStrictEqual(parseNoticeLog('{"p:1":{"t":5,"hot":true},"bad":1}'), { "p:1": { t: 5, hot: true } });
  });

  test("reset epoch", () => {
    const epoch = parseEpoch("2026-12-12T20:30:00.000Z");
    strictEqual(afterEpoch("2026-12-12T20:29:59Z", epoch), false);
    strictEqual(afterEpoch("2026-12-12T20:30:01Z", epoch), true);
    strictEqual(afterEpoch(null, epoch), true);
    strictEqual(afterEpoch("2026-01-01", 0), true);
    strictEqual(parseEpoch("garbage"), 0);
  });

  test("closed index matches by phone or e-mail", () => {
    const idx = emptyClosedIndex();
    addToClosedIndex(idx, "+972-58-321-1802", null);
    addToClosedIndex(idx, null, "Done@Example.com");
    strictEqual(inClosedIndex(idx, "0583211802", null), true);
    strictEqual(inClosedIndex(idx, null, "done@example.com"), true);
    strictEqual(inClosedIndex(idx, "0583211803", "other@example.com"), false);
  });

  test("sweep log keeps the newest 200", () => {
    const add = Array.from({ length: 150 }, (_, i) => ({ t: i, name: null, phone: null, email: null, source: null, status: null, reason: "r" }));
    const first = appendSweepLog(null, add);
    strictEqual(first.length, 150);
    strictEqual(appendSweepLog(JSON.stringify(first), add).length, 200);
  });
});
