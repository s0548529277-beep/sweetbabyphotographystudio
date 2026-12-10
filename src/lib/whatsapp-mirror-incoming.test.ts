import { describe, expect, test } from "bun:test";
import { DEFAULT_BUSINESS_PHONE } from "./whatsapp-numbers";
import {
  ADMIN_SILENCE_MS,
  MIRROR_MAX_AGE_MS,
  claimKey,
  cleanBody,
  decideMirrorAnswer,
  isDuplicateKeyError,
  isMainLine,
  summarizeOutRows,
  typeOfRow,
  type MirrorFacts,
  type MirrorRow,
} from "./whatsapp-mirror-incoming";

const NOW = new Date("2026-12-10T10:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

const row = (over: Partial<MirrorRow> = {}): MirrorRow => ({
  id: "row-1",
  direction: "in",
  phone: "972501234567",
  body: "היי, כמה עולה הסטודיו?",
  media_type: null,
  media_url: null,
  media_mime: null,
  media_filename: null,
  wa_message_id: "wamid.1",
  business_phone: DEFAULT_BUSINESS_PHONE,
  contact_name: "דנה",
  created_at: ago(60_000),
  ...over,
});
const facts = (over: Partial<MirrorFacts> = {}): MirrorFacts => ({ outRows: [], botOptionOn: true, alreadyHandled: false, now: NOW, ...over });

describe("typeOfRow (read back from the stored columns)", () => {
  test("plain text", () => expect(typeOfRow(row())).toBe("text"));
  test("media types come from media_type", () => {
    expect(typeOfRow(row({ body: null, media_type: "audio", media_url: "https://x/a.ogg", media_mime: "audio/ogg" }))).toBe("audio");
    expect(typeOfRow(row({ body: "מה דעתך?", media_type: "image", media_url: "https://x/a.jpg", media_mime: "image/jpeg" }))).toBe("image");
    expect(typeOfRow(row({ body: null, media_type: "document", media_url: "https://x/a.pdf", media_mime: "application/pdf" }))).toBe("document");
    expect(typeOfRow(row({ body: null, media_type: "video", media_url: "https://x/a.mp4", media_mime: "video/mp4" }))).toBe("video");
  });
  test("a webp image with no caption is a sticker, a webp with a caption is a photo", () => {
    expect(typeOfRow(row({ body: null, media_type: "image", media_url: "https://x/s.webp", media_mime: "image/webp" }))).toBe("sticker");
    expect(typeOfRow(row({ body: "תראי", media_type: "image", media_url: "https://x/s.webp", media_mime: "image/webp" }))).toBe("image");
  });
  test("the fixed texts of the webhook", () => {
    expect(typeOfRow(row({ body: "תגובה: 👍" }))).toBe("reaction");
    expect(typeOfRow(row({ body: "📍 מיקום: הסטודיו\nhttps://www.google.com/maps?q=1,2" }))).toBe("location");
    expect(typeOfRow(row({ body: "👤 דנה כהן — 0501234567" }))).toBe("contacts");
    expect(typeOfRow(row({ body: "⚠️ הלקוחה שלחה הודעה שוואטסאפ לא מעבירה לאתר" }))).toBe("unsupported");
  });
  test("cleanBody drops the failure line the webhook appends", () => {
    expect(cleanBody("כיתוב\n⚠️ הקובץ גדול מדי (a.pdf)")).toBe("כיתוב");
    expect(cleanBody(null)).toBe("");
  });
});

describe("isMainLine", () => {
  test("only 053, in any format", () => {
    expect(isMainLine(DEFAULT_BUSINESS_PHONE)).toBe(true);
    expect(isMainLine("+972 53-418-1051")).toBe(true);
    expect(isMainLine("972548529277")).toBe(false);
    expect(isMainLine(null)).toBe(false);
    expect(isMainLine("")).toBe(false);
  });
});

describe("decideMirrorAnswer", () => {
  test("a fresh incoming text on the 053 line is answered", () => {
    expect(decideMirrorAnswer(row(), facts())).toEqual({ answer: true, type: "text" });
  });
  test("no row", () => expect(decideMirrorAnswer(null, facts())).toEqual({ answer: false, reason: "not_found" }));
  test("an outgoing row is not answered", () => {
    expect(decideMirrorAnswer(row({ direction: "out" }), facts())).toMatchObject({ answer: false, reason: "not_incoming" });
  });
  test("the 'unknown' phone of a status marker and an empty phone", () => {
    expect(decideMirrorAnswer(row({ phone: "unknown" }), facts())).toMatchObject({ reason: "unknown_phone" });
    expect(decideMirrorAnswer(row({ phone: "" }), facts())).toMatchObject({ reason: "unknown_phone" });
    expect(decideMirrorAnswer(row({ phone: null }), facts())).toMatchObject({ reason: "unknown_phone" });
  });
  test("another business number, or none, is never answered", () => {
    expect(decideMirrorAnswer(row({ business_phone: "972548529277" }), facts())).toMatchObject({ answer: false, reason: "other_number" });
    expect(decideMirrorAnswer(row({ business_phone: null }), facts())).toMatchObject({ answer: false, reason: "other_number" });
  });
  test("older than 10 minutes", () => {
    expect(decideMirrorAnswer(row({ created_at: ago(MIRROR_MAX_AGE_MS + 1000) }), facts())).toMatchObject({ reason: "too_old" });
    expect(decideMirrorAnswer(row({ created_at: ago(MIRROR_MAX_AGE_MS - 1000) }), facts())).toMatchObject({ answer: true });
    expect(decideMirrorAnswer(row({ created_at: "garbage" }), facts())).toMatchObject({ reason: "too_old" });
    expect(decideMirrorAnswer(row({ created_at: null }), facts())).toMatchObject({ reason: "too_old" });
  });
  test("a claim from an earlier call", () => {
    expect(decideMirrorAnswer(row(), facts({ alreadyHandled: true }))).toMatchObject({ reason: "already_handled" });
  });
  test("an outgoing message after it means it was answered", () => {
    const out = [{ created_at: ago(30_000), status: "sent", sent_by: "bot" }];
    expect(decideMirrorAnswer(row(), facts({ outRows: out }))).toMatchObject({ reason: "answered_already" });
  });
  test("an outgoing message BEFORE it, or a FAILED reply after it, does not block", () => {
    expect(decideMirrorAnswer(row(), facts({ outRows: [{ created_at: ago(5 * 60_000), status: "sent", sent_by: "bot" }] }))).toMatchObject({ answer: true });
    expect(decideMirrorAnswer(row(), facts({ outRows: [{ created_at: ago(30_000), status: "failed", sent_by: "bot" }] }))).toMatchObject({ answer: true });
  });
  test("Michal wrote in the last 24 hours (admin, or a handoff): silent", () => {
    const before = ago(3 * 60 * 60 * 1000);
    expect(decideMirrorAnswer(row(), facts({ outRows: [{ created_at: before, status: "sent", sent_by: "admin" }] }))).toMatchObject({ reason: "silenced_by_admin" });
    expect(decideMirrorAnswer(row(), facts({ outRows: [{ created_at: before, status: "sent", sent_by: "bot_handoff" }] }))).toMatchObject({ reason: "silenced_by_admin" });
  });
  test("an admin message older than 24 hours, a template and a bot message do not silence", () => {
    expect(decideMirrorAnswer(row(), facts({ outRows: [{ created_at: ago(ADMIN_SILENCE_MS + 60_000), status: "sent", sent_by: "admin" }] }))).toMatchObject({ answer: true });
    expect(decideMirrorAnswer(row(), facts({ outRows: [{ created_at: ago(3 * 60 * 60 * 1000), status: "sent", sent_by: "admin_template" }] }))).toMatchObject({ answer: true });
    expect(decideMirrorAnswer(row(), facts({ outRows: [{ created_at: ago(3 * 60 * 60 * 1000), status: "sent", sent_by: "bot" }] }))).toMatchObject({ answer: true });
  });
  test("the option 'whatsapp_bot' is off", () => {
    expect(decideMirrorAnswer(row(), facts({ botOptionOn: false }))).toMatchObject({ reason: "bot_off" });
  });
  test("reactions, stickers, unsupported notes and empty text get nothing", () => {
    expect(decideMirrorAnswer(row({ body: "תגובה: ❤️" }), facts())).toMatchObject({ reason: "no_reply_needed", type: "reaction" });
    expect(decideMirrorAnswer(row({ body: null, media_type: "image", media_url: "https://x/s.webp", media_mime: "image/webp" }), facts())).toMatchObject({ reason: "no_reply_needed", type: "sticker" });
    expect(decideMirrorAnswer(row({ body: "⚠️ משהו" }), facts())).toMatchObject({ reason: "no_reply_needed", type: "unsupported" });
    expect(decideMirrorAnswer(row({ body: "  " }), facts())).toMatchObject({ reason: "no_reply_needed" });
  });
  test("a voice note, a photo with a caption, a location and a contact are answered with their type", () => {
    expect(decideMirrorAnswer(row({ body: null, media_type: "audio", media_url: "https://x/a.ogg", media_mime: "audio/ogg" }), facts())).toEqual({ answer: true, type: "audio" });
    expect(decideMirrorAnswer(row({ body: "מה זה?", media_type: "image", media_url: "https://x/a.jpg", media_mime: "image/jpeg" }), facts())).toEqual({ answer: true, type: "image" });
    expect(decideMirrorAnswer(row({ body: "📍 מיקום: x" }), facts())).toEqual({ answer: true, type: "location" });
    expect(decideMirrorAnswer(row({ body: "👤 דנה — 050" }), facts())).toEqual({ answer: true, type: "contacts" });
  });
});

describe("summarizeOutRows", () => {
  test("empty list", () => expect(summarizeOutRows(row(), [], NOW)).toEqual({ laterOut: false, adminSilenced: false }));
  test("rows with an invalid time are ignored", () => {
    expect(summarizeOutRows(row(), [{ created_at: "x", sent_by: "admin" }], NOW)).toEqual({ laterOut: false, adminSilenced: false });
  });
});

describe("claims", () => {
  test("claim key and duplicate-key errors", () => {
    expect(claimKey("abc")).toBe("whatsapp_mirror_claim:abc");
    expect(isDuplicateKeyError({ code: "23505" })).toBe(true);
    expect(isDuplicateKeyError({ message: 'duplicate key value violates unique constraint "app_settings_pkey"' })).toBe(true);
    expect(isDuplicateKeyError({ message: "boom" })).toBe(false);
    expect(isDuplicateKeyError(null)).toBe(false);
  });
});
