// "A WhatsApp message nobody answered for an hour": which conversations need the owner's mail, and the mail's text.
// Pure (no I/O) so the rules are tested in whatsapp-unanswered.test.ts; the job that reads the messages, sends the mail and
// remembers what was already reported is whatsapp-unanswered.server.ts (called by the 15-minute scheduler route).
//
// Rules (owner, 2026-12-09: "send a mail about a WhatsApp message that was not answered after an hour"):
//  - a conversation is "unanswered" when its NEWEST message is from the customer (nobody — not the bot, not Michal — wrote after it);
//    an outgoing message that FAILED to send (status "failed") does not count as writing after her;
//  - it is reported once its newest customer message is at least 1 hour old, and no older than 3 days (older ones are not chased);
//  - each customer message is reported at most once (the id of that newest message is remembered), a new message after
//    a reply starts a new hour;
//  - reactions and stickers are acknowledgements, not questions: they never count as a message that needs an answer.
import { previewOfMessage } from "./whatsapp-inbox";

export const UNANSWERED_AFTER_MS = 60 * 60 * 1000;
export const UNANSWERED_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export type UnansweredRow = {
  id: string;
  phone: string;
  contact_name: string | null;
  direction: string;
  body: string | null;
  media_type: string | null;
  media_filename?: string | null;
  media_mime?: string | null;
  sent_by?: string | null;
  /** delivery status of an outgoing message ("failed" = Meta refused it, so the customer never got an answer) */
  status?: string | null;
  created_at: string;
};

export type UnansweredItem = {
  /** id of the customer's newest message: what is remembered so it is reported only once */
  messageId: string;
  phone: string;
  name: string;
  preview: string;
  at: string;
  waitedMinutes: number;
};

const ACK_BODY = /^תגובה:/;

/** A reaction ("תגובה: 👍") or a bare sticker needs no answer. */
export function isAcknowledgement(row: Pick<UnansweredRow, "body" | "media_type" | "media_mime">): boolean {
  if (row.media_type === "image" && row.media_mime === "image/webp" && !row.body) return true;
  return !row.media_type && ACK_BODY.test((row.body ?? "").trim());
}

/**
 * `rows` newest first (one query result). Returns the conversations to report now, longest-waiting first.
 * `alreadyReported` = ids of customer messages that were reported before.
 */
export function findUnanswered(rows: UnansweredRow[], alreadyReported: ReadonlySet<string>, now = Date.now()): UnansweredItem[] {
  const seen = new Set<string>();
  const out: UnansweredItem[] = [];
  for (const r of rows) {
    if (seen.has(r.phone)) continue;
    // an outgoing message that FAILED (Meta refused it, e.g. 131031) never reached the customer: it is not an answer,
    // so it is skipped (the phone is not marked as seen) and the customer's message before it still counts as waiting
    if (r.direction === "out" && r.status === "failed") continue;
    seen.add(r.phone);
    if (r.direction !== "in") continue; // somebody answered after the customer
    if (isAcknowledgement(r)) continue;
    const age = now - new Date(r.created_at).getTime();
    if (!isFinite(age) || age < UNANSWERED_AFTER_MS || age > UNANSWERED_MAX_AGE_MS) continue;
    if (alreadyReported.has(r.id)) continue;
    out.push({
      messageId: r.id,
      phone: r.phone,
      name: (r.contact_name ?? "").trim() || r.phone,
      preview: previewOfMessage({ ...r, direction: "in" }),
      at: r.created_at,
      waitedMinutes: Math.round(age / 60000),
    });
  }
  return out.sort((a, b) => b.waitedMinutes - a.waitedMinutes);
}

/** 75 -> "שעה ורבע", 190 -> "3 שעות", 2900 -> "יומיים". Short Hebrew wording for the mail. */
export function waitedHe(minutes: number): string {
  if (minutes < 60) return `${minutes} דקות`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 48) return `${Math.floor(hours / 24)} ימים`;
  if (hours >= 24) return "יום";
  if (hours === 1) return minutes - 60 >= 45 ? "כמעט שעתיים" : minutes - 60 >= 10 ? "שעה ו־" + (minutes - 60) + " דקות" : "שעה";
  return `${hours} שעות`;
}

export function unansweredSubject(items: UnansweredItem[]): string {
  return items.length === 1
    ? `💬 וואטסאפ שלא נענה — ${items[0].name}`
    : `💬 ${items.length} הודעות וואטסאפ שלא נענו`;
}
