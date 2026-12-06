import { test } from "node:test";
import assert from "node:assert/strict";
import { contractDisplay, contractShow, contractTotals, weekdayFromIso } from "./pdf-contract";
import { OUTDOOR_PDF_CONTRACT_BODIES, OUTDOOR_PDF_DEFAULT_FIELDS } from "./outdoor-pdf-contract";

const miriam = { ...OUTDOOR_PDF_DEFAULT_FIELDS, name: "מרים וולמן", date: "2026-11-27", time: "09:00", location: "חוץ", duration: "2.5 שעות", pkg: "פופולארית", photos: "25", price: "1750" };

test("the quick-fill fills the same values as her real PDF (Miriam Wolman, 27.11.2026)", () => {
  const d = contractDisplay({ ...miriam, day: weekdayFromIso(miriam.date) });
  assert.equal(d.day, "שישי");
  assert.equal(d.date, "27.11.2026");
  assert.equal(d.hdate, "י״ז בכסלו תשפ״ז");
  assert.equal(d.total, "1750");
  assert.equal(d.extra, "60");
  assert.equal(d.deposit, "300");
  assert.deepEqual(contractShow(miriam), { returning: false, travel: false, hasdate: true });
});

test("returning-client discount comes off the package price and the travel fee is added", () => {
  const t = contractTotals({ ...miriam, returning: "1", travel: "1" });
  assert.equal(t.discount, 175);
  assert.equal(t.travel, 150);
  assert.equal(t.total, 1725);
});

test("every place the wording fills has a value in the quick-fill", () => {
  const keys = new Set(Object.keys(contractDisplay(OUTDOOR_PDF_DEFAULT_FIELDS)));
  const used = new Set<string>();
  for (const b of OUTDOOR_PDF_CONTRACT_BODIES) for (const m of b.matchAll(/data-f="([a-zA-Z]+)"/g)) used.add(m[1]);
  for (const k of used) assert.ok(keys.has(k), `no value for data-f="${k}"`);
});

test("the contract has 3 sheets and the four publishing-approval choices", () => {
  assert.equal(OUTDOOR_PDF_CONTRACT_BODIES.length, 3);
  assert.equal((OUTDOOR_PDF_CONTRACT_BODIES.join("").match(/data-opt/g) ?? []).length, 4);
});
