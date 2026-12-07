import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isNewbornSessionType,
  isNewbornWindow,
  qualifiesForNewbornPackage,
  isPricedAsNewbornPackage,
  sessionTypeFromIntakeRow,
  NEWBORN_PACKAGE_PRICE,
} from "./newborn-package";

test("shoot type: newborn spellings count, other types do not", () => {
  for (const t of ["ניו-בורן", "ניו בורן", "ניוברן", "ניו־בורן", "צילום ניו-בורן", "Newborn", "NEW BORN".replace(" ", "")]) {
    assert.equal(isNewbornSessionType(t), true, t);
  }
  for (const t of ["משפחה", "הריון", "סמאש קייק / יום הולדת", "אישי / בוק תדמית", "אחר", "חלאקה", "גיל שנה", "", null, undefined]) {
    assert.equal(isNewbornSessionType(t as any), false, String(t));
  }
});

test("time window: 6 slots fully inside 11:00-20:00", () => {
  assert.equal(isNewbornWindow(6, "11:00"), true);
  assert.equal(isNewbornWindow(6, "17:00"), true);
  assert.equal(isNewbornWindow(6, "12:00"), true);
  assert.equal(isNewbornWindow(6, "10:30"), false); // starts before 11:00
  assert.equal(isNewbornWindow(6, "17:30"), false); // ends after 20:00
  assert.equal(isNewbornWindow(5, "12:00"), false);
  assert.equal(isNewbornWindow(7, "12:00"), false);
  assert.equal(isNewbornWindow(6, ""), false);
});

test("package needs BOTH the hours and a newborn shoot type", () => {
  assert.equal(qualifiesForNewbornPackage(6, "12:00", "ניו-בורן"), true);
  assert.equal(qualifiesForNewbornPackage(6, "12:00", "משפחה"), false);
  assert.equal(qualifiesForNewbornPackage(6, "12:00", ""), false);
  assert.equal(qualifiesForNewbornPackage(6, "12:00", undefined), false);
  assert.equal(qualifiesForNewbornPackage(6, "08:00", "ניו-בורן"), false);
  assert.equal(qualifiesForNewbornPackage(4, "12:00", "ניו-בורן"), false);
  assert.equal(NEWBORN_PACKAGE_PRICE, 320);
});

test("an existing booking is a package only when stored as 'morning' and still in the window", () => {
  assert.equal(isPricedAsNewbornPackage({ package: "morning", slots: 6 }, "12:00"), true);
  assert.equal(isPricedAsNewbornPackage({ package: "morning", slots: "6" }, "12:00"), true);
  assert.equal(isPricedAsNewbornPackage({ package: "morning", slots: 6 }, "08:00"), false); // moved out -> price would change
  assert.equal(isPricedAsNewbornPackage({ package: "regular", slots: 6 }, "12:00"), false); // regular 3h: nothing to lose when moved
  assert.equal(isPricedAsNewbornPackage({ package: null, slots: 6 }, "12:00"), false);
});

test("questionnaire shoot type counts only while the questionnaire is valid", () => {
  const now = new Date("2026-12-07T10:00:00Z").getTime();
  const day = 24 * 3600 * 1000;
  const recent = { payload: { sessionType: "ניו-בורן" }, created_at: new Date(now - 10 * day).toISOString() };
  const old = { payload: { sessionType: "ניו-בורן" }, created_at: new Date(now - 120 * day).toISOString() };
  assert.equal(sessionTypeFromIntakeRow(recent, now), "ניו-בורן");
  assert.equal(sessionTypeFromIntakeRow(old, now), "");
  assert.equal(sessionTypeFromIntakeRow(null, now), "");
  assert.equal(sessionTypeFromIntakeRow({ payload: {}, created_at: recent.created_at }, now), "");
  assert.equal(sessionTypeFromIntakeRow({ payload: null, created_at: recent.created_at }, now), "");
  assert.equal(sessionTypeFromIntakeRow({ payload: { sessionType: "ניו-בורן" }, created_at: null }, now), "");
});
