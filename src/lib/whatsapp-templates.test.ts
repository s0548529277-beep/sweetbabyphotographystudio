import test from "node:test";
import assert from "node:assert/strict";
import { WHATSAPP_TEMPLATES, findWhatsAppTemplate, templateDefaultParams, templateNameParam, templateSummary } from "./whatsapp-templates";

test("the three templates exist, Hebrew, name and id the same", () => {
  assert.deepEqual(WHATSAPP_TEMPLATES.map((t) => t.name), ["session_reminder", "session_confirmed", "session_feedback"]);
  for (const t of WHATSAPP_TEMPLATES) {
    assert.equal(t.language, "he");
    assert.equal(t.name, t.id);
    assert.equal(t.params.length, (t.body!.match(/\{\{\d+\}\}/g) ?? []).length);
  }
});

test("every param of the three templates is filled automatically", () => {
  for (const t of WHATSAPP_TEMPLATES) {
    const d = templateDefaultParams(t.name);
    for (const p of t.params) assert.ok(d[p.key] && d[p.key].length > 0, `${t.name}.${p.key}`);
  }
  const c = templateDefaultParams("session_confirmed");
  assert.match(c.when, /^\d{2}\/\d{2}\/\d{4} בשעה \d{2}:\d{2}$/);
  assert.match(c.code, /^\d{4}-\d{4}$/);
});

test("session_reminder is Hebrew with 4 variables, name and id are the same", () => {
  const t = findWhatsAppTemplate("session_reminder");
  assert.ok(t);
  assert.equal(t!.language, "he");
  assert.equal(t!.params.length, 4);
  assert.equal(t!.name, t!.id);
  assert.equal(findWhatsAppTemplate("nope"), undefined);
});

test("defaults: @today and @now resolve to Israel date / time, others pass through", () => {
  WHATSAPP_TEMPLATES.push({
    name: "tmp_test", id: "tmp_test", label: "x", language: "he",
    params: [
      { key: "d", label: "d", defaultValue: "@today" },
      { key: "t", label: "t", defaultValue: "@now" },
      { key: "n", label: "n", defaultValue: "לקוח" },
      { key: "e", label: "e" },
    ],
  });
  const out = templateDefaultParams("tmp_test");
  WHATSAPP_TEMPLATES.pop();
  assert.match(out.d, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.match(out.t, /^\d{2}:\d{2}$/);
  assert.equal(out.n, "לקוח");
  assert.equal(out.e, undefined);
  assert.deepEqual(templateDefaultParams("missing"), {});
});

test("summary renders the real message with the values", () => {
  const t = findWhatsAppTemplate("session_reminder")!;
  assert.equal(
    templateSummary(t, ["שרה", "מיכל סיבוני", "18/12/2026", "10:00"]),
    "שלום שרה, זוהי תזכורת לגבי הפגישה הקרובה שלך עם מיכל סיבוני ב-18/12/2026 בשעה 10:00. מצפים לראותכם!",
  );
});

test("summary falls back to label: value when the body is not known", () => {
  const t = { name: "x", id: "x", label: "ת", language: "he", params: [{ key: "a", label: "א ({{1}})" }] };
  assert.equal(templateSummary(t, ["1"]), "[ת] א: 1");
});

test("a known customer name replaces the default name; an unknown or placeholder name keeps the default", () => {
  assert.equal(templateDefaultParams("session_reminder").name, "לקוחה");
  assert.equal(templateDefaultParams("session_reminder", "אורית עשור").name, "אורית עשור");
  assert.equal(templateDefaultParams("session_feedback", "  דנה   לוי ").name, "דנה לוי");
  assert.equal(templateDefaultParams("session_confirmed", "WhatsApp Business").name, "לקוחה");
  assert.equal(templateDefaultParams("session_confirmed", "").name, "לקוחה");
  assert.equal(templateDefaultParams("session_confirmed", null).name, "לקוחה");
  // the other fields are not touched
  assert.equal(templateDefaultParams("session_reminder", "אורית").business, "סוויט בייבי");
  assert.equal(templateNameParam("nope", "אורית"), null);
  assert.equal(templateNameParam("session_reminder", "0523975659"), null);
});

test("a template that asks for a first name gets only the first word of the known name", () => {
  const t = findWhatsAppTemplate("session_feedback")!;
  const p = t.params.find((x) => x.key === "name")!;
  p.firstNameOnly = true;
  try {
    assert.equal(templateNameParam("session_feedback", "אורית עשור"), "אורית");
  } finally {
    delete p.firstNameOnly;
  }
  assert.equal(templateNameParam("session_feedback", "אורית עשור"), "אורית עשור");
});
