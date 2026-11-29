import { test } from "node:test";
import assert from "node:assert/strict";
import { minutesSince, schedulerSkipReason } from "./scheduler-guard";

test("the external scheduler is skipped while pg_cron is alive, and steps in when it is silent", () => {
  assert.equal(schedulerSkipReason("external", { sinceAnyMin: 3, sinceDbMin: 14 }), "db scheduler active");
  assert.equal(schedulerSkipReason("external", { sinceAnyMin: 26, sinceDbMin: 26 }), null);
  // pg_cron never ran (or the key is missing): the external one must work as before
  assert.equal(schedulerSkipReason("external", { sinceAnyMin: null, sinceDbMin: null }), null);
});

test("fallback keeps working every time: a run by the external scheduler itself does not make the next one skip", () => {
  // external ran 15 minutes ago (sinceAny = 15) but pg_cron has been silent for hours (sinceDb = 300)
  assert.equal(schedulerSkipReason("external", { sinceAnyMin: 15, sinceDbMin: 300 }), null);
});

test("pg_cron skips only a double firing", () => {
  assert.equal(schedulerSkipReason("db", { sinceAnyMin: 2, sinceDbMin: 2 }), "ran moments ago");
  assert.equal(schedulerSkipReason("db", { sinceAnyMin: 15, sinceDbMin: 15 }), null);
  assert.equal(schedulerSkipReason("db", { sinceAnyMin: null, sinceDbMin: null }), null);
});

test("minutesSince reads ISO stamps and ignores junk", () => {
  const now = Date.parse("2026-11-30T05:15:00Z");
  assert.equal(minutesSince("2026-11-30T05:00:00.000Z", now), 15);
  assert.equal(minutesSince("", now), null);
  assert.equal(minutesSince(undefined, now), null);
  assert.equal(minutesSince("nonsense", now), null);
});
