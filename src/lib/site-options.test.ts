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
import { assertOptionOn, OptionOffError, OPTION_OFF_MESSAGE } from "./site-options.server";
import { isOptionSoon } from "./site-options";

const OFF_BY_DEFAULT = ["site_collages", "site_albums", "admin_photo_editor", "site_feedback", "site_accessibility_statement", "site_regulations", "site_testimonials"];
// Added by the lead-scoring / alerts package: both ship OFF. ("call_recording" is "soon": see the tests at the end of this file.)
OFF_BY_DEFAULT.push("admin_lead_scoring", "lead_alert_all_sources");
// Added by the status designer / printable catalog package: both ship OFF.
OFF_BY_DEFAULT.push("admin_status_designer", "admin_catalog");
// Added by the temporary lost-phone package (2026-12-16): both ship OFF and are switched on live in the database after publishing.
OFF_BY_DEFAULT.push("voice_lost_phone_notice", "voice_call_alert_mail");

test("collages, albums and the AI photo editor are off by default, everything else on", () => {
  for (const key of OFF_BY_DEFAULT) assert.equal(isOptionOn({}, key), false, key);
  for (const it of ALL_OPTION_ITEMS.filter((i) => !OFF_BY_DEFAULT.includes(i.key) && i.status !== "soon")) {
    assert.equal(isOptionOn({}, it.key), true, it.key);
  }
  for (const key of OFF_BY_DEFAULT) assert.equal(isOptionOn({ [key]: true }, key), true, key);
});

// Options added in the 2026-11-30 parity pass: they all cover something that runs today, so every one of them ships ON
// (shipping a switch must never change the live site) and every one carries a "what is this" explanation.
const PARITY_OPTIONS = [
  "site_photo_retouch",
  "site_sleep_consultant",
  "site_inspiration",
  "site_analytics",
  "whatsapp_bot",
  "admin_funnels",
  "admin_quotes",
  "admin_analytics",
];

test("the parity options exist, ship ON and explain themselves", () => {
  for (const key of PARITY_OPTIONS) {
    const item = ALL_OPTION_ITEMS.find((i) => i.key === key);
    assert.ok(item, `${key} is in the catalog`);
    assert.equal(item!.defaultOn, true, `${key} must default to ON`);
    assert.equal(isOptionOn({}, key), true, key);
    assert.ok(item!.explain && item!.explain.length > 0 && item!.explain.every((l) => l.trim().length > 0), `${key} needs an explain text`);
    assert.ok(!OFF_BY_DEFAULT.includes(key), key);
  }
});

test("switching a parity option off is read back as off, and only that one", () => {
  const saved = sanitizeOptions({ whatsapp_bot: false });
  assert.equal(isOptionOn(saved, "whatsapp_bot"), false);
  assert.equal(isOptionOn(saved, "site_analytics"), true);
  assert.equal(isOptionOn(saved, "site_chatbot"), true);
});

test("option groups have unique ids and no option is listed twice", () => {
  const ids = OPTION_GROUPS.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length);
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

// ---- "soon" options, server-side enforcement, mail panel switch, lead scoring / alert switches ----

/** A fake Supabase client that answers the app_settings read of loadSiteOptions. */
function fakeSettingsDb(value: string | null, fail = false) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (fail) throw new Error("db down");
            return { data: value === null ? null : { value } };
          },
        }),
      }),
    }),
  };
}

test("call_recording is a \"soon\" option: listed, greyed, never on, never saved", () => {
  const item = ALL_OPTION_ITEMS.find((i) => i.key === "call_recording");
  assert.ok(item, "call_recording is in the catalog");
  assert.equal(item!.status, "soon");
  assert.equal(item!.defaultOn, false);
  assert.equal(isOptionSoon("call_recording"), true);
  assert.equal(isOptionSoon("site_chatbot"), false);
  assert.equal(isOptionSoon("not_a_key"), false);
  assert.ok(item!.label.includes("הקלטת שיחות"));
  assert.ok(item!.explain && item!.explain.some((l) => l.includes("בפיתוח")), "the explain text says it is in development");
  // even a saved "true" (hand-edited settings) cannot turn it on, and it is dropped when cleaning the saved value
  assert.equal(isOptionOn({}, "call_recording"), false);
  assert.equal(isOptionOn({ call_recording: true }, "call_recording"), false);
  assert.deepEqual(sanitizeOptions({ call_recording: true, site_chatbot: false }), { site_chatbot: false });
  assert.deepEqual(parseOptions(JSON.stringify({ call_recording: true })), {});
});

test("every \"soon\" option is off by default and says so honestly; the options that run today are not marked soon", () => {
  const soon = ALL_OPTION_ITEMS.filter((i) => i.status === "soon");
  assert.ok(soon.some((i) => i.key === "call_recording"));
  for (const i of soon) assert.equal(i.defaultOn, false, i.key);
  for (const key of ["site_chatbot", "whatsapp_bot", "admin_mail_panel", "site_analytics", "admin_club"]) {
    assert.equal(isOptionSoon(key), false, key);
  }
});

test("the mail panel switch exists, ships ON (it runs today) and explains itself", () => {
  const item = ALL_OPTION_ITEMS.find((i) => i.key === "admin_mail_panel");
  assert.ok(item);
  assert.equal(item!.defaultOn, true);
  assert.equal(isOptionOn({}, "admin_mail_panel"), true);
  assert.equal(isOptionOn({ admin_mail_panel: false }, "admin_mail_panel"), false);
  assert.ok(item!.explain && item!.explain.length >= 2 && item!.explain.every((l) => l.trim().length > 0));
});

test("the ready-made WhatsApp buttons switch exists, ships ON, sits with the WhatsApp options and explains itself", () => {
  const item = ALL_OPTION_ITEMS.find((i) => i.key === "whatsapp_quick_buttons");
  assert.ok(item);
  assert.equal(item!.defaultOn, true);
  assert.equal(isOptionOn({}, "whatsapp_quick_buttons"), true);
  assert.equal(isOptionOn({ whatsapp_quick_buttons: false }, "whatsapp_quick_buttons"), false);
  assert.ok(item!.explain && item!.explain.length >= 2 && item!.explain.every((l) => l.trim().length > 0));
  assert.ok(!OFF_BY_DEFAULT.includes("whatsapp_quick_buttons"));
});

test("the lead scoring and lead alert switches exist, ship OFF and explain themselves", () => {
  for (const key of ["admin_lead_scoring", "lead_alert_all_sources"]) {
    const item = ALL_OPTION_ITEMS.find((i) => i.key === key);
    assert.ok(item, key);
    assert.equal(item!.defaultOn, false, key);
    assert.equal(isOptionOn({}, key), false, key);
    assert.equal(isOptionOn({ [key]: true }, key), true, key);
    assert.ok(item!.explain && item!.explain.length > 0, key);
  }
});

test("assertOptionOn refuses while an option is off (the default for the off-by-default features)", async () => {
  // nothing saved: the AI photo editor defaults to OFF
  await assert.rejects(() => assertOptionOn("admin_photo_editor", fakeSettingsDb(null)), OptionOffError);
  // saved as off
  await assert.rejects(() => assertOptionOn("admin_photo_editor", fakeSettingsDb(JSON.stringify({ admin_photo_editor: false }))), OptionOffError);
  // the error carries the key and a calm Hebrew message
  try {
    await assertOptionOn("admin_lead_scoring", fakeSettingsDb(null));
    assert.fail("should have refused");
  } catch (e) {
    assert.ok(e instanceof OptionOffError);
    assert.equal((e as OptionOffError).optionKey, "admin_lead_scoring");
    assert.equal((e as Error).message, OPTION_OFF_MESSAGE);
    assert.ok(OPTION_OFF_MESSAGE.includes("כבויה"));
  }
});

test("assertOptionOn lets the call through when the option was switched on", async () => {
  await assert.doesNotReject(() => assertOptionOn("admin_photo_editor", fakeSettingsDb(JSON.stringify({ admin_photo_editor: true }))));
  // an option that is ON by default passes with nothing saved
  await assert.doesNotReject(() => assertOptionOn("site_chatbot", fakeSettingsDb(null)));
});

test("assertOptionOn: an unreadable setting falls back to the default, so an off-by-default feature stays refused", async () => {
  await assert.rejects(() => assertOptionOn("admin_photo_editor", fakeSettingsDb(null, true)), OptionOffError);
  await assert.rejects(() => assertOptionOn("admin_photo_editor", fakeSettingsDb("not json")), OptionOffError);
});

test("assertOptionOn: a \"soon\" option and an unknown key are always refused, even with a hand-edited saved value", async () => {
  await assert.rejects(() => assertOptionOn("call_recording", fakeSettingsDb(JSON.stringify({ call_recording: true }))), OptionOffError);
  await assert.rejects(() => assertOptionOn("no_such_option", fakeSettingsDb(JSON.stringify({ no_such_option: true }))), OptionOffError);
});
