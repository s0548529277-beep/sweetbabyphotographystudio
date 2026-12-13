import test from "node:test";
import assert from "node:assert/strict";
import {
  canOfferWhatsApp,
  isCertainlyKosherPhone,
  normalizeIsraeliMobile,
  whatsappContinueUrl,
  WHATSAPP_CONTINUE_LINE,
} from "./whatsapp-continue";

test("normalizeIsraeliMobile: every common way of writing a mobile number", () => {
  assert.equal(normalizeIsraeliMobile("050-123-4567"), "0501234567");
  assert.equal(normalizeIsraeliMobile("+972 50 123 4567"), "0501234567");
  assert.equal(normalizeIsraeliMobile("00972501234567"), "0501234567");
  assert.equal(normalizeIsraeliMobile("972501234567"), "0501234567");
  assert.equal(normalizeIsraeliMobile("501234567"), "0501234567");
  assert.equal(normalizeIsraeliMobile("(052) 123-4567"), "0521234567");
});

test("normalizeIsraeliMobile: landlines, foreign and broken numbers are not mobiles", () => {
  assert.equal(normalizeIsraeliMobile("02-6251234"), null);
  assert.equal(normalizeIsraeliMobile("03-5551234"), null);
  assert.equal(normalizeIsraeliMobile("+1 415 555 2671"), null);
  assert.equal(normalizeIsraeliMobile("050123"), null);
  assert.equal(normalizeIsraeliMobile(""), null);
});

test("isCertainlyKosherPhone: the committee ranges, in any spelling", () => {
  assert.equal(isCertainlyKosherPhone("052-7612345"), true); // Cellcom 052-76
  assert.equal(isCertainlyKosherPhone("0527123456"), true); // Cellcom 052-71
  assert.equal(isCertainlyKosherPhone("050-4112345"), true); // Pelephone 050-41
  assert.equal(isCertainlyKosherPhone("0548412345"), true); // Partner 054-84
  assert.equal(isCertainlyKosherPhone("054-8529277"), true); // Partner 054-85 (the owner's own phone)
  assert.equal(isCertainlyKosherPhone("+972 53 31 12345"), true); // Hot 053-31
  assert.equal(isCertainlyKosherPhone("058-3212345"), true); // Golan 058-32
  assert.equal(isCertainlyKosherPhone("055-6712345"), true); // Rami Levy 055-67
  assert.equal(isCertainlyKosherPhone("0554001234"), true); // Rami Levy 055-400
});

test("isCertainlyKosherPhone: ordinary ranges and look-alikes are NOT kosher", () => {
  assert.equal(isCertainlyKosherPhone("050-1234567"), false);
  assert.equal(isCertainlyKosherPhone("052-1234567"), false);
  assert.equal(isCertainlyKosherPhone("0521234567"), false);
  assert.equal(isCertainlyKosherPhone("054-1234567"), false);
  assert.equal(isCertainlyKosherPhone("058-7654321"), false);
  assert.equal(isCertainlyKosherPhone("055-7612345"), false); // 055-76 belongs to another committee, not a kosher range here
  assert.equal(isCertainlyKosherPhone("055-9112345"), false);
  assert.equal(isCertainlyKosherPhone("02-6251234"), false);
});

test("canOfferWhatsApp: only a valid mobile that is not on a kosher line", () => {
  assert.equal(canOfferWhatsApp("050-1234567"), true);
  assert.equal(canOfferWhatsApp("+972 52 123 4567"), true);
  assert.equal(canOfferWhatsApp("052-7612345"), false); // kosher
  assert.equal(canOfferWhatsApp("02-6251234"), false); // landline
  assert.equal(canOfferWhatsApp("+1 415 555 2671"), false); // foreign
  assert.equal(canOfferWhatsApp(""), false);
  assert.equal(canOfferWhatsApp(undefined), false);
  assert.equal(canOfferWhatsApp(null), false);
});

test("whatsappContinueUrl: points at the studio line and encodes the message", () => {
  const url = whatsappContinueUrl("שלום, כאן דנה");
  assert.ok(url.startsWith(`https://wa.me/${WHATSAPP_CONTINUE_LINE}?text=`));
  assert.equal(decodeURIComponent(url.split("?text=")[1]), "שלום, כאן דנה");
  assert.equal(WHATSAPP_CONTINUE_LINE, "972534181051");
});
