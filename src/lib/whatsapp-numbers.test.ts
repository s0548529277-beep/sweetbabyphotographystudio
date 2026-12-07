import test from "node:test";
import assert from "node:assert/strict";
import { BUSINESS_NUMBERS, DEFAULT_BUSINESS_PHONE, labelForBusinessPhone } from "./whatsapp-numbers";

test("the 053 line is the default and is labelled, the old 058 keeps its label for history", () => {
  assert.equal(DEFAULT_BUSINESS_PHONE, "972534181051");
  assert.equal(BUSINESS_NUMBERS[0].digits, DEFAULT_BUSINESS_PHONE);
  assert.equal(labelForBusinessPhone("+972 53-418-1051"), "קו וואטסאפ עסקי (053)");
  assert.equal(labelForBusinessPhone("972583270184"), "קו ישן (058)");
  assert.equal(labelForBusinessPhone("0000000"), undefined);
});
