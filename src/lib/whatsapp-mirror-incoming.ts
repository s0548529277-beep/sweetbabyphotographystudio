// The studio answers WhatsApp for BOTH sites (2026-12-10). The 053 line's webhook points to the photographer project, so an
// incoming message reaches the studio only as a database row, mirrored by `apply_remote_whatsapp_message` (migration 0057).
// A pg_net hook calls /api/whatsapp-mirror-incoming for it, and the studio bot answers from here.
//
// This module is the pure decision "should the bot answer this row, and what kind of message is it?" — no I/O, so every
// rule is tested. The route (src/routes/api.whatsapp-mirror-incoming.ts) only reads the facts from the database, asks
// `decideMirrorAnswer` and carries the decision out.
import { DEFAULT_BUSINESS_PHONE } from "./whatsapp-numbers";

/** A message older than this is never answered (a late retry must not wake up an old conversation). */
export const MIRROR_MAX_AGE_MS = 10 * 60 * 1000;
/** After Michal (or a handoff to her) wrote in the conversation the bot stays silent this long — same rule as the photographer's bot had. */
export const ADMIN_SILENCE_MS = 24 * 60 * 60 * 1000;

export type MirrorRow = {
  id: string;
  direction: string | null;
  phone: string | null;
  body: string | null;
  media_type: string | null;
  media_url: string | null;
  media_mime: string | null;
  media_filename: string | null;
  media_summary?: string | null;
  wa_message_id: string | null;
  business_phone: string | null;
  contact_name: string | null;
  created_at: string | null;
};

/** An outgoing row of the same phone (only what the decision needs). */
export type MirrorOutRow = { created_at: string | null; status?: string | null; sent_by?: string | null };

export type MirrorType =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "document"
  | "sticker"
  | "location"
  | "contacts"
  | "reaction"
  | "unsupported";

export type MirrorSkipReason =
  | "not_found"
  | "not_incoming"
  | "unknown_phone"
  | "other_number"
  | "too_old"
  | "already_handled"
  | "answered_already"
  | "silenced_by_admin"
  | "bot_off"
  | "no_reply_needed";

export type MirrorDecision = { answer: true; type: MirrorType } | { answer: false; reason: MirrorSkipReason; type?: MirrorType };

export type MirrorFacts = {
  /** Newest-first or any order: the outgoing rows of this phone from the last 24 hours. */
  outRows: MirrorOutRow[];
  /** Option `whatsapp_bot` of the options center. */
  botOptionOn: boolean;
  /** This row already has a claim (an earlier call took it). */
  alreadyHandled: boolean;
  now: Date;
};

function lastDigits(s: string | null | undefined, n = 9): string {
  return String(s ?? "").replace(/\D/g, "").slice(-n);
}

/** True only for the 053 line (the studio's connection). A row with no business number counts as "other" — the studio has no connection to it. */
export function isMainLine(businessPhone: string | null | undefined): boolean {
  const d = lastDigits(businessPhone);
  return d !== "" && d === lastDigits(DEFAULT_BUSINESS_PHONE);
}

/** The row's own text without the "⚠️ …" failure line the webhook appends when a file could not be stored. */
export function cleanBody(body: string | null | undefined): string {
  return String(body ?? "").replace(/\n?⚠️[\s\S]*$/, "").trim();
}

/**
 * What kind of message a stored incoming row is. The webhook does not store Meta's message type, so it is read back from
 * the stored columns and the fixed texts the webhook writes (see api/public/whatsapp/webhook.ts).
 */
export function typeOfRow(row: Pick<MirrorRow, "body" | "media_type" | "media_url" | "media_mime">): MirrorType {
  const body = String(row.body ?? "");
  if (row.media_url && row.media_type) {
    const t = String(row.media_type).toLowerCase();
    // Stickers arrive as webp images with no caption; a photo from the camera is never webp.
    if (t === "image" && /webp/i.test(row.media_mime ?? "") && !body.trim()) return "sticker";
    if (t === "image" || t === "video" || t === "audio" || t === "document") return t;
  }
  const trimmed = body.trimStart();
  // The failure / unsupported note (a file that could not be kept, or Meta's "unsupported"): nothing to answer.
  if (trimmed.startsWith("⚠️")) return "unsupported";
  if (trimmed.startsWith("תגובה:")) return "reaction";
  if (trimmed.startsWith("📍 מיקום")) return "location";
  if (trimmed.startsWith("👤 ")) return "contacts";
  return "text";
}

/** Types the bot never replies to (acknowledgements and content nobody can see). */
const SILENT_TYPES: MirrorType[] = ["sticker", "reaction", "unsupported"];

/** Facts about the outgoing side: has anything been sent after this row, and did Michal write in the last 24 hours. */
export function summarizeOutRows(
  row: Pick<MirrorRow, "created_at">,
  outRows: MirrorOutRow[],
  now: Date,
): { laterOut: boolean; adminSilenced: boolean } {
  const rowAt = Date.parse(row.created_at ?? "");
  let laterOut = false;
  let adminSilenced = false;
  for (const o of outRows) {
    const at = Date.parse(o.created_at ?? "");
    if (!Number.isFinite(at)) continue;
    // A reply that FAILED to send is not an answer (the customer got nothing), so it does not block a new attempt.
    if (Number.isFinite(rowAt) && at > rowAt && o.status !== "failed") laterOut = true;
    const sentBy = o.sent_by ?? "";
    // "admin_template" (a template sent from the admin screen) deliberately does NOT silence the bot; neither does "bot".
    if ((sentBy === "admin" || sentBy === "bot_handoff") && now.getTime() - at < ADMIN_SILENCE_MS) adminSilenced = true;
  }
  return { laterOut, adminSilenced };
}

export function decideMirrorAnswer(row: MirrorRow | null, facts: MirrorFacts): MirrorDecision {
  if (!row) return { answer: false, reason: "not_found" };
  if (row.direction !== "in") return { answer: false, reason: "not_incoming" };
  const phone = String(row.phone ?? "").trim();
  if (!phone || phone.toLowerCase() === "unknown" || !/\d/.test(phone)) return { answer: false, reason: "unknown_phone" };
  const type = typeOfRow(row);
  if (!isMainLine(row.business_phone)) return { answer: false, reason: "other_number", type };
  const age = facts.now.getTime() - Date.parse(row.created_at ?? "");
  if (!Number.isFinite(age) || age > MIRROR_MAX_AGE_MS) return { answer: false, reason: "too_old", type };
  if (facts.alreadyHandled) return { answer: false, reason: "already_handled", type };
  const { laterOut, adminSilenced } = summarizeOutRows(row, facts.outRows, facts.now);
  if (laterOut) return { answer: false, reason: "answered_already", type };
  if (adminSilenced) return { answer: false, reason: "silenced_by_admin", type };
  if (!facts.botOptionOn) return { answer: false, reason: "bot_off", type };
  if (SILENT_TYPES.includes(type)) return { answer: false, reason: "no_reply_needed", type };
  if (type === "text" && !cleanBody(row.body)) return { answer: false, reason: "no_reply_needed", type };
  return { answer: true, type };
}

/** app_settings key of the one-time claim for a message (an INSERT of an existing key fails, which makes the claim atomic). */
export const CLAIM_PREFIX = "whatsapp_mirror_claim:";
export const claimKey = (id: string) => `${CLAIM_PREFIX}${id}`;
/** Claim rows older than this are removed on later calls. */
export const CLAIM_KEEP_MS = 2 * 24 * 60 * 60 * 1000;

export function isDuplicateKeyError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { code?: string; message?: string };
  return e.code === "23505" || /duplicate key|unique constraint/i.test(String(e.message ?? ""));
}
