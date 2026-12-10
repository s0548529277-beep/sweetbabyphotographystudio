import { test } from "node:test";
import assert from "node:assert/strict";
import { stripEchoOpener } from "./voice-reply-clean";

test("strips stand-alone acknowledgement and wait sentences at the start", () => {
  assert.equal(stripEchoOpener("הבנתי. רק רגע. פנוי ביום שלישי בעשר."), "פנוי ביום שלישי בעשר.");
  assert.equal(stripEchoOpener("רק רגע. יש מקום ביום ראשון."), "יש מקום ביום ראשון.");
  assert.equal(stripEchoOpener("רגע אחד. המחיר הוא מאה שמונים שקל."), "המחיר הוא מאה שמונים שקל.");
  assert.equal(stripEchoOpener("הבנתי, המחיר הוא מאה שמונים שקל."), "המחיר הוא מאה שמונים שקל.");
  assert.equal(stripEchoOpener("רגע, בודק. פנוי בשלוש."), "פנוי בשלוש.");
  assert.equal(stripEchoOpener("אוקיי. מה השם המלא?"), "מה השם המלא?");
});

test("never removes a real answer that only starts with the same word", () => {
  assert.equal(stripEchoOpener("בסדר גמור, יש מקום ביום שלישי."), "בסדר גמור, יש מקום ביום שלישי.");
  assert.equal(stripEchoOpener("רגע לפני שנקבע, צריך את האימייל שלך."), "רגע לפני שנקבע, צריך את האימייל שלך.");
  assert.equal(stripEchoOpener("הבנתי אותך לגמרי ולכן אציע יום אחר."), "הבנתי אותך לגמרי ולכן אציע יום אחר.");
  assert.equal(stripEchoOpener("שנייה לפני הצילום מגיעים עשר דקות מוקדם."), "שנייה לפני הצילום מגיעים עשר דקות מוקדם.");
});

test("a reply that is only an acknowledgement is left as it was", () => {
  assert.equal(stripEchoOpener("הבנתי."), "הבנתי.");
  assert.equal(stripEchoOpener("רק רגע."), "רק רגע.");
});

test("keeps the older echo-opener behaviour", () => {
  assert.equal(stripEchoOpener("אז את רוצה שנבדוק ביום שלישי. פנוי בעשר."), "פנוי בעשר.");
  assert.equal(stripEchoOpener("הבנתי, אז את רוצה לשריין. מה השם?"), "מה השם?");
  assert.equal(stripEchoOpener("מה השם המלא?"), "מה השם המלא?");
});

test("strips at most three leading filler sentences", () => {
  assert.equal(stripEchoOpener("הבנתי. רק רגע. שנייה. הנה התשובה."), "הנה התשובה.");
});
