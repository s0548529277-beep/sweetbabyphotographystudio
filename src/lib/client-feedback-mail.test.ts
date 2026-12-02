import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStudioFeedbackMail, FEEDBACK_MAIL_TO } from "./client-feedback-mail.server";
import { ADDON_NONE, MISSING_NONE, type CleanFeedback } from "./client-feedback";
import { SITE_INQUIRY_SUBJECT } from "./site-inquiry";
import { classifySiteMail } from "./mail-labels";

// The mail Michal gets for every answer to the studio's /feedback quiz: Sweetbaby look, RTL, every answer, Hebrew date in
// letters only, all visitor text escaped, and it must never be mistaken for a customer inquiry by the draft assistant.

const WHEN = { date: "2026-12-02", time: "09:16" };

const base = (over: Partial<CleanFeedback> = {}): CleanFeedback => ({
  name: null,
  rating: null,
  liked: [],
  likedText: null,
  missing: [],
  missingText: null,
  addons: [],
  addonOther: null,
  price: null,
  priceTarget: null,
  found: null,
  foundOther: null,
  comment: null,
  consent: false,
  ...over,
});

test("recipient is Michal's mail", () => {
  assert.equal(FEEDBACK_MAIL_TO, "m0548529277@gmail.com");
});

test("full answer: name, stars, every answer, consent line and the studio shell", () => {
  const { subject, html } = buildStudioFeedbackMail(
    base({
      name: "רחל כהן",
      rating: 5,
      liked: ["האווירה"],
      likedText: "הכל היה מושלם",
      missing: ["חניה"],
      missingText: "עוד שעה",
      addons: ["צילום משפחתי"],
      addonOther: "מתנה קטנה",
      price: "fair",
      found: "other",
      foundOther: "חברה",
      comment: "תודה רבה!",
      consent: true,
    }),
    WHEN,
  );
  assert.equal(subject, "חוות דעת חדשה (סטודיו) · רחל כהן · 5/5");
  assert.match(html, /data-mail="studio"/, "studio shell (Sweetbaby look)");
  assert.match(html, /dir="rtl"/);
  for (const t of ["רחל כהן", "★★★★★", "האווירה", "הכל היה מושלם", "חניה", "עוד שעה", "צילום משפחתי", "מתנה קטנה", "חברה", "תודה רבה!"]) {
    assert.ok(html.includes(t), `missing: ${t}`);
  }
  assert.match(html, /הסכימה שתפרסמי/);
  assert.match(html, /sweetbabyphoto\.shop\/admin\/feedback/);
  assert.doesNotMatch(html, /feedback\?n=/, "no name tip when a name was given");
});

test("Hebrew date is in letters, never numerals with a year", () => {
  const { html } = buildStudioFeedbackMail(base({ rating: 4 }), WHEN);
  assert.match(html, /כ״ב בכסלו תשפ״ז/);
  assert.doesNotMatch(html, /5787/);
  assert.match(html, /יום רביעי/);
  assert.match(html, /09:16/);
});

test("no name: placeholder, subject without a name and the ?n= tip", () => {
  const { subject, html } = buildStudioFeedbackMail(base({ rating: 3 }), WHEN);
  assert.equal(subject, "חוות דעת חדשה (סטודיו) · ללא שם · 3/5");
  assert.match(html, /לא כתבה שם/);
  assert.match(html, /feedback\?n=/);
});

test("only answered questions get a row; no consent line when she did not agree", () => {
  const { html } = buildStudioFeedbackMail(base({ comment: "רק הערה" }), WHEN);
  assert.ok(html.includes("רק הערה"));
  assert.ok(!html.includes("הדירוג"));
  assert.ok(!html.includes("והמחיר?"));
  assert.ok(!html.includes("איך הגיעה"));
  assert.doesNotMatch(html, /הסכימה שתפרסמי/);
});

test("the 'nothing missing / no add-on' answers are shown, not dropped", () => {
  const { html } = buildStudioFeedbackMail(base({ missing: [MISSING_NONE], addons: [ADDON_NONE] }), WHEN);
  assert.ok(html.includes(MISSING_NONE));
  assert.ok(html.includes(ADDON_NONE));
});

test("price target is shown with the price answer", () => {
  const { html } = buildStudioFeedbackMail(base({ price: "less", priceTarget: "800 ש״ח" }), WHEN);
  assert.ok(html.includes("800 ש״ח"));
});

test("visitor text is HTML-escaped (name, comment, other fields, subject)", () => {
  const evil = `<img src=x onerror=alert(1)>`;
  const { subject, html } = buildStudioFeedbackMail(
    base({ name: evil, comment: evil, likedText: evil, missingText: evil, addonOther: evil, priceTarget: evil, price: "less", found: "other", foundOther: evil }),
    WHEN,
  );
  assert.ok(!html.includes("<img src=x"), "raw tag must not appear");
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(subject.length < 80, "subject keeps the name short");
});

test("the notice is never treated as a customer inquiry by the draft assistant or the mail labels", () => {
  const { subject } = buildStudioFeedbackMail(base({ name: "דנה", rating: 5 }), WHEN);
  assert.doesNotMatch(subject, SITE_INQUIRY_SUBJECT);
  assert.equal(classifySiteMail(subject), null);
});
