import { test } from "node:test";
import assert from "node:assert/strict";
import { isSchedulerQuietForWarning, isSchedulerQuietHour } from "./scheduler-quiet";

// Winter: Israel = UTC+2. Summer: Israel = UTC+3 (the check must follow the real clock in Israel, not a fixed UTC hour).
test("quiet from 01:00 to 06:59 Israel time in winter", () => {
  assert.equal(isSchedulerQuietHour(new Date("2026-11-29T22:59:00Z")), false); // 00:59
  assert.equal(isSchedulerQuietHour(new Date("2026-11-29T23:00:00Z")), true); // 01:00
  assert.equal(isSchedulerQuietHour(new Date("2026-11-30T04:59:00Z")), true); // 06:59
  assert.equal(isSchedulerQuietHour(new Date("2026-11-30T05:00:00Z")), false); // 07:00
});

test("follows summer time too", () => {
  assert.equal(isSchedulerQuietHour(new Date("2027-07-14T21:59:00Z")), false); // 00:59 (UTC+3)
  assert.equal(isSchedulerQuietHour(new Date("2027-07-14T22:00:00Z")), true); // 01:00
  assert.equal(isSchedulerQuietHour(new Date("2027-07-15T03:59:00Z")), true); // 06:59
  assert.equal(isSchedulerQuietHour(new Date("2027-07-15T04:00:00Z")), false); // 07:00
});

test("the warning stays quiet 30 minutes after 07:00", () => {
  assert.equal(isSchedulerQuietForWarning(new Date("2026-11-30T05:10:00Z")), true); // 07:10
  assert.equal(isSchedulerQuietForWarning(new Date("2026-11-30T05:30:00Z")), false); // 07:30
  assert.equal(isSchedulerQuietForWarning(new Date("2026-11-29T20:00:00Z")), false); // 22:00
});
