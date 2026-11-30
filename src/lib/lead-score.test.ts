import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WEIGHTS,
  LEAD_SCORE_WEIGHTS_KEY,
  WEIGHT_FIELDS,
  countTiers,
  fromFunnelLead,
  fromInquiryLead,
  isScorableStatus,
  parseWeights,
  sanitizeWeights,
  scoreLead,
  sortByHeat,
  type ScorableLead,
} from "./lead-score";
import { loadLeadScoreWeights, resetLeadScoreWeights, saveLeadScoreWeights } from "./lead-score.server";

const NOW = new Date("2026-11-30T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const lead = (over: Partial<ScorableLead> = {}): ScorableLead => ({ status: "new", source: "other", created_at: hoursAgo(100), ...over });

test("a fresh WhatsApp lead with a phone is hot, an old bare lead is cold", () => {
  const hot = scoreLead(lead({ source: "whatsapp", phone: "0501234567", created_at: hoursAgo(1) }), DEFAULT_WEIGHTS, NOW);
  assert.equal(hot.tier, "hot");
  assert.equal(hot.score, 20 + 20 + 25);
  assert.ok(hot.reasons.includes("כתבה בוואטסאפ") && hot.reasons.includes("השאירה טלפון") && hot.reasons.includes("פנייה טרייה"));
  const cold = scoreLead(lead({ source: "other", created_at: hoursAgo(24 * 20) }), DEFAULT_WEIGHTS, NOW);
  assert.equal(cold.tier, "cold");
  assert.equal(cold.score, 0); // 5 for the source, -20 for the age, never below 0
});

test("every source gets its own points, an unknown source follows the 'other' weight", () => {
  const pts = (source: string) => scoreLead(lead({ source }), DEFAULT_WEIGHTS, NOW).score;
  assert.equal(pts("funnel"), DEFAULT_WEIGHTS.source_funnel);
  assert.equal(pts("whatsapp"), DEFAULT_WEIGHTS.source_whatsapp);
  assert.equal(pts("phone"), DEFAULT_WEIGHTS.source_phone);
  assert.equal(pts("site_form"), DEFAULT_WEIGHTS.source_form);
  assert.equal(pts("photography_request"), DEFAULT_WEIGHTS.source_form);
  assert.equal(pts("shulamit"), DEFAULT_WEIGHTS.source_referral);
  assert.equal(pts("email"), DEFAULT_WEIGHTS.source_email);
  assert.equal(pts("something_new"), DEFAULT_WEIGHTS.source_other);
});

test("details add points: phone, e-mail, a clear topic, a detailed message, being in a conversation", () => {
  const base = lead({ source: "email" });
  const s0 = scoreLead(base, DEFAULT_WEIGHTS, NOW).score;
  assert.equal(scoreLead({ ...base, email: "a@b.co" }, DEFAULT_WEIGHTS, NOW).score - s0, DEFAULT_WEIGHTS.email);
  assert.equal(scoreLead({ ...base, topic: "newborn" }, DEFAULT_WEIGHTS, NOW).score - s0, DEFAULT_WEIGHTS.topic);
  assert.equal(scoreLead({ ...base, topic: "other" }, DEFAULT_WEIGHTS, NOW).score - s0, 0);
  assert.equal(scoreLead({ ...base, message: "קצר" }, DEFAULT_WEIGHTS, NOW).score - s0, 0);
  assert.equal(scoreLead({ ...base, message: "x".repeat(40) }, DEFAULT_WEIGHTS, NOW).score - s0, DEFAULT_WEIGHTS.detailed_message);
  assert.equal(scoreLead({ ...base, status: "in_talk" }, DEFAULT_WEIGHTS, NOW).score - s0, DEFAULT_WEIGHTS.engaged);
  assert.equal(scoreLead({ ...base, status: "follow_up" }, DEFAULT_WEIGHTS, NOW).score - s0, DEFAULT_WEIGHTS.engaged);
  assert.equal(scoreLead({ ...base, status: "replied" }, DEFAULT_WEIGHTS, NOW).score - s0, 0);
});

test("a finished lead gets no tier and no score", () => {
  for (const status of ["booked", "not_relevant", "handled"]) {
    assert.equal(isScorableStatus(status), false, status);
    assert.deepEqual(scoreLead(lead({ status, source: "whatsapp", phone: "050" }), DEFAULT_WEIGHTS, NOW), { score: 0, tier: null, reasons: [] });
  }
  for (const status of ["new", "replied", "in_talk", "follow_up"]) assert.equal(isScorableStatus(status), true, status);
});

test("age: fresh within a day, recent within three, old after two weeks", () => {
  const at = (h: number) => scoreLead(lead({ created_at: hoursAgo(h) }), DEFAULT_WEIGHTS, NOW).reasons;
  assert.ok(at(2).includes("פנייה טרייה"));
  assert.ok(at(30).includes("פנייה מהימים האחרונים"));
  assert.equal(at(24 * 7).length, 0);
  assert.ok(at(24 * 20).includes("הפנייה ישנה"));
  // a broken date does not crash and adds nothing
  assert.equal(scoreLead(lead({ created_at: "not a date" }), DEFAULT_WEIGHTS, NOW).score, DEFAULT_WEIGHTS.source_other);
});

test("the score stays between 0 and 100", () => {
  const big = { ...DEFAULT_WEIGHTS, source_whatsapp: 100, phone: 100, fresh_day: 100 };
  assert.equal(scoreLead(lead({ source: "whatsapp", phone: "050", created_at: hoursAgo(1) }), big, NOW).score, 100);
  const neg = { ...DEFAULT_WEIGHTS, source_other: -50 };
  assert.equal(scoreLead(lead(), neg, NOW).score, 0);
});

test("edited weights change the tier, and the thresholds are respected", () => {
  const l = lead({ source: "email", email: "a@b.co", created_at: hoursAgo(1) }); // 10 + 10 + 25 = 45 -> warm by default
  assert.equal(scoreLead(l, DEFAULT_WEIGHTS, NOW).tier, "warm");
  assert.equal(scoreLead(l, { ...DEFAULT_WEIGHTS, hot_at: 45 }, NOW).tier, "hot");
  assert.equal(scoreLead(l, { ...DEFAULT_WEIGHTS, hot_at: 90, warm_at: 50 }, NOW).tier, "cold");
  assert.equal(scoreLead(l, { ...DEFAULT_WEIGHTS, fresh_day: 0 }, NOW).score, 20);
});

test("funnel leads: the quiz 'hot' flag adds a bonus; the inquiry adapter uses the first contact time", () => {
  const f = fromFunnelLead({ status: "new", phone: "0501234567", email: null, is_hot: true, created_at: hoursAgo(2) });
  assert.equal(f.source, "funnel");
  const hotF = scoreLead(f, DEFAULT_WEIGHTS, NOW);
  assert.equal(hotF.score, 25 + 20 + 20 + 25);
  assert.equal(hotF.tier, "hot");
  assert.ok(hotF.reasons.includes("השאלון סימן אותה כחמה"));
  assert.equal(scoreLead(fromFunnelLead({ status: "handled", phone: "050", is_hot: true, created_at: hoursAgo(1) }), DEFAULT_WEIGHTS, NOW).tier, null);
  const inq = fromInquiryLead({ status: "new", source: "phone", first_contact_at: hoursAgo(1), created_at: hoursAgo(500), phone: "050" });
  assert.equal(inq.created_at, hoursAgo(1));
  assert.equal(scoreLead(inq, DEFAULT_WEIGHTS, NOW).tier, "hot");
});

test("sortByHeat: hot first, then warm, cold, finished; newer first inside a tier; the input is not changed", () => {
  const warm = lead({ source: "email", email: "a@b.co", created_at: hoursAgo(1) });
  const hot = lead({ source: "whatsapp", phone: "050", created_at: hoursAgo(2) });
  const cold = lead({ created_at: hoursAgo(24 * 30) });
  const done = lead({ status: "booked", source: "whatsapp", phone: "050", created_at: hoursAgo(1) });
  const input = [done, cold, warm, hot];
  const out = sortByHeat(input, DEFAULT_WEIGHTS, NOW);
  assert.deepEqual(out, [hot, warm, cold, done]);
  assert.deepEqual(input, [done, cold, warm, hot]);
  const hotNewer = { ...hot, created_at: hoursAgo(1) };
  assert.equal(sortByHeat([hot, hotNewer], DEFAULT_WEIGHTS, NOW)[0], hotNewer);
});

test("countTiers counts only open leads", () => {
  const leads = [
    lead({ source: "whatsapp", phone: "050", created_at: hoursAgo(1) }),
    lead({ source: "whatsapp", phone: "050", created_at: hoursAgo(2) }),
    lead({ source: "email", email: "a@b.co", created_at: hoursAgo(1) }),
    lead({ created_at: hoursAgo(24 * 30) }),
    lead({ status: "not_relevant" }),
  ];
  assert.deepEqual(countTiers(leads, DEFAULT_WEIGHTS, NOW), { hot: 2, warm: 1, cold: 1 });
});

test("sanitizeWeights keeps known numeric keys in range and falls back to defaults for everything else", () => {
  assert.deepEqual(sanitizeWeights(null), DEFAULT_WEIGHTS);
  assert.deepEqual(sanitizeWeights("x"), DEFAULT_WEIGHTS);
  const w = sanitizeWeights({ phone: "35", email: 12.6, stale: -999, fresh_day: 999, nope: 5, topic: "abc", source_other: NaN, funnel_hot: "" });
  assert.equal(w.phone, 35);
  assert.equal(w.email, 13);
  assert.equal(w.stale, -100);
  assert.equal(w.fresh_day, 100);
  assert.equal(w.topic, DEFAULT_WEIGHTS.topic);
  assert.equal(w.source_other, DEFAULT_WEIGHTS.source_other);
  assert.equal(w.funnel_hot, DEFAULT_WEIGHTS.funnel_hot);
  assert.ok(!("nope" in w));
  // "warm" can never be above "hot", the thresholds are never negative
  const t = sanitizeWeights({ hot_at: 40, warm_at: 70 });
  assert.equal(t.hot_at, 40);
  assert.equal(t.warm_at, 40);
  const z = sanitizeWeights({ hot_at: -5, warm_at: -5 });
  assert.equal(z.hot_at, 1);
  assert.equal(z.warm_at, 0);
});

test("parseWeights reads the stored JSON string and falls back to the defaults", () => {
  assert.equal(parseWeights(JSON.stringify({ phone: 7 })).phone, 7);
  assert.deepEqual(parseWeights("not json"), DEFAULT_WEIGHTS);
  assert.deepEqual(parseWeights(""), DEFAULT_WEIGHTS);
  assert.deepEqual(parseWeights(undefined), DEFAULT_WEIGHTS);
});

test("every weight has an editing field with a Hebrew label, and the defaults are sane", () => {
  const keys = Object.keys(DEFAULT_WEIGHTS).sort();
  assert.deepEqual(WEIGHT_FIELDS.map((f) => f.key).sort(), keys);
  for (const f of WEIGHT_FIELDS) assert.ok(f.label.trim() && f.hint.trim(), f.key);
  assert.ok(DEFAULT_WEIGHTS.warm_at < DEFAULT_WEIGHTS.hot_at);
});

// ---- the settings storage (fake client, nothing is written anywhere) ----

function fakeDb(initial: string | null = null) {
  const calls: { op: string; arg?: unknown }[] = [];
  let value = initial;
  return {
    calls,
    from: (table: string) => {
      assert.equal(table, "app_settings");
      return {
        select: () => ({ eq: (_c: string, key: string) => ({ maybeSingle: async () => (calls.push({ op: "read", arg: key }), { data: value === null ? null : { value } }) }) }),
        upsert: async (row: { key: string; value: string }) => (calls.push({ op: "upsert", arg: row }), (value = row.value), { error: null }),
        delete: () => ({ eq: async (_c: string, key: string) => (calls.push({ op: "delete", arg: key }), (value = null), { error: null }) }),
      };
    },
  };
}

test("weights storage: nothing saved = defaults, save cleans the input, reset deletes the row", async () => {
  const db = fakeDb();
  assert.deepEqual(await loadLeadScoreWeights(db), DEFAULT_WEIGHTS);
  const saved = await saveLeadScoreWeights({ phone: "33", bogus: 1 }, "admin-1", db);
  assert.equal(saved.phone, 33);
  const upsert = db.calls.find((c) => c.op === "upsert")!.arg as { key: string; value: string };
  assert.equal(upsert.key, LEAD_SCORE_WEIGHTS_KEY);
  assert.ok(!upsert.value.includes("bogus"));
  assert.equal((await loadLeadScoreWeights(db)).phone, 33);
  assert.deepEqual(await resetLeadScoreWeights(db), DEFAULT_WEIGHTS);
  assert.deepEqual(await loadLeadScoreWeights(db), DEFAULT_WEIGHTS);
});

test("weights storage: a failing read means the defaults (never a crash)", async () => {
  const broken = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { throw new Error("down"); } }) }) }) };
  assert.deepEqual(await loadLeadScoreWeights(broken), DEFAULT_WEIGHTS);
});
