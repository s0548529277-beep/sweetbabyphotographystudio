import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_OPTION_ITEMS,
  OPTION_GROUPS,
  applyCollagesOffToDraftRules,
  applyCollagesOffToPrompt,
  isOptionOn,
  parseOptions,
  sanitizeOptions,
} from "./site-options";
import { SYSTEM } from "./ai.functions";

const OFF_BY_DEFAULT = ["site_collages", "site_albums", "admin_photo_editor"];

test("collages, albums and the AI photo editor are off by default, everything else on", () => {
  for (const key of OFF_BY_DEFAULT) assert.equal(isOptionOn({}, key), false, key);
  for (const it of ALL_OPTION_ITEMS.filter((i) => !OFF_BY_DEFAULT.includes(i.key))) {
    assert.equal(isOptionOn({}, it.key), true, it.key);
  }
  for (const key of OFF_BY_DEFAULT) assert.equal(isOptionOn({ [key]: true }, key), true, key);
});

test("a saved value wins over the default, an unknown key is off", () => {
  assert.equal(isOptionOn({ site_collages: true }, "site_collages"), true);
  assert.equal(isOptionOn({ site_chatbot: false }, "site_chatbot"), false);
  assert.equal(isOptionOn({ nope: true }, "nope"), false);
  assert.equal(isOptionOn(null, "site_chatbot"), true);
});

test("option keys are unique and every item is complete", () => {
  const keys = ALL_OPTION_ITEMS.map((i) => i.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(OPTION_GROUPS.length > 0, true);
  for (const g of OPTION_GROUPS) {
    assert.ok(g.title && g.description && g.items.length > 0, g.id);
    for (const it of g.items) assert.ok(it.label && it.hint, it.key);
  }
});

test("sanitize keeps only known options with boolean values", () => {
  assert.deepEqual(sanitizeOptions({ site_collages: true, site_chatbot: "no", nope: false }), { site_collages: true });
  assert.deepEqual(sanitizeOptions(null), {});
  assert.deepEqual(sanitizeOptions("x"), {});
});

test("parse reads the stored JSON string and falls back to nothing saved", () => {
  assert.deepEqual(parseOptions(JSON.stringify({ site_chatbot: false })), { site_chatbot: false });
  assert.deepEqual(parseOptions("not json"), {});
  assert.deepEqual(parseOptions(""), {});
  assert.deepEqual(parseOptions(null), {});
});

test("with collages off the bot prompt no longer offers or links to the collage maker", () => {
  assert.ok(SYSTEM.includes("/collage-maker ליצירת קולאז׳ חינם"), "the real prompt mentions it today");
  assert.ok(SYSTEM.includes("- קולאז׳ים בחינם:"));
  const off = applyCollagesOffToPrompt(SYSTEM);
  assert.ok(!off.includes("/collage-maker ליצירת קולאז׳ חינם"));
  assert.ok(!off.includes("- קולאז׳ים בחינם:"));
  assert.ok(off.includes("אל תציעי קולאז׳ים"));
  // the rest of the site map is untouched
  assert.ok(off.includes("/studio-rental להשכרת הסטודיו"));
  assert.ok(off.includes("/contact ליצירת קשר"));
});

test("with collages off the draft assistant has no collage link and no collage button", () => {
  const rules = [
    '"cta": "gallery"|"photography"|"studio"|"booking"|"props"|"collage"|null',
    "- יוצר קולאז׳ים חינם: sweetbabyphoto.shop/collage-maker. קשר לסטודיו: 054-8529277.",
  ].join("\n");
  const off = applyCollagesOffToDraftRules(rules);
  assert.ok(!off.includes("collage"));
  assert.ok(off.includes("054-8529277"));
});
