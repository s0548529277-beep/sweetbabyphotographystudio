import test from "node:test";
import assert from "node:assert/strict";
import {
  BUSINESS_NUMBERS,
  DEFAULT_BUSINESS_PHONE,
  businessPhoneName,
  labelForBusinessPhone,
  orderBusinessPhones,
} from "./whatsapp-numbers";

test("the 053 line is the default and is labelled; the old 058 line is gone", () => {
  assert.equal(DEFAULT_BUSINESS_PHONE, "972534181051");
  assert.equal(BUSINESS_NUMBERS[0].digits, DEFAULT_BUSINESS_PHONE);
  assert.equal(labelForBusinessPhone("+972 53-418-1051"), "קו ראשי (053)");
  assert.equal(labelForBusinessPhone("972583270184"), undefined);
  assert.equal(labelForBusinessPhone("0000000"), undefined);
});

test("a number with no label is shown in local format", () => {
  assert.equal(businessPhoneName("972553173954"), "055-317-3954");
  assert.equal(businessPhoneName("972534181051"), "קו ראשי (053)");
  assert.equal(businessPhoneName(null), undefined);
});

test("numbers are ordered with 053 first and duplicates dropped", () => {
  assert.deepEqual(orderBusinessPhones(["972553173954", "972548529277", "972534181051", "+972 53-418-1051", null]), [
    "972534181051",
    "972548529277",
    "972553173954",
  ]);
});
