import test from "node:test";
import assert from "node:assert/strict";
import { groupBreakdown, NO_CLIENT_LABEL, NO_VENDOR_LABEL, type BreakdownTxn } from "./finance-breakdown";

const t = (over: Partial<BreakdownTxn> & { id: string }): BreakdownTxn => ({
  kind: "income",
  type: "צילומים בסטודיו",
  title: "סשן",
  client: "",
  date: "2026-11-10",
  amount: 100,
  ...over,
});

const rows: BreakdownTxn[] = [
  t({ id: "1", client: "דנה לוי", amount: 400, date: "2026-11-02" }),
  t({ id: "2", client: "דנה לוי", amount: 300, date: "2026-11-20", type: "השכרת אביזרים", title: "הזמנת אביזרים" }),
  t({ id: "3", client: "רחל כהן", amount: 500 }),
  t({ id: "4", client: "  ", amount: 50 }),
  t({ id: "5", kind: "expense", type: "ציוד", title: "חצובה", client: "הערה חופשית", amount: 200, vendorName: "צילום פלוס" }),
  t({ id: "6", kind: "expense", type: "ציוד", title: "תאורה", amount: 100, debt: { vendorName: "אור בע״מ" } }),
  t({ id: "7", kind: "expense", type: "שכירות", title: "שכירות חודשית", amount: 700 }),
];

test("income grouped by who: biggest first, no-name last, totals add up", () => {
  const r = groupBreakdown(rows, "income", "who");
  assert.equal(r.total, 1250);
  assert.equal(r.count, 4);
  assert.deepEqual(r.groups.map((g) => [g.label, g.total, g.count]), [
    ["דנה לוי", 700, 2],
    ["רחל כהן", 500, 1],
    [NO_CLIENT_LABEL, 50, 1],
  ]);
  assert.equal(r.groups.reduce((s, g) => s + g.total, 0), r.total);
  assert.equal(r.groups[0].share, 56);
});

test("rows inside a group are newest first and keep what they were", () => {
  const g = groupBreakdown(rows, "income", "who").groups[0];
  assert.deepEqual(g.rows.map((x) => x.id), ["2", "1"]);
  assert.equal(g.rows[0].title, "הזמנת אביזרים");
});

test("income grouped by what uses the business line", () => {
  const r = groupBreakdown(rows, "income", "what");
  assert.deepEqual(r.groups.map((g) => [g.label, g.total]), [
    ["צילומים בסטודיו", 950],
    ["השכרת אביזרים", 300],
  ]);
});

test("expenses by who use the supplier, never the free-text notes", () => {
  const r = groupBreakdown(rows, "expense", "who");
  assert.equal(r.total, 1000);
  assert.deepEqual(r.groups.map((g) => g.label), ["צילום פלוס", "אור בע״מ", NO_VENDOR_LABEL]);
  assert.ok(!r.groups.some((g) => g.label === "הערה חופשית"));
});

test("expenses by what use the category", () => {
  const r = groupBreakdown(rows, "expense", "what");
  assert.deepEqual(r.groups.map((g) => [g.label, g.total]), [
    ["שכירות", 700],
    ["ציוד", 300],
  ]);
});

test("nothing to show gives an empty result", () => {
  const r = groupBreakdown([], "income", "who");
  assert.deepEqual(r, { groups: [], total: 0, count: 0 });
});
