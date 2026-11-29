import { test } from "node:test";
import assert from "node:assert/strict";
import { createSideEffectClaim, isSideEffectTool, SIDE_EFFECT_REFUSED, wrapSideEffectTools } from "./ai-side-effect-guard";

test("side-effect tools are recognised by name, read-only tools are not", () => {
  for (const n of ["create_phone_booking", "leave_message_for_studio", "request_props_rental", "admin_send_email", "admin_open_door_now", "create_studio_booking", "create_props_order", "send_message_to_studio"]) {
    assert.equal(isSideEffectTool(n), true, n);
  }
  for (const n of ["check_studio_availability", "studio_check", "find_next_available_days", "check_prop_availability", "search_catalog", "quote_studio_price", "get_equipment_guide", "current_datetime", "hebrew_date_to_gregorian", "search_email", "read_email_body", "admin_search_email", "admin_read_email_body", "admin_lookup_customer", "admin_business_snapshot", "get_my_account_info", "transfer_to_human", "end_call", "show_buttons"]) {
    assert.equal(isSideEffectTool(n), false, n);
  }
});

test("the first attempt to reach a side-effect tool claims the turn and cancels the others once", () => {
  const aborted: number[] = [];
  const claim = createSideEffectClaim((owner) => aborted.push(owner));
  assert.equal(claim(1), true);
  assert.equal(claim(0), false);
  assert.equal(claim(2), false);
  assert.equal(claim(1), true); // the owner may call again (e.g. a second tool in the same loop)
  assert.deepEqual(aborted, [1]);
});

test("a wrapped tool runs for the owner only; the loser never executes the real tool", async () => {
  let runs = 0;
  const tools = {
    create_phone_booking: { description: "d", execute: async (a: { x: number }) => { runs++; return { ok: true, x: a.x }; } },
    check_studio_availability: { description: "d", execute: async () => ({ free: true }) },
  };
  const claim = createSideEffectClaim(() => {});
  const t0 = wrapSideEffectTools(tools, 0, claim);
  const t1 = wrapSideEffectTools(tools, 1, claim);
  const [a, b] = await Promise.all([t1.create_phone_booking.execute({ x: 7 }), t0.create_phone_booking.execute({ x: 7 })]);
  assert.deepEqual(a, { ok: true, x: 7 }); // attempt 1 reached it first
  assert.deepEqual(b, SIDE_EFFECT_REFUSED);
  assert.equal(runs, 1);
  // the owner can still book again later in its own loop (e.g. another time after a conflict)
  assert.deepEqual(await t1.create_phone_booking.execute({ x: 8 }), { ok: true, x: 8 });
  assert.equal(runs, 2);
});

test("read-only tools are returned untouched and are never refused", async () => {
  const check = { description: "d", execute: async () => ({ free: true }) };
  const claim = createSideEffectClaim(() => {});
  claim(5); // somebody else already owns the turn
  const wrapped = wrapSideEffectTools({ check_studio_availability: check }, 0, claim);
  assert.equal(wrapped.check_studio_availability, check);
  assert.deepEqual(await wrapped.check_studio_availability.execute(), { free: true });
});

test("no tools stays no tools", () => {
  assert.equal(wrapSideEffectTools(undefined, 0, () => true), undefined);
});
