import { test } from "node:test";
import assert from "node:assert/strict";
import { addDaysISO, firstBirthday, weekBounds } from "./weekly-summary";

test("week bounds from a Sunday", () => {
  assert.deepEqual(weekBounds("2026-11-29"), { lastFrom: "2026-11-22", lastTo: "2026-11-28", nextFrom: "2026-11-29", nextTo: "2026-12-05" });
});
test("week bounds from a Wednesday", () => {
  assert.equal(weekBounds("2026-12-02").nextFrom, "2026-11-29");
});
test("add days across a month", () => {
  assert.equal(addDaysISO("2026-11-29", 3), "2026-12-02");
});
test("first birthday", () => {
  assert.equal(firstBirthday("2025-12-20"), "2026-12-20");
  assert.equal(firstBirthday("2024-02-29"), "2025-02-28");
  assert.equal(firstBirthday(null), null);
});
