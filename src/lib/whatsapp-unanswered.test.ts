import { describe, expect, test } from "bun:test";
import { findUnanswered, isAcknowledgement, unansweredSubject, waitedHe, type UnansweredRow } from "./whatsapp-unanswered";

const NOW = Date.parse("2026-12-09T20:00:00Z");
const mins = (m: number) => new Date(NOW - m * 60000).toISOString();
const row = (o: Partial<UnansweredRow>): UnansweredRow => ({
  id: "m1",
  phone: "972501111111",
  contact_name: "דנה",
  direction: "in",
  body: "מתי אפשר להזמין?",
  media_type: null,
  created_at: mins(90),
  ...o,
});

describe("findUnanswered", () => {
  test("a customer message waiting 90 minutes is reported", () => {
    const r = findUnanswered([row({})], new Set(), NOW);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ messageId: "m1", name: "דנה", waitedMinutes: 90, preview: "מתי אפשר להזמין?" });
  });
  test("under an hour is not reported yet, over 3 days is dropped", () => {
    expect(findUnanswered([row({ created_at: mins(59) })], new Set(), NOW)).toHaveLength(0);
    expect(findUnanswered([row({ created_at: mins(60) })], new Set(), NOW)).toHaveLength(1);
    expect(findUnanswered([row({ created_at: mins(3 * 24 * 60 + 5) })], new Set(), NOW)).toHaveLength(0);
  });
  test("answered by the bot or by Michal after the customer: not reported", () => {
    const rows = [
      row({ id: "o1", direction: "out", sent_by: "bot", created_at: mins(80) }),
      row({ id: "m1", created_at: mins(90) }),
    ];
    expect(findUnanswered(rows, new Set(), NOW)).toHaveLength(0);
  });
  test("a reply that FAILED to send is not an answer: the customer still waits", () => {
    const rows = [
      row({ id: "o1", direction: "out", sent_by: "bot", status: "failed", created_at: mins(80) }),
      row({ id: "m1", created_at: mins(90) }),
    ];
    const r = findUnanswered(rows, new Set(), NOW);
    expect(r).toHaveLength(1);
    // the wait is counted from HER message, not from the failed reply
    expect(r[0]).toMatchObject({ messageId: "m1", waitedMinutes: 90 });
  });
  test("several failed replies in a row are all skipped", () => {
    const rows = [
      row({ id: "o2", direction: "out", status: "failed", created_at: mins(61) }),
      row({ id: "o1", direction: "out", status: "failed", created_at: mins(75) }),
      row({ id: "m1", created_at: mins(90) }),
    ];
    expect(findUnanswered(rows, new Set(), NOW).map((i) => i.messageId)).toEqual(["m1"]);
  });
  test("a failed reply does not hide an earlier SUCCESSFUL answer", () => {
    const rows = [
      row({ id: "o2", direction: "out", status: "failed", created_at: mins(70) }),
      row({ id: "o1", direction: "out", status: "sent", sent_by: "admin", created_at: mins(80) }),
      row({ id: "m1", created_at: mins(90) }),
    ];
    expect(findUnanswered(rows, new Set(), NOW)).toHaveLength(0);
  });
  test("delivered, read, sent and unknown statuses all count as answers", () => {
    for (const status of ["sent", "delivered", "read", null, undefined]) {
      const rows = [row({ id: "o1", direction: "out", status, created_at: mins(80) }), row({ id: "m1", created_at: mins(90) })];
      expect(findUnanswered(rows, new Set(), NOW)).toHaveLength(0);
    }
  });
  test("a failed reply on one phone does not touch another phone; a failed reply with no customer message reports nothing", () => {
    const rows = [
      row({ id: "of", phone: "A", direction: "out", status: "failed", created_at: mins(100) }),
      row({ id: "b1", phone: "B", created_at: mins(120) }),
    ];
    expect(findUnanswered(rows, new Set(), NOW).map((i) => i.phone)).toEqual(["B"]);
  });
  test("a failed reply on top of a customer REACTION still reports nothing", () => {
    const rows = [
      row({ id: "o1", direction: "out", status: "failed", created_at: mins(80) }),
      row({ id: "m1", body: "תגובה: 👍", created_at: mins(90) }),
    ];
    expect(findUnanswered(rows, new Set(), NOW)).toHaveLength(0);
  });
  test("each customer message is reported once", () => {
    expect(findUnanswered([row({})], new Set(["m1"]), NOW)).toHaveLength(0);
    // a NEW message after an answer is a new case
    const rows = [row({ id: "m2", created_at: mins(70) }), row({ id: "o1", direction: "out", created_at: mins(100) }), row({ id: "m1", created_at: mins(120) })];
    expect(findUnanswered(rows, new Set(["m1"]), NOW).map((i) => i.messageId)).toEqual(["m2"]);
  });
  test("a reaction or a sticker needs no answer", () => {
    expect(isAcknowledgement({ body: "תגובה: 👍", media_type: null, media_mime: null })).toBe(true);
    expect(isAcknowledgement({ body: null, media_type: "image", media_mime: "image/webp" })).toBe(true);
    expect(isAcknowledgement({ body: "תמונה", media_type: "image", media_mime: "image/jpeg" })).toBe(false);
    expect(findUnanswered([row({ body: "תגובה: 👍" })], new Set(), NOW)).toHaveLength(0);
  });
  test("one item per phone, longest waiting first, files get a label", () => {
    const rows = [
      row({ id: "a", phone: "A", created_at: mins(100), body: null, media_type: "audio" }),
      row({ id: "b", phone: "B", created_at: mins(300) }),
      row({ id: "a0", phone: "A", created_at: mins(400) }),
    ];
    const r = findUnanswered(rows, new Set(), NOW);
    expect(r.map((i) => i.phone)).toEqual(["B", "A"]);
    expect(r[1].preview).toBe("🎤 הקלטה");
  });
});

describe("wording", () => {
  test("waitedHe", () => {
    expect(waitedHe(40)).toBe("40 דקות");
    expect(waitedHe(60)).toBe("שעה");
    expect(waitedHe(75)).toBe("שעה ו־15 דקות");
    expect(waitedHe(190)).toBe("3 שעות");
    expect(waitedHe(1500)).toBe("יום");
    expect(waitedHe(3000)).toBe("2 ימים");
  });
  test("subject", () => {
    const one = findUnanswered([row({})], new Set(), NOW);
    expect(unansweredSubject(one)).toBe("💬 וואטסאפ שלא נענה — דנה");
    expect(unansweredSubject([...one, ...one])).toBe("💬 2 הודעות וואטסאפ שלא נענו");
  });
});
