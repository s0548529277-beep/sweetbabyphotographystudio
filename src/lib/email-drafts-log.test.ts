import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_NO_JSON_ATTEMPTS,
  TRACE_MAX,
  addTrace,
  appendRunLog,
  bumpFail,
  parseFailCounts,
  parseRunLog,
  shouldGiveUp,
  type RunLogEntry,
} from "./email-drafts-log";

const entry = (n: number): RunLogEntry => ({
  at: new Date(2026, 11, 12, 10, n).toISOString(),
  ms: 1000 + n,
  created: 0,
  skipped: 0,
  visited: 0,
  analysed: 0,
  pending: 0,
  budgetHit: false,
  aiDown: false,
  errors: [],
  trace: [],
});

test("the run log keeps only the newest 100 runs", () => {
  let log: RunLogEntry[] = [];
  for (let i = 0; i < 130; i++) log = appendRunLog(log, entry(i));
  assert.equal(log.length, 100);
  assert.equal(log[0].ms, 1030);
  assert.equal(log[99].ms, 1129);
});

test("a broken or empty log parses to an empty list", () => {
  assert.deepEqual(parseRunLog(null), []);
  assert.deepEqual(parseRunLog("{not json"), []);
  assert.deepEqual(parseRunLog('{"a":1}'), []);
  assert.equal(parseRunLog(JSON.stringify([entry(1), { nope: true }])).length, 1);
});

test("a trace uses short thread ids and is capped", () => {
  const t: string[] = [];
  addTrace(t, "1234567890abcdef", "draft");
  assert.deepEqual(t, ["12345678:draft"]);
  for (let i = 0; i < TRACE_MAX + 20; i++) addTrace(t, `thread${i}`, "skip");
  assert.equal(t.length, TRACE_MAX);
});

test("failed attempts are counted per message and the run gives up at the limit", () => {
  const counts = parseFailCounts(null);
  let n = 0;
  for (let i = 1; i <= MAX_NO_JSON_ATTEMPTS; i++) {
    n = bumpFail(counts, "msg1");
    assert.equal(n, i);
    assert.equal(shouldGiveUp(n), i >= MAX_NO_JSON_ATTEMPTS);
  }
  assert.equal(bumpFail(counts, "msg2"), 1);
});

test("the fail counter forgets the oldest messages", () => {
  const counts: Record<string, number> = {};
  for (let i = 0; i < 150; i++) bumpFail(counts, `m${i}`);
  assert.equal(Object.keys(counts).length, 100);
  assert.equal(counts["m0"], undefined);
  assert.equal(counts["m149"], 1);
});

test("a bad fail-count row parses to nothing", () => {
  assert.deepEqual(parseFailCounts("[1,2]"), {});
  assert.deepEqual(parseFailCounts('{"a":"x","b":2}'), { b: 2 });
});
