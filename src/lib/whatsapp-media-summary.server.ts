// Server-only: turns an incoming WhatsApp file into text (voice note -> transcript, photo / video / document -> short description)
// and saves it on the message row (`whatsapp_messages.media_summary`). Called when a message arrives (the mirror route) and, as a
// fallback, when the phone line or the admin tools read a message that has no text yet. The file itself stays on the row and on the
// admin screen; this only adds the text beside it. Pure rules live in whatsapp-media-summary.ts.

import { cleanSummary, needsMediaSummary, summaryKindOf, SUMMARY_SYSTEM, SUMMARY_USER } from "./whatsapp-media-summary";

export type MediaRow = {
  id: string;
  direction?: string | null;
  media_type?: string | null;
  media_url?: string | null;
  media_mime?: string | null;
  media_filename?: string | null;
  media_summary?: string | null;
};

const SUMMARY_TIMEOUT_MS = 25_000;
// Voice notes and video go to Gemini directly (the Lovable gateway cannot take audio/ogg or video), with two model ids tried in turn.
const MEDIA_DIRECT_TIMEOUT_MS = 45_000;

async function rememberSummaryFailure(db: any, kind: string, reason: string): Promise<void> {
  try {
    await db.from("app_settings").upsert(
      { key: "whatsapp_media_summary_last_error", value: JSON.stringify({ at: new Date().toISOString(), kind, reason: reason.slice(0, 1500) }) },
      { onConflict: "key" },
    );
  } catch (e) {
    console.error("[SWEETBABY] could not save the media summary failure", e);
  }
}

/** The text of one file, or null when it could not be read. Never throws. */
export async function summarizeMediaFile(
  row: Pick<MediaRow, "media_type" | "media_url" | "media_mime" | "media_filename">,
  opts?: { timeoutMs?: number; db?: any },
): Promise<string | null> {
  const plan = summaryKindOf(row.media_type, row.media_mime, row.media_filename);
  if (!plan || !row.media_url) return null;
  try {
    const { readBotFile } = await import("./whatsapp-bot-files.server");
    const { generateTextResilient, generateTextGeminiOnly } = await import("./ai-gateway.server");
    const read = await readBotFile(plan.readKind, { url: row.media_url, mime: row.media_mime, filename: row.media_filename ?? null });
    const request = {
      system: SUMMARY_SYSTEM[plan.kind],
      messages: [{ role: "user", content: [{ type: "text", text: SUMMARY_USER[plan.kind] }, ...read.parts] }] as any,
    };
    const direct = plan.kind === "audio" || plan.kind === "video";
    const { text } = direct
      ? await generateTextGeminiOnly(request, opts?.timeoutMs ?? MEDIA_DIRECT_TIMEOUT_MS)
      : await generateTextResilient(request, opts?.timeoutMs ?? SUMMARY_TIMEOUT_MS);
    return cleanSummary(text, plan.kind);
  } catch (e) {
    console.error("[SWEETBABY] media summary failed", e);
    if (opts?.db) await rememberSummaryFailure(opts.db, plan.kind, e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    return null;
  }
}

/**
 * The saved text of an incoming file, made now when it is missing. Returns what is on the row, or the new text, or null.
 * Only incoming rows with a file link are touched; saving never overwrites text that another call saved first.
 */
export async function ensureMediaSummary(db: any, row: MediaRow, opts?: { timeoutMs?: number }): Promise<string | null> {
  if (row.media_summary) return row.media_summary;
  if (!needsMediaSummary(row)) return null;
  const summary = await summarizeMediaFile(row, { timeoutMs: opts?.timeoutMs, db });
  if (!summary) return null;
  try {
    await db.from("whatsapp_messages").update({ media_summary: summary }).eq("id", row.id).is("media_summary", null);
  } catch (e) {
    console.error("[SWEETBABY] could not save the media summary", e);
  }
  return summary;
}

/** Same as ensureMediaSummary, loading the row by id first (used by the route that runs when a message arrives). */
export async function ensureMediaSummaryById(db: any, id: string, opts?: { timeoutMs?: number }): Promise<string | null> {
  const { data } = await db
    .from("whatsapp_messages")
    .select("id, direction, media_type, media_url, media_mime, media_filename, media_summary")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return ensureMediaSummary(db, data as MediaRow, opts);
}
