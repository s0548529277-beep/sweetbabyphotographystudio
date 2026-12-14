import { test } from "node:test";
import assert from "node:assert/strict";
import { alertTextFor, messagesToAnnounce, newestIncomingAt } from "./whatsapp-desktop-alert";
import type { IncomingAlertItem } from "./whatsapp-inbox";

const NOW = Date.parse("2026-12-14T12:00:00Z");
const at = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const item = (phone: string, name: string, minAgo: number, preview = "שלום"): IncomingAlertItem => ({
  phone,
  name,
  phoneLabel: phone,
  preview,
  at: at(minAgo),
});

test("nothing is announced the first time in a browser (seenAt null)", () => {
  assert.deepEqual(messagesToAnnounce([item("972501", "רות", 1)], null, NOW), []);
});

test("only messages newer than the last announced one, oldest first", () => {
  const list = [item("972501", "רות", 1), item("972502", "דנה", 3), item("972503", "נועה", 9)];
  const seen = NOW - 5 * 60_000;
  const out = messagesToAnnounce(list, seen, NOW);
  assert.deepEqual(out.map((i) => i.name), ["דנה", "רות"]);
});

test("an old message is never announced, even when it is newer than seenAt", () => {
  const list = [item("972501", "רות", 40)];
  assert.deepEqual(messagesToAnnounce(list, NOW - 3600_000, NOW), []);
});

test("at most three are announced, the newest ones", () => {
  const list = [1, 2, 3, 4, 5].map((m) => item(`97250${m}`, `לקוחה ${m}`, m));
  const out = messagesToAnnounce(list, NOW - 10 * 60_000, NOW, 60 * 60_000);
  assert.equal(out.length, 3);
  assert.equal(out[out.length - 1].name, "לקוחה 1");
});

test("newestIncomingAt picks the latest time or null", () => {
  assert.equal(newestIncomingAt([]), null);
  assert.equal(newestIncomingAt([item("1", "א", 5), item("2", "ב", 2)]), NOW - 2 * 60_000);
});

test("alert text: one message, many from one person, many people", () => {
  assert.equal(alertTextFor([]), null);
  const one = alertTextFor([item("972501", "רות", 1, "מתי אפשר?")]);
  assert.equal(one?.title, "💬 רות");
  assert.equal(one?.body, "מתי אפשר?");
  assert.equal(one?.tag, "wa-972501");
  const same = alertTextFor([item("972501", "רות", 2), item("972501", "רות", 1, "ועוד שאלה")]);
  assert.equal(same?.title, "💬 רות — 2 הודעות חדשות");
  assert.equal(same?.body, "ועוד שאלה");
  const many = alertTextFor([item("972501", "רות", 2), item("972502", "דנה", 1, "היי")]);
  assert.equal(many?.title, "💬 2 הודעות חדשות בוואטסאפ");
  assert.equal(many?.body, "דנה: היי");
  assert.equal(many?.tag, "wa-multi");
  assert.equal(many?.phone, "972502");
});
