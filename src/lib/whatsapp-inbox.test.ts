import test from "node:test";
import assert from "node:assert/strict";
import { previewOfMessage, senderKind, summarizeWhatsAppInbox, type WhatsAppSummaryRow } from "./whatsapp-inbox";

const NOW = Date.parse("2026-12-09T20:00:00Z");
const row = (o: Partial<WhatsAppSummaryRow>): WhatsAppSummaryRow => ({
  phone: "972501111111",
  contact_name: null,
  direction: "in",
  body: "היי",
  media_type: null,
  status: "received",
  created_at: "2026-12-09T19:00:00Z",
  ...o,
});

test("senderKind tells customer, bot, hand-over, admin and old rows apart", () => {
  assert.equal(senderKind({ direction: "out", sent_by: "admin_template" }), "admin");
  assert.equal(senderKind({ direction: "in" }), "customer");
  assert.equal(senderKind({ direction: "out", sent_by: "bot" }), "bot");
  assert.equal(senderKind({ direction: "out", sent_by: "bot_handoff" }), "bot_handoff");
  assert.equal(senderKind({ direction: "out", sent_by: "admin" }), "admin");
  assert.equal(senderKind({ direction: "out", sent_by: null }), "unknown");
});

test("previewOfMessage adds the first words of the saved transcript / description after the label", () => {
  assert.equal(previewOfMessage(row({ media_type: "audio", body: null, media_summary: "אפשר להקדים את הפגישה לעשר" })), "🎤 הקלטה · אפשר להקדים את הפגישה לעשר");
  assert.equal(previewOfMessage(row({ media_type: "image", body: "תראי", media_summary: "תינוק" })), "📷 תמונה · תראי");
  assert.ok(previewOfMessage(row({ media_type: "audio", body: null, media_summary: "מילה ".repeat(40) })).endsWith("…"));
});

test("previewOfMessage labels files and puts a robot before bot messages", () => {
  assert.equal(previewOfMessage(row({ media_type: "audio", body: null })), "🎤 הקלטה");
  assert.equal(previewOfMessage(row({ media_type: "document", media_filename: "חוזה.docx", body: null })), "📎 חוזה.docx");
  assert.equal(previewOfMessage(row({ media_type: "image", body: "מה דעתך?" })), "📷 תמונה · מה דעתך?");
  assert.equal(previewOfMessage(row({ direction: "out", sent_by: "bot", body: "שלום" })), "🤖 שלום");
});

test("summarize: waiting first, bot answered after, old conversations dropped, one item per phone", () => {
  const rows: WhatsAppSummaryRow[] = [
    row({ phone: "A", contact_name: "דנה", created_at: "2026-12-09T19:30:00Z" }),
    row({ phone: "A", direction: "out", sent_by: "bot", created_at: "2026-12-09T19:00:00Z" }),
    row({ phone: "B", direction: "out", sent_by: "bot", body: "אשמח לעזור", created_at: "2026-12-09T19:40:00Z" }),
    row({ phone: "C", direction: "out", sent_by: "admin", status: "failed", created_at: "2026-12-09T18:00:00Z" }),
    row({ phone: "D", created_at: "2026-12-01T10:00:00Z" }),
  ];
  const s = summarizeWhatsAppInbox(rows, NOW);
  assert.equal(s.waiting, 1);
  assert.equal(s.failed, 1);
  assert.deepEqual(s.items.map((i) => i.phone), ["A", "C", "B"]);
  assert.equal(s.items[0].name, "דנה");
  assert.equal(s.items[2].state, "bot");
});

test("summarize ignores delivery-status marker rows (phone = unknown)", () => {
  const rows: WhatsAppSummaryRow[] = [
    row({ phone: "unknown", direction: "out", body: null, status: "failed", created_at: "2026-12-09T19:50:00Z" }),
    row({ phone: "A", created_at: "2026-12-09T19:30:00Z" }),
  ];
  const s = summarizeWhatsAppInbox(rows, NOW);
  assert.deepEqual(s.items.map((i) => i.phone), ["A"]);
  assert.equal(s.failed, 0);
});

test("previewOfMessage does not put a second robot before a bot message that already starts with one", () => {
  assert.equal(previewOfMessage(row({ direction: "out", sent_by: "bot", body: "🤖 שלום" })), "🤖 שלום");
});

test("summarize shows the name next to the number: message name, saved name, or the number in local format", () => {
  const rows: WhatsAppSummaryRow[] = [
    row({ phone: "972523975659", contact_name: "WhatsApp Business", created_at: "2026-12-09T19:30:00Z" }),
    row({ phone: "972528071770", contact_name: null, created_at: "2026-12-09T19:20:00Z" }),
    row({ phone: "972553173954", contact_name: "רוגע לך", created_at: "2026-12-09T19:10:00Z" }),
  ];
  const names = new Map([["523975659", "אורית עשור"]]);
  const s = summarizeWhatsAppInbox(rows, NOW, 8, names);
  const by = (p: string) => s.items.find((i) => i.phone === p)!;
  assert.equal(by("972523975659").name, "אורית עשור");
  assert.equal(by("972523975659").hasName, true);
  assert.equal(by("972523975659").phoneLabel, "052-397-5659");
  assert.equal(by("972528071770").name, "052-807-1770");
  assert.equal(by("972528071770").hasName, false);
  assert.equal(by("972553173954").name, "רוגע לך");
});
