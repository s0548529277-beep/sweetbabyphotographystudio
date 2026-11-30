import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ADDON_NONE,
  FEEDBACK_KEY_PREFIX,
  FEEDBACK_LIMITS,
  FEEDBACK_OPTION_KEY,
  LIKED_OPTIONS,
  MISSING_NONE,
  MISSING_OPTIONS,
  allowHit,
  cleanTags,
  cleanText,
  feedbackKey,
  isHoneypotHit,
  parseStored,
  percent,
  sortNewestFirst,
  summarizeFeedback,
  toStored,
  tooManyRecent,
  validateFeedbackInput,
  type StoredFeedback,
} from "./client-feedback";
import { ALL_OPTION_ITEMS, isOptionOn } from "./site-options";

function ok(raw: unknown) {
  const r = validateFeedbackInput(raw);
  assert.equal(r.ok, true, JSON.stringify(r));
  return (r as { ok: true; value: any }).value;
}

test("the option exists, is OFF by default and explains itself", () => {
  const item = ALL_OPTION_ITEMS.find((i) => i.key === FEEDBACK_OPTION_KEY);
  assert.ok(item);
  assert.equal(item!.defaultOn, false);
  assert.equal(isOptionOn({}, FEEDBACK_OPTION_KEY), false);
  assert.equal(isOptionOn({ [FEEDBACK_OPTION_KEY]: true }, FEEDBACK_OPTION_KEY), true);
  assert.ok(item!.explain && item!.explain.length > 0);
});

test("keys: one kv row per answer with the feedback: prefix", () => {
  assert.equal(feedbackKey("abc"), "feedback:abc");
  assert.equal(FEEDBACK_KEY_PREFIX, "feedback:");
});

test("cleanText trims, strips control characters, caps by characters and returns null for empty", () => {
  assert.equal(cleanText("  שלום  ", 10), "שלום");
  assert.equal(cleanText("a\u0000b\u0007c", 10), "abc");
  assert.equal(cleanText("   ", 10), null);
  assert.equal(cleanText(42, 10), null);
  assert.equal(cleanText("abcdef", 3), "abc");
  assert.equal(cleanText("a\n\n\n\n\nb", 20), "a\n\nb");
  // never cuts an emoji in the middle
  assert.equal(cleanText("😀😀😀", 2), "😀😀");
});

test("cleanTags keeps only known options, no duplicates, and the exclusive option stands alone", () => {
  assert.deepEqual(cleanTags(["x", LIKED_OPTIONS[0], LIKED_OPTIONS[0], 5], LIKED_OPTIONS), [LIKED_OPTIONS[0]]);
  assert.deepEqual(cleanTags("nope", LIKED_OPTIONS), []);
  assert.deepEqual(cleanTags([MISSING_OPTIONS[1], MISSING_NONE], MISSING_OPTIONS, MISSING_NONE), [MISSING_NONE]);
  assert.deepEqual(cleanTags([MISSING_OPTIONS[1], MISSING_OPTIONS[2]], MISSING_OPTIONS, MISSING_NONE), [MISSING_OPTIONS[1], MISSING_OPTIONS[2]]);
});

test("validate: every question is optional, but at least one answer is required", () => {
  assert.equal(validateFeedbackInput({}).ok, false);
  assert.equal(validateFeedbackInput({ name: "רחל", consent: true }).ok, false);
  assert.equal(validateFeedbackInput(null).ok, false);
  assert.equal(validateFeedbackInput("text").ok, false);
  assert.equal(validateFeedbackInput([1, 2]).ok, false);
  assert.equal(ok({ rating: 5 }).rating, 5);
  assert.equal(ok({ comment: "תודה" }).comment, "תודה");
});

test("validate: rating must be a whole number from 1 to 5, other values are dropped", () => {
  assert.equal(ok({ rating: 3, comment: "x" }).rating, 3);
  for (const bad of [0, 6, 2.5, "4", null, -1]) assert.equal(ok({ rating: bad, comment: "x" }).rating, null, String(bad));
});

test("validate: unknown options are dropped, the price target and 'other' texts only count with their answer", () => {
  const v = ok({
    rating: 4,
    liked: [LIKED_OPTIONS[1], "מוזר"],
    missing: [MISSING_NONE, MISSING_OPTIONS[1]],
    addons: [ADDON_NONE],
    price: "fair",
    priceTarget: "800",
    found: "friend",
    foundOther: "טקסט",
  });
  assert.deepEqual(v.liked, [LIKED_OPTIONS[1]]);
  assert.deepEqual(v.missing, [MISSING_NONE]);
  assert.deepEqual(v.addons, [ADDON_NONE]);
  assert.equal(v.priceTarget, null);
  assert.equal(v.foundOther, null);
  const w = ok({ price: "less", priceTarget: "800 ש״ח", found: "other", foundOther: "שלט" });
  assert.equal(w.priceTarget, "800 ש״ח");
  assert.equal(w.foundOther, "שלט");
  assert.equal(ok({ price: "bogus", rating: 5 }).price, null);
  assert.equal(ok({ found: "bogus", rating: 5 }).found, null);
});

test("validate: lengths are capped", () => {
  const v = ok({
    name: "ש".repeat(500),
    comment: "ת".repeat(5000),
    likedText: "ל".repeat(900),
    missingText: "ח".repeat(900),
    addonOther: "א".repeat(900),
  });
  assert.equal(Array.from(v.name).length, FEEDBACK_LIMITS.name);
  assert.equal(Array.from(v.comment).length, FEEDBACK_LIMITS.comment);
  assert.equal(Array.from(v.likedText).length, FEEDBACK_LIMITS.short);
  assert.equal(Array.from(v.missingText).length, FEEDBACK_LIMITS.short);
  assert.equal(Array.from(v.addonOther).length, FEEDBACK_LIMITS.short);
});

test("validate: a huge request is refused outright", () => {
  const big = { rating: 5, comment: "x", filler: "y".repeat(FEEDBACK_LIMITS.payloadChars + 10) };
  assert.equal(validateFeedbackInput(big).ok, false);
});

test("validate: consent only counts when she wrote words and ticked the box exactly", () => {
  assert.equal(ok({ rating: 5, comment: "מקסים", consent: true }).consent, true);
  assert.equal(ok({ rating: 5, likedText: "האווירה", consent: true }).consent, true);
  assert.equal(ok({ rating: 5, consent: true }).consent, false);
  assert.equal(ok({ rating: 5, comment: "מקסים", consent: "true" }).consent, false);
  assert.equal(ok({ rating: 5, comment: "מקסים" }).consent, false);
});

test("honeypot: a filled hidden field is a bot, an empty or missing one is not", () => {
  assert.equal(isHoneypotHit({ website: "http://spam" }), true);
  assert.equal(isHoneypotHit({ website: "   " }), false);
  assert.equal(isHoneypotHit({ website: "" }), false);
  assert.equal(isHoneypotHit({ rating: 5 }), false);
  assert.equal(isHoneypotHit(null), false);
});

test("stored round trip: toStored then parseStored gives the same answer, not yet approved", () => {
  const clean = ok({ name: "דנה", rating: 5, comment: "תודה", consent: true, liked: [LIKED_OPTIONS[0]] });
  const id = "11111111-2222-3333-4444-555555555555";
  const stored = toStored(clean, id, "2026-11-30T10:00:00.000Z");
  assert.equal(stored.approved, false);
  const back = parseStored(feedbackKey(id), JSON.stringify(stored));
  assert.ok(back);
  assert.deepEqual(back, stored);
});

test("parseStored skips anything unreadable or from another key", () => {
  assert.equal(parseStored("other:1", "{}"), null);
  assert.equal(parseStored("feedback:1", null), null);
  assert.equal(parseStored("feedback:1", "not json"), null);
  assert.equal(parseStored("feedback:1", JSON.stringify({ rating: 5 })), null); // no createdAt
  assert.equal(parseStored("feedback:1", JSON.stringify({ createdAt: "garbage" })), null);
  const row = parseStored("feedback:1", JSON.stringify({ createdAt: "2026-11-30T10:00:00Z", rating: 9, liked: ["a", 5], approved: "yes" }));
  assert.ok(row);
  assert.equal(row!.rating, null);
  assert.deepEqual(row!.liked, ["a"]);
  assert.equal(row!.approved, false);
  assert.equal(row!.id, "1");
});

test("sortNewestFirst orders by creation time without changing the input", () => {
  const mk = (id: string, createdAt: string) => toStored(ok({ rating: 5 }), id, createdAt);
  const list = [mk("a", "2026-11-01T10:00:00Z"), mk("c", "2026-11-03T10:00:00Z"), mk("b", "2026-11-02T10:00:00Z")];
  assert.deepEqual(sortNewestFirst(list).map((r) => r.id), ["c", "b", "a"]);
  assert.deepEqual(list.map((r) => r.id), ["a", "c", "b"]);
});

test("allowHit: at most N per minute per address, then free again, other addresses unaffected", () => {
  const hits = new Map<string, number[]>();
  const t0 = 1_000_000;
  assert.equal(allowHit(hits, "1.1.1.1", t0), true);
  assert.equal(allowHit(hits, "1.1.1.1", t0 + 1000), true);
  assert.equal(allowHit(hits, "1.1.1.1", t0 + 2000), true);
  assert.equal(allowHit(hits, "1.1.1.1", t0 + 3000), false);
  assert.equal(allowHit(hits, "2.2.2.2", t0 + 3000), true);
  assert.equal(allowHit(hits, "1.1.1.1", t0 + 61_000), true);
});

test("tooManyRecent: the global brake counts only answers inside the window", () => {
  const now = Date.parse("2026-11-30T12:00:00Z");
  const fresh = Array.from({ length: 10 }, (_, i) => new Date(now - i * 1000).toISOString());
  assert.equal(tooManyRecent(fresh, now), true);
  assert.equal(tooManyRecent(fresh.slice(0, 9), now), false);
  const old = Array.from({ length: 10 }, () => new Date(now - 60 * 60_000).toISOString());
  assert.equal(tooManyRecent(old, now), false);
  assert.equal(tooManyRecent(["garbage"], now), false);
});

function row(over: Partial<StoredFeedback> & { id: string }): StoredFeedback {
  return { ...toStored(ok({ rating: 5 }), over.id, "2026-11-30T10:00:00Z"), ...over };
}

test("summarize: average, bars, answered counts and consent / approved totals", () => {
  const rows: StoredFeedback[] = [
    row({ id: "1", rating: 5, liked: [LIKED_OPTIONS[0], LIKED_OPTIONS[1]], price: "fair", found: "friend", consent: true, approved: true }),
    row({ id: "2", rating: 4, liked: [LIKED_OPTIONS[0]], missing: [MISSING_NONE], price: "less", priceTarget: "800", found: "google", consent: true }),
    row({ id: "3", rating: null, comment: "הערה", addons: ["אלבום מעוצב"] }),
  ];
  const s = summarizeFeedback(rows);
  assert.equal(s.total, 3);
  assert.equal(s.rated, 2);
  assert.equal(s.average, 4.5);
  assert.equal(s.ratings.find((b) => b.label.endsWith("(5)"))!.n, 1);
  assert.equal(s.ratings.find((b) => b.label.endsWith("(4)"))!.n, 1);
  assert.equal(s.ratings.find((b) => b.label.endsWith("(1)"))!.n, 0);
  assert.equal(s.liked.answered, 2);
  assert.equal(s.liked.bars[0]!.label, LIKED_OPTIONS[0]);
  assert.equal(s.liked.bars[0]!.n, 2);
  assert.equal(s.missing.answered, 1);
  assert.equal(s.addons.answered, 1);
  assert.equal(s.price.answered, 2);
  assert.equal(s.found.answered, 2);
  assert.deepEqual(s.priceTargets, ["800"]);
  assert.equal(s.consentCount, 2);
  assert.equal(s.approvedCount, 1);
});

test("summarize: no answers at all does not divide by zero", () => {
  const s = summarizeFeedback([]);
  assert.equal(s.total, 0);
  assert.equal(s.average, null);
  assert.equal(percent(0, 0), 0);
  assert.equal(percent(1, 3), 33);
  assert.equal(percent(3, 3), 100);
});
