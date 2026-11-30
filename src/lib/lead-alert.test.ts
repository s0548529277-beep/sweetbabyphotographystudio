import test from "node:test";
import assert from "node:assert/strict";
import { leadAlertHtml, leadAlertSubject, toScorable, LEAD_ALERT_LABEL, LEAD_ALERT_ROW_SOURCE } from "./lead-alert";
import { notifyNewLead, notifyNewWhatsAppContact, type AlertDeps } from "./lead-alert.server";
import { DEFAULT_WEIGHTS } from "./lead-score";

const startLead = { source: "start_form" as const, name: "רחל כהן", phone: "050-123-4567", email: "rachel@example.com", message: "הגיעה דרך: חברה" };
const waLead = { source: "whatsapp" as const, name: "דנה", phone: "972501234567", message: "היי, מתעניינת בצילומי ניו בורן" };

test("subject: plain without scoring, with the rating and score when scoring is on", () => {
  assert.equal(leadAlertSubject(startLead), `ליד חדש · ${LEAD_ALERT_LABEL.start_form} · רחל כהן`);
  assert.equal(leadAlertSubject(startLead, { score: 72, tier: "hot" }), `🔥 ליד חם (72) · ${LEAD_ALERT_LABEL.start_form} · רחל כהן`);
  assert.equal(leadAlertSubject(startLead, { score: 40, tier: "warm" }), `ליד פושר (40) · ${LEAD_ALERT_LABEL.start_form} · רחל כהן`);
  assert.equal(leadAlertSubject(waLead, { score: 10, tier: "cold" }), `ליד קר (10) · וואטסאפ · דנה`);
  // a lead with no rating (finished) falls back to the plain subject
  assert.equal(leadAlertSubject(waLead, { score: 0, tier: null }), "ליד חדש · וואטסאפ · דנה");
});

test("subject: falls back to the phone, then to a plain word, and never carries a line break", () => {
  assert.equal(leadAlertSubject({ source: "whatsapp", phone: "972501234567" }), "ליד חדש · וואטסאפ · 972501234567");
  assert.equal(leadAlertSubject({ source: "whatsapp" }), "ליד חדש · וואטסאפ · ללא שם");
  const s = leadAlertSubject({ source: "start_form", name: "שם\r\nBcc: x@evil.com" });
  assert.ok(!/[\r\n]/.test(s));
});

test("the body is right-to-left, lists what she gave, keeps hostile text out of the markup and has the right reply button", () => {
  const html = leadAlertHtml(startLead, { statusButtonsHtml: '<a href="https://x/y">שנה סטטוס</a>' });
  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes("רחל כהן") && html.includes("050-123-4567") && html.includes("rachel@example.com") && html.includes("הגיעה דרך: חברה"));
  assert.ok(html.includes("mailto:rachel@example.com"));
  assert.ok(html.includes("שנה סטטוס"));
  assert.ok(html.includes("לא נשלחה שום הודעה אוטומטית"));
  assert.ok(!html.includes("Hello") && !/style="[^"]*"\s+style=/.test(html), "no duplicated attributes");
  const wa = leadAlertHtml(waLead);
  assert.ok(wa.includes("/admin/whatsapp"));
  assert.ok(!wa.includes("mailto:"));
  const evil = leadAlertHtml({ source: "start_form", name: "<script>alert(1)</script>", email: "a@b.co", message: "<img src=x onerror=alert(1)>" });
  assert.ok(!evil.includes("<script>") && !evil.includes("<img src=x"));
});

test("the body shows the rating and why, only when a rating exists", () => {
  const html = leadAlertHtml(startLead, { score: { score: 72, tier: "hot", reasons: ["השאירה טלפון", "פנייה טרייה"] } });
  assert.ok(html.includes("חם") && html.includes("72") && html.includes("השאירה טלפון, פנייה טרייה"));
  assert.ok(!leadAlertHtml(startLead).includes("דירוג"));
});

test("toScorable: a brand-new open lead of the right source", () => {
  const now = new Date("2026-11-30T10:00:00Z");
  assert.deepEqual(toScorable(startLead, now), {
    status: "new",
    source: LEAD_ALERT_ROW_SOURCE.start_form,
    phone: startLead.phone,
    email: startLead.email,
    message: startLead.message,
    created_at: now.toISOString(),
  });
  assert.equal(toScorable(waLead).source, "whatsapp");
});

// ---- the sending logic, with every dependency faked: nothing is sent or read ----

type Sent = { to: string; subject: string; html: string; fromName: string };
function deps(opts: Record<string, boolean>, extra: Partial<AlertDeps> = {}) {
  const sent: Sent[] = [];
  const log = { weights: 0, buttons: 0, first: 0 };
  const d: Partial<AlertDeps> = {
    loadOptions: async () => opts,
    loadWeights: async () => (log.weights++, DEFAULT_WEIGHTS),
    statusButtons: async () => (log.buttons++, "<b>BTN</b>"),
    send: async (m) => (sent.push(m), true),
    isFirstWhatsAppMessage: async () => (log.first++, true),
    ...extra,
  };
  return { d, sent, log };
}

test("alert: nothing is sent, read or opened while lead_alert_all_sources is off (the default)", async () => {
  const { d, sent, log } = deps({});
  assert.equal(await notifyNewLead(startLead, d), "off");
  assert.equal(sent.length, 0);
  assert.equal(log.buttons, 0);
  assert.equal(log.weights, 0);
});

test("alert: sent once to the owner, without a rating while scoring is off", async () => {
  const { d, sent, log } = deps({ lead_alert_all_sources: true });
  assert.equal(await notifyNewLead(startLead, d), "sent");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "m0548529277@gmail.com");
  assert.equal(sent[0].subject, `ליד חדש · ${LEAD_ALERT_LABEL.start_form} · רחל כהן`);
  assert.ok(sent[0].html.includes("BTN"));
  assert.equal(log.weights, 0, "weights are not even read while scoring is off");
});

test("alert: with scoring on the rating and score are in the subject", async () => {
  const { d, sent } = deps({ lead_alert_all_sources: true, admin_lead_scoring: true });
  assert.equal(await notifyNewLead(startLead, d), "sent");
  // site_form 15 + phone 20 + email 10 + fresh 25 = 70 -> hot
  assert.equal(sent[0].subject, `🔥 ליד חם (70) · ${LEAD_ALERT_LABEL.start_form} · רחל כהן`);
  // custom weights are used
  const custom = deps({ lead_alert_all_sources: true, admin_lead_scoring: true }, { loadWeights: async () => ({ ...DEFAULT_WEIGHTS, hot_at: 90, warm_at: 80 }) });
  await notifyNewLead(startLead, custom.d);
  assert.ok(custom.sent[0].subject.startsWith("ליד קר (70)"));
});

test("alert: a failing weights read or a failing buttons helper never loses the mail", async () => {
  const a = deps({ lead_alert_all_sources: true, admin_lead_scoring: true }, { loadWeights: async () => { throw new Error("down"); } });
  assert.equal(await notifyNewLead(startLead, a.d), "sent");
  assert.ok(a.sent[0].subject.startsWith("ליד חדש"));
  const b = deps({ lead_alert_all_sources: true }, { statusButtons: async () => "" });
  assert.equal(await notifyNewLead(startLead, b.d), "sent");
  assert.ok(!b.sent[0].html.includes("BTN"));
});

test("alert: the owner and her husband testing a form get no mail; a lead with no contact details gets none", async () => {
  const o = deps({ lead_alert_all_sources: true });
  assert.equal(await notifyNewLead({ source: "start_form", name: "מיכל סיבוני", phone: "0548529277", email: "x@y.co" }, o.d), "owner_test");
  assert.equal(await notifyNewLead({ source: "whatsapp", name: "x", phone: "972583270184" }, o.d), "owner_test");
  assert.equal(await notifyNewLead({ source: "start_form", name: "x" }, o.d), "no_contact");
  assert.equal(o.sent.length, 0);
});

test("alert: a mail that cannot be sent is reported as failed and never throws", async () => {
  const a = deps({ lead_alert_all_sources: true }, { send: async () => false });
  assert.equal(await notifyNewLead(startLead, a.d), "failed");
  const b = deps({ lead_alert_all_sources: true }, { send: async () => { throw new Error("smtp"); } });
  assert.equal(await notifyNewLead(startLead, b.d), "failed");
  const c = deps({ lead_alert_all_sources: true }, { loadOptions: async () => { throw new Error("db"); } });
  assert.equal(await notifyNewLead(startLead, c.d), "failed");
});

test("WhatsApp: only the first message of a number mails the owner, and nothing is read while the option is off", async () => {
  const off = deps({});
  assert.equal(await notifyNewWhatsAppContact({ phone: "972501234567", contactName: "דנה", body: "היי" }, off.d), "off");
  assert.equal(off.log.first, 0, "the messages table is not touched while off");
  assert.equal(off.sent.length, 0);

  const first = deps({ lead_alert_all_sources: true });
  assert.equal(await notifyNewWhatsAppContact({ phone: "972501234567", contactName: "דנה", body: "היי, מתעניינת בצילומים" }, first.d), "sent");
  assert.equal(first.sent.length, 1);
  assert.ok(first.sent[0].subject.includes("וואטסאפ"));
  assert.ok(first.sent[0].html.includes("מתעניינת בצילומים"));

  const later = deps({ lead_alert_all_sources: true }, { isFirstWhatsAppMessage: async () => false });
  assert.equal(await notifyNewWhatsAppContact({ phone: "972501234567", contactName: "דנה", body: "עוד שאלה" }, later.d), "not_first");
  assert.equal(later.sent.length, 0);
});

test("WhatsApp: an error while checking 'first message' never turns into a mail", async () => {
  const broken = deps({ lead_alert_all_sources: true }, { isFirstWhatsAppMessage: async () => { throw new Error("db"); } });
  assert.equal(await notifyNewWhatsAppContact({ phone: "972501234567", contactName: null, body: "היי" }, broken.d), "failed");
  assert.equal(broken.sent.length, 0);
});
