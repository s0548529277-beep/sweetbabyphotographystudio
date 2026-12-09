// What the WhatsApp bot does with an incoming message that is not plain text.
// Pure (no I/O) so it can be tested: the webhook and `whatsapp-bot.server.ts`
// only carry out the plan returned here.
//
// Rules (owner, 2026-11-19: "the bot should answer everything"):
//  - a photo / video / file WITH a caption: the caption is a real question, so
//    it goes to the normal AI reply (marked as "attached a photo");
//  - a voice note, or a photo / video / file with no caption, a location and a
//    contact card: a short FIXED reply (no AI, so it can never promise a time,
//    a price or availability) saying what the bot can and cannot open;
//  - a reaction (emoji on a message) and a sticker are acknowledgements, not
//    questions: no reply and no owner mail.
//
// 2026-12-09: with the option `whatsapp_bot_reads_files` ON (`readFiles`) the bot
// also OPENS the file when it is a readable kind and small enough (images, PDF,
// voice notes, short videos, Word / Excel / PowerPoint, text files): the plan is
// then `read`, carrying the old plan as `fallback` for when reading fails. Files
// it cannot read (zip, too large, HEIC), locations and contact cards keep the
// fixed replies above; reactions and stickers stay silent. With the option off
// (or no file details) the result is exactly the old one.
import { ARRIVAL_ADDRESS, STUDIO_WAZE_URL } from "./arrival";
import { decideBotFileRead, type ReadableBotFileKind } from "./whatsapp-bot-files";
import { incomingTypeLabel } from "./whatsapp-errors";

export type LegacyNonTextPlan =
  | { kind: "none" }
  | { kind: "ai"; text: string }
  | { kind: "fixed"; reply: string; historyNote: string };

export type ReadNonTextPlan = {
  kind: "read";
  fileKind: ReadableBotFileKind;
  /** The customer's own words that came with the file (null when there were none). */
  caption: string | null;
  /** What the bot does if the file cannot be read after all (download / extraction / AI failure). */
  fallback: LegacyNonTextPlan;
};

export type NonTextPlan = LegacyNonTextPlan | ReadNonTextPlan;

export type NonTextPlanOptions = {
  /** Option `whatsapp_bot_reads_files`. Off or missing = the old behaviour, exactly. */
  readFiles?: boolean;
  /** The stored media of this message (the webhook has already saved it). */
  file?: { mime: string | null | undefined; filename?: string | null; size?: number | null } | null;
};

/**
 * Types the owner should still be mailed about (the bot cannot open the content itself).
 * "unsupported" has its own, differently worded mail (the bot sends no reply to it): see whatsapp-unsupported.ts.
 */
export function shouldAlertOwner(type: string): boolean {
  return type !== "reaction" && type !== "sticker" && type !== "text" && type !== "unsupported";
}

const VIRTUAL = "אני העוזרת הווירטואלית של הסטודיו";

const READABLE_TYPES = ["image", "video", "document", "audio"];

export function planNonTextReply(type: string, caption: string | null | undefined, opts: NonTextPlanOptions = {}): NonTextPlan {
  const legacy = planLegacy(type, caption);
  if (!opts.readFiles || !opts.file || !READABLE_TYPES.includes(type)) return legacy;
  const decision = decideBotFileRead({ mime: opts.file.mime, filename: opts.file.filename, size: opts.file.size });
  if (!decision.read) return legacy;
  const cap = (caption ?? "").trim();
  // The file name stored as the caption of a document is not something the customer wrote.
  const realCaption = !cap || (type === "document" && /\.[a-z0-9]{2,5}$/i.test(cap)) ? null : cap;
  return { kind: "read", fileKind: decision.kind, caption: realCaption, fallback: legacy };
}

function planLegacy(type: string, caption: string | null | undefined): LegacyNonTextPlan {
  const cap = (caption ?? "").trim();
  const label = incomingTypeLabel(type);

  if ((type === "image" || type === "video" || type === "document") && cap) {
    // The file name of a document is stored as its caption when it has none —
    // that is not a question, so it must not reach the AI.
    if (type === "document" && /\.[a-z0-9]{2,5}$/i.test(cap)) {
      return fixedForFile(type, label);
    }
    return { kind: "ai", text: `[הלקוחה צירפה ${label}] ${cap}` };
  }

  switch (type) {
    case "audio":
      return {
        kind: "fixed",
        historyNote: "[הלקוחה שלחה הקלטה קולית]",
        reply: `קיבלתי את ההקלטה 💗 ${VIRTUAL} ואני לא יכולה להאזין להקלטות. אפשר לכתוב לי כאן במילים במה לעזור, ובינתיים העברתי את ההקלטה למיכל והיא תחזור אלייך.`,
      };
    case "image":
    case "video":
    case "document":
      return fixedForFile(type, label);
    case "location":
      return {
        kind: "fixed",
        historyNote: "[הלקוחה שלחה מיקום]",
        reply: `קיבלתי את המיקום 💗 הסטודיו נמצא ב${ARRIVAL_ADDRESS.split(" — ")[0]}. ניווט בוויז: ${STUDIO_WAZE_URL}\nאיך אפשר לעזור?`,
      };
    case "contacts":
      return {
        kind: "fixed",
        historyNote: "[הלקוחה שלחה איש קשר]",
        reply: `קיבלתי את איש הקשר 💗 ${VIRTUAL} ואני לא יכולה לפתוח אנשי קשר. אפשר לכתוב לי כאן במה לעזור.`,
      };
    default:
      return { kind: "none" };
  }
}

function fixedForFile(type: string, label: string): LegacyNonTextPlan {
  const the = type === "image" ? "התמונה" : type === "video" ? "הסרטון" : "הקובץ";
  return {
    kind: "fixed",
    historyNote: `[הלקוחה שלחה ${label}]`,
    reply: `קיבלתי את ${the} 💗 ${VIRTUAL} ואני לא יכולה לפתוח ${type === "image" ? "תמונות" : type === "video" ? "סרטונים" : "קבצים"}. אפשר לכתוב לי כאן במילים במה לעזור, או שמיכל תראה ותחזור אלייך.`,
  };
}
