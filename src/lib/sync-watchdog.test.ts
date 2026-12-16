import test from "node:test";
import assert from "node:assert/strict";
import { renderSyncAlertHtml, syncAlertSubject, type SyncFailureRow } from "./sync-watchdog";

const row = (over: Partial<SyncFailureRow> = {}): SyncFailureRow => ({ id: 1, order_id: "979851dd-aaaa-bbbb-cccc-000000000000", op: "upsert", attempts: 3, last_error: "HTTP 500", created_at: "2026-12-16T18:00:00Z", ...over });

test("subject names the direction and the number of orders", () => {
  assert.match(syncAlertSubject([row()], "studio_to_photographer"), /הזמנת ניו בורן לא הועברה לאתר הצלמת/);
  assert.match(syncAlertSubject([row(), row({ id: 2 })], "photographer_to_studio"), /2 הזמנות ניו בורן לא הועברו לאתר הסטודיו/);
});

test("mail is RTL, shows the short id, the tries and the reason, and escapes the error text", () => {
  const html = renderSyncAlertHtml([row({ last_error: "<script>x</script>" }), row({ id: 2, op: "delete", last_error: null })], "photographer_to_studio", () => "ט״ז בטבת");
  assert.match(html, /dir="rtl"/);
  assert.match(html, /979851dd/);
  assert.match(html, /אחרי 3 ניסיונות/);
  assert.match(html, /אתר הסטודיו/);
  assert.match(html, /מחיקה של הזמנה/);
  assert.doesNotMatch(html, /<script>/);
});
