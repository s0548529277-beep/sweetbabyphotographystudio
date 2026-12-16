import test from "node:test";
import assert from "node:assert/strict";
import { buildIncome, inIncomePeriod, sumIncome, type IncomeSource } from "./income-summary";

// 2026-12-15 14:30 Israel (winter, +02:00) = 12:30 UTC
const now = new Date("2026-12-15T12:30:00Z");

const src: IncomeSource = {
  orders: [
    // done: returned on the 12th
    { id: "o1", contact_name: "דנה כהן", total: 200, status: "returned", scheduled_date: "2026-12-10", return_date: "2026-12-12", created_at: "2026-12-01T08:00:00Z" },
    // still ahead: return on the 22nd
    { id: "o2", contact_name: "רינה לוי", total: 300, status: "confirmed", scheduled_date: "2026-12-20", return_date: "2026-12-22", created_at: "2026-12-05T08:00:00Z" },
    // waiting for approval, ahead
    { id: "o3", contact_name: "מירי", total: 100, status: "pending", scheduled_date: "2026-12-28", return_date: "2026-12-29", created_at: "2026-12-06T08:00:00Z" },
    // cancelled: never counted
    { id: "o4", contact_name: "בוטלה", total: 999, status: "cancelled", scheduled_date: "2026-12-11", return_date: "2026-12-12", created_at: "2026-12-01T08:00:00Z" },
    // next month: out of the monthly view
    { id: "o5", contact_name: "ינואר", total: 50, status: "confirmed", scheduled_date: "2027-01-05", return_date: "2027-01-06", created_at: "2026-12-07T08:00:00Z" },
  ],
  bookings: [
    { id: "b1", contact_name: "שירה", price: 150, status: "confirmed", package: "studio", session_date: "2026-12-14", end_time: "12:00", created_at: "2026-12-01T08:00:00Z" },
    // today, ends 16:00 > 14:30 -> not done yet
    { id: "b2", contact_name: "נועה", price: 180, status: "confirmed", package: "studio", session_date: "2026-12-15", end_time: "16:00", created_at: "2026-12-02T08:00:00Z" },
    // photography booking counts under "other"
    { id: "b3", contact_name: "צילום פרטי", price: 400, status: "confirmed", package: "photography", session_date: "2026-12-01", end_time: "11:00", created_at: "2026-11-20T08:00:00Z" },
    // studio-blocking mirror of a newborn order: skipped
    { id: "b4", contact_name: "מראה", price: 900, status: "confirmed", package: "newborn", session_date: "2026-12-10", end_time: "11:00", created_at: "2026-12-01T08:00:00Z" },
    { id: "b5", contact_name: "בוטל", price: 77, status: "cancelled", package: "studio", session_date: "2026-12-12", end_time: "11:00", created_at: "2026-12-01T08:00:00Z" },
  ],
  newborn: [
    { id: "n1", contact_name: "יעל ברק", total_price: 1300, session_date: "2026-12-05", session_time: "09:00", shoot_done_at: null, created_at: "2026-11-20T08:00:00Z" },
    // no session date yet: undated, created this month
    { id: "n2", contact_name: "ללא תאריך", total_price: 970, session_date: null, session_time: null, shoot_done_at: null, created_at: "2026-12-03T08:00:00Z" },
  ],
  outdoor: [{ id: "x1", contact_name: "משפחת אבני", total_price: 1750, package_name: "פופולארית", session_date: "2026-12-28", session_time: "16:00", shoot_done_at: null, created_at: "2026-12-04T08:00:00Z" }],
  studioCustom: [{ id: "c1", contact_name: "הדס", total_price: 600, package_name: "", session_date: "2026-12-25", session_time: "10:00", duration_hours: 2, shoot_done_at: "2026-12-14T10:00:00Z", created_at: "2026-12-04T08:00:00Z" }],
  manual: [
    { id: "m1", title: "מכירת אלבום", notes: "דנה", amount: 80, received_on: "2026-12-03" },
    { id: "m2", title: "משנה שעברה", notes: "", amount: 500, received_on: "2026-11-30" },
  ],
};

test("this month: done rows add up per business line", () => {
  const { done } = buildIncome(src, "month", now);
  const t = sumIncome(done);
  assert.equal(t.props, 200); // o1 only
  assert.equal(t.studio, 150); // b1 only (b2 ends later today)
  assert.equal(t.packages, 1300 + 970 + 1750 + 600); // n1 + n2 + x1 + c1: photography packages count from the moment they are booked (2026-12-16)
  assert.equal(t.other, 400 + 80); // photography booking + manual income of this month
  assert.equal(t.total, 200 + 150 + 4620 + 480);
});

test("this month: upcoming rows are what is booked but did not happen yet (never a photography package)", () => {
  const { upcoming } = buildIncome(src, "month", now);
  const ids = upcoming.map((r) => r.id).sort();
  assert.deepEqual(ids, ["b-b2", "o-o2", "o-o3"]);
  const t = sumIncome(upcoming);
  assert.equal(t.props, 300 + 100);
  assert.equal(t.studio, 180);
  assert.equal(t.packages, 0);
  assert.equal(t.total, 300 + 100 + 180);
  assert.equal(upcoming.find((r) => r.id === "o-o3")?.pending, true);
  assert.equal(upcoming.find((r) => r.id === "o-o2")?.pending, false);
});

test("cancelled work, the newborn mirror booking and next month never appear", () => {
  const { done, upcoming } = buildIncome(src, "month", now);
  const all = [...done, ...upcoming].map((r) => r.id);
  for (const bad of ["o-o4", "b-b5", "b-b4", "o-o5", "m-m2"]) assert.equal(all.includes(bad), false, bad);
});

test("a booked package without a session date counts on the day it was created (same as the photographer site)", () => {
  const r = buildIncome(src, "month", now);
  assert.deepEqual(r.undated, { count: 0, amount: 0 });
  const n2 = r.done.find((x) => x.id === "n-n2");
  assert.equal(n2?.amount, 970);
  assert.equal(n2?.date, "2026-12-03");
});

test("rows carry the client and a readable title", () => {
  const { done, upcoming } = buildIncome(src, "month", now);
  const o1 = done.find((r) => r.id === "o-o1")!;
  assert.equal(o1.client, "דנה כהן");
  assert.equal(o1.title, "השכרת אביזרים");
  assert.equal(o1.date, "2026-12-12");
  assert.equal(done.find((r) => r.id === "n-n1")?.title, "חבילת ניו בורן");
  assert.equal(done.find((r) => r.id === "c-c1")?.title, "סטודיו מותאם");
  assert.equal(done.find((r) => r.id === "x-x1")?.title, "צילומי חוץ · פופולארית");
  // manual income: the note is the client (same as /admin/finance)
  assert.equal(done.find((r) => r.id === "m-m1")?.client, "דנה");
});

test("year and all-time views widen the same rules", () => {
  const year = buildIncome(src, "year", now);
  assert.equal(sumIncome(year.done).props, 200);
  assert.equal(sumIncome(year.done).other, 400 + 80 + 500); // the 30.11 manual income is in the same year
  assert.equal(year.upcoming.some((r) => r.id === "o-o5"), false); // 2027
  const all = buildIncome(src, "all", now);
  assert.equal(all.upcoming.some((r) => r.id === "o-o5"), true);
});

test("missing data is fine", () => {
  const r = buildIncome(null, "month", now);
  assert.deepEqual(r, { done: [], upcoming: [], undated: { count: 0, amount: 0 } });
  assert.equal(sumIncome([]).total, 0);
});

test("period check follows Israel's calendar", () => {
  assert.equal(inIncomePeriod("2026-12-31", "month", now), true);
  assert.equal(inIncomePeriod("2026-11-30", "month", now), false);
  assert.equal(inIncomePeriod("2026-01-01", "year", now), true);
  assert.equal(inIncomePeriod("2025-12-31", "year", now), false);
  assert.equal(inIncomePeriod(null, "month", now), false);
  assert.equal(inIncomePeriod(null, "all", now), true);
});
