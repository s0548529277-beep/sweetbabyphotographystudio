import test from "node:test";
import assert from "node:assert/strict";
import { combineNames, firstWordOf, manualNameMatches, nameOf } from "./whatsapp-names-resolve";
import { SOURCE_MANUAL, SOURCE_WHATSAPP } from "./whatsapp-names";

test("combineNames: manual > WhatsApp > saved record, per number; numbers without a name are left out", () => {
  const manual = new Map([["523975659", "אורית ידנית"]]);
  const fromMessages = new Map([["523975659", "אורית מוואטסאפ"], ["542111288", "מאיר"]]);
  const fromRecords = new Map([
    ["542111288", { name: "מאיר מהזמנה", source: "הזמנת סטודיו" }],
    ["501234567", { name: "דנה", source: "ליד" }],
  ]);
  const m = combineNames(["972523975659", "972542111288", "972501234567", "972500000000", "unknown", null], manual, fromMessages, fromRecords);
  assert.deepEqual(m.get("523975659"), { name: "אורית ידנית", source: SOURCE_MANUAL });
  assert.deepEqual(m.get("542111288"), { name: "מאיר", source: SOURCE_WHATSAPP });
  assert.deepEqual(m.get("501234567"), { name: "דנה", source: "ליד" });
  assert.equal(m.has("500000000"), false);
  assert.equal(m.size, 3);
  assert.equal(nameOf(m, "0523975659"), "אורית ידנית");
  assert.equal(nameOf(m, "972500000000"), null);
});

test("firstWordOf takes the first word and ignores generic names", () => {
  assert.equal(firstWordOf("אורית עשור"), "אורית");
  assert.equal(firstWordOf("  רוגע   לך "), "רוגע");
  assert.equal(firstWordOf("לקוחה"), "");
  assert.equal(firstWordOf(null), "");
});

test("manualNameMatches finds manual names that contain the search words", () => {
  const manual = new Map([["523975659", "אורית עשור"], ["501234567", "דנה לוי"], ["544444444", "אורי כהן"]]);
  assert.deepEqual(manualNameMatches("אורית", manual), ["523975659"]);
  assert.deepEqual(manualNameMatches("אור", manual).sort(), ["523975659", "544444444"]);
  assert.deepEqual(manualNameMatches("א", manual), []);
  assert.deepEqual(manualNameMatches("אור", manual, 1).length, 1);
});
