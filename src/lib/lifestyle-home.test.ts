import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LIFESTYLE_HOME,
  DEFAULT_LIFESTYLE_PRICING,
  halfHoursLabel,
  houseCost,
  lifestyleOn,
  parseLifestyleHome,
  quoteLifestyle,
  safeMediaUrl,
  sanitizeLifestyleHome,
  sanitizePricing,
  studioCost,
} from "./lifestyle-home";

const P = DEFAULT_LIFESTYLE_PRICING;

test("house price: 180 for half an hour, 250 for an hour, 80 for each further half hour", () => {
  assert.equal(houseCost(0, P), 0);
  assert.equal(houseCost(1, P), 180); // half an hour
  assert.equal(houseCost(2, P), 250); // one hour (bundle price)
  assert.equal(houseCost(3, P), 330); // an hour and a half
  assert.equal(houseCost(4, P), 410); // two hours
});

test("house price without an hour bundle: first half hour + each extra half hour", () => {
  const p = { ...P, houseHour: 0 };
  assert.equal(houseCost(2, p), 260);
  assert.equal(houseCost(3, p), 340);
});

test("studio part of a combo is pro rata on the studio rental rates (180 first hour, 100 each extra hour)", () => {
  assert.equal(studioCost(0, P), 0);
  assert.equal(studioCost(1, P), 90); // half an hour
  assert.equal(studioCost(2, P), 180); // one hour
  assert.equal(studioCost(3, P), 230); // an hour and a half
  assert.equal(studioCost(4, P), 280); // two hours
});

test("combo: house + studio together are 300 per hour of the whole stay (150 per half hour)", () => {
  const a = quoteLifestyle(1, 1, P); // half an hour each = one hour
  assert.equal(a.combo, true);
  assert.equal(a.total, 300);
  assert.equal(a.house + a.studio, a.total);
  assert.equal(a.lines.length, 1);
  assert.equal(quoteLifestyle(1, 2, P).total, 450); // an hour and a half
  assert.equal(quoteLifestyle(2, 2, P).total, 600);
  assert.equal(quoteLifestyle(2, 0, P).total, 250); // house only: the hour price
  assert.equal(quoteLifestyle(2, 0, P).combo, false);
  assert.equal(quoteLifestyle(0, 0, P).total, 0);
  assert.deepEqual(quoteLifestyle(0, 0, P).lines, []);
});

test("without a combo price the house and the studio part are priced separately", () => {
  const p = { ...P, comboHour: 0 };
  const a = quoteLifestyle(1, 1, p);
  assert.equal(a.combo, false);
  assert.equal(a.house, 180);
  assert.equal(a.studio, 90);
  assert.equal(a.total, 270);
  assert.equal(a.lines.length, 2);
  assert.equal(quoteLifestyle(1, 2, p).total, 360);
});

test("quote respects the maximums and ignores nonsense counts", () => {
  const limited = { ...P, maxHouseHalfHours: 3, maxStudioHalfHours: 2 };
  const q = quoteLifestyle(99, 99, limited);
  assert.equal(q.houseHalfHours, 3);
  assert.equal(q.studioHalfHours, 2);
  assert.equal(q.total, 300 * 2.5); // 3 + 2 half hours together = two and a half hours at the combo rate
  assert.equal(quoteLifestyle(-4, Number.NaN, P).total, 0);
});

test("a changed price is used by the quote", () => {
  const q = quoteLifestyle(3, 0, { ...P, houseHour: 0, houseFirstHalfHour: 300, houseExtraHalfHour: 60 });
  assert.equal(q.total, 420);
});

test("halfHoursLabel reads naturally in Hebrew", () => {
  assert.equal(halfHoursLabel(0), "");
  assert.equal(halfHoursLabel(1), "חצי שעה");
  assert.equal(halfHoursLabel(2), "שעה");
  assert.equal(halfHoursLabel(3), "שעה וחצי");
  assert.equal(halfHoursLabel(4), "שעתיים");
  assert.equal(halfHoursLabel(5), "שעתיים וחצי");
  assert.equal(halfHoursLabel(6), "3 שעות");
  assert.equal(halfHoursLabel(7), "3 שעות וחצי");
});

test("master switch: off turns every part off, on follows each part's own switch", () => {
  assert.equal(lifestyleOn({}, "house"), true);
  assert.equal(lifestyleOn({}, "video"), true);
  assert.equal(lifestyleOn({}, "tint"), true);
  const masterOff = { lifestyle_master: false };
  for (const part of ["house", "video", "tint"] as const) assert.equal(lifestyleOn(masterOff, part), false, part);
  assert.equal(lifestyleOn({ lifestyle_video: false }, "video"), false);
  assert.equal(lifestyleOn({ lifestyle_video: false }, "house"), true);
  assert.equal(lifestyleOn({ lifestyle_master: false, lifestyle_house: true }, "house"), false);
  assert.equal(lifestyleOn(null, "house"), true);
});

test("safeMediaUrl keeps only site paths and https links", () => {
  assert.equal(safeMediaUrl("/lifestyle/photos/a.jpg"), "/lifestyle/photos/a.jpg");
  assert.equal(safeMediaUrl("https://example.com/a.jpg"), "https://example.com/a.jpg");
  assert.equal(safeMediaUrl("javascript:alert(1)"), "");
  assert.equal(safeMediaUrl("data:text/html;base64,AAAA"), "");
  assert.equal(safeMediaUrl("http://example.com/a.jpg"), "");
  assert.equal(safeMediaUrl("//evil.example/a.jpg"), "");
  assert.equal(safeMediaUrl(42), "");
  assert.ok(safeMediaUrl("https://x.co/" + "a".repeat(1300)).length <= 1200 || safeMediaUrl("https://x.co/" + "a".repeat(1300)) === "");
});

test("sanitize: nothing saved or garbage = a complete copy of the defaults (with its corners, FAQ and gallery)", () => {
  for (const raw of [null, undefined, "x", 5, []]) {
    const c = sanitizeLifestyleHome(raw);
    assert.equal(c.corners.length, DEFAULT_LIFESTYLE_HOME.corners.length);
    assert.equal(c.faq.length, DEFAULT_LIFESTYLE_HOME.faq.length);
    assert.equal(c.gallery.length, DEFAULT_LIFESTYLE_HOME.gallery.length);
    assert.equal(c.pricing.houseFirstHalfHour, 180);
    assert.equal(c.pricing.houseHour, 250);
    assert.equal(c.pricing.comboHour, 300);
  }
  assert.deepEqual(parseLifestyleHome(undefined), sanitizeLifestyleHome(null));
  assert.deepEqual(parseLifestyleHome("not json"), sanitizeLifestyleHome(null));
  // the defaults themselves are never shared (mutating a result must not change them)
  const c = sanitizeLifestyleHome(null);
  c.corners[0].name = "שונה";
  c.faq[0].q = "שונה";
  assert.notEqual(DEFAULT_LIFESTYLE_HOME.corners[0].name, "שונה");
  assert.notEqual(DEFAULT_LIFESTYLE_HOME.faq[0].q, "שונה");
});

test("sanitize: hostile and oversized input is cleaned, limits are enforced", () => {
  const huge = "ש".repeat(5000);
  const c = sanitizeLifestyleHome({
    heroTitle: `<script>alert(1)</script>${huge}`,
    videoUrl: "javascript:alert(1)",
    videoPoster: "https://example.com/p.jpg",
    gallery: ["/lifestyle/photos/a.jpg", "javascript:alert(1)", "data:image/png;base64,AAAA", 7, "https://example.com/b.jpg"],
    corners: [
      { id: "a b/c<>", name: "פינה", photos: ["/lifestyle/photos/a.jpg", "javascript:x", "http://no.example/a.jpg"], visible: false },
      { name: "" },
      { id: "dup", name: "כפולה" },
      { id: "dup", name: "כפולה 2" },
      "junk",
      null,
    ],
    faq: [{ q: "שאלה", a: "תשובה" }, { q: "", a: "x" }, { q: "y" }, 3],
    pricing: { houseFirstHalfHour: "300", houseExtraHalfHour: -5, studioFirstHour: 1e9, maxHouseHalfHours: 999, maxStudioHalfHours: "abc" },
  });
  assert.ok(c.heroTitle.length <= 160);
  assert.equal(c.videoUrl, "");
  assert.equal(c.videoPoster, "https://example.com/p.jpg");
  assert.deepEqual(c.gallery, ["/lifestyle/photos/a.jpg", "https://example.com/b.jpg"]);
  assert.equal(c.corners.length, 3);
  assert.equal(c.corners[0].id, "abc");
  assert.equal(c.corners[0].visible, false);
  assert.deepEqual(c.corners[0].photos, ["/lifestyle/photos/a.jpg"]);
  assert.equal(new Set(c.corners.map((x) => x.id)).size, 3);
  assert.deepEqual(c.faq, [{ q: "שאלה", a: "תשובה" }]);
  assert.equal(c.pricing.houseFirstHalfHour, 300);
  assert.equal(c.pricing.houseExtraHalfHour, 0);
  assert.equal(c.pricing.studioFirstHour, 5000);
  assert.equal(c.pricing.maxHouseHalfHours, 24);
  assert.equal(c.pricing.maxStudioHalfHours, DEFAULT_LIFESTYLE_PRICING.maxStudioHalfHours);
});

test("sanitize: at most 12 corners, 24 photos per corner, 12 FAQ entries; an explicitly empty list stays empty", () => {
  const c = sanitizeLifestyleHome({
    corners: Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, name: `פינה ${i}`, photos: Array.from({ length: 50 }, (_, j) => `/lifestyle/photos/${j}.jpg`) })),
    faq: Array.from({ length: 30 }, (_, i) => ({ q: `ש${i}`, a: `ת${i}` })),
  });
  assert.equal(c.corners.length, 12);
  assert.equal(c.corners[0].photos.length, 24);
  assert.equal(c.faq.length, 12);
  const empty = sanitizeLifestyleHome({ corners: [], faq: [], gallery: [] });
  assert.equal(empty.corners.length, 0);
  assert.equal(empty.faq.length, 0);
  assert.equal(empty.gallery.length, 0);
});

test("sanitizePricing falls back to the defaults for junk", () => {
  assert.deepEqual(sanitizePricing(null), DEFAULT_LIFESTYLE_PRICING);
  assert.deepEqual(sanitizePricing("x"), DEFAULT_LIFESTYLE_PRICING);
});

test("the default content never promises availability and shows no new phone number", () => {
  const all = JSON.stringify(DEFAULT_LIFESTYLE_HOME);
  assert.ok(!/\b0\d{1,2}-?\d{7}\b/.test(all.replace(/054-8529277/g, "")), "only the studio phone may appear");
  assert.ok(DEFAULT_LIFESTYLE_HOME.corners.length >= 2);
  for (const corner of DEFAULT_LIFESTYLE_HOME.corners) {
    assert.ok(corner.photos.every((p) => p.startsWith("/lifestyle/photos/")), corner.name);
  }
});
