// "שליחה למייל" under a file in a WhatsApp conversation (admin /admin/whatsapp): the site mails the file to the owner as an
// attachment. This module is the PURE part (file names, content type, subject, mail body, which messages get the button);
// the same file lives in both repos (photographer + studio). The server part is `emailWhatsAppFileToOwner`
// in admin-whatsapp.functions.ts.

export type WaFileType = "image" | "video" | "document" | "audio" | "sticker";

/** Gmail takes 25 MB per message and base64 adds a third, so 15 MB of file is the safe ceiling. */
export const MAX_EMAIL_FILE_BYTES = 15 * 1024 * 1024;

const KIND_HE: Record<WaFileType, string> = {
  image: "תמונה",
  video: "סרטון",
  audio: "הקלטה",
  document: "מסמך",
  sticker: "מדבקה",
};

const KIND_EN: Record<WaFileType, string> = {
  image: "photo",
  video: "video",
  audio: "voice",
  document: "file",
  sticker: "sticker",
};

const EXT_BY_MIME: Record<string, string> = {
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/amr": "amr",
  "audio/webm": "webm",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "video/mp4": "mp4",
  "video/3gpp": "3gp",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/zip": "zip",
  "application/msword": "doc",
  "application/vnd.ms-excel": "xls",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

const MIME_BY_EXT: Record<string, string> = Object.fromEntries(
  Object.entries(EXT_BY_MIME)
    // a few mimes share an extension (mp3): keep the first, canonical one
    .reverse()
    .map(([mime, ext]) => [ext, mime]),
);

const DEFAULT_EXT: Record<WaFileType, string> = { image: "jpg", video: "mp4", audio: "ogg", document: "bin", sticker: "webp" };

export const fileKindHe = (type: WaFileType): string => KIND_HE[type] ?? "קובץ";

/** The button shows under photos, videos, voice notes and documents — not under stickers (small webp pictures). */
export function canEmailFile(type: string | null | undefined, mime?: string | null, url?: string | null): boolean {
  if (!url || !type) return false;
  if (type === "sticker") return false;
  if (type === "image" && (mime ?? "").toLowerCase().startsWith("image/webp")) return false;
  return type === "image" || type === "video" || type === "audio" || type === "document";
}

/** Mime type without parameters ("audio/ogg; codecs=opus" -> "audio/ogg"), lower case. */
export function baseMime(mime: string | null | undefined): string {
  return (mime ?? "").split(";")[0].trim().toLowerCase();
}

function extFromName(name: string | null | undefined): string {
  return (name ?? "").split(/[?#]/)[0].toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1] ?? "";
}

/** The best extension we can find: the original file name, then the link, then the mime type, then a default for the kind. */
export function extFor(o: { filename?: string | null; url?: string | null; mime?: string | null; type: WaFileType }): string {
  return (
    extFromName(o.filename) ||
    extFromName(o.url ? safePathname(o.url) : "") ||
    EXT_BY_MIME[baseMime(o.mime)] ||
    DEFAULT_EXT[o.type] ||
    "bin"
  );
}

function safePathname(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return url;
  }
}

/** Israel-local "YYYYMMDD-HHMM" for a file name. */
function stamp(createdAt: string | Date): string {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return "file";
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return `${g("year")}${g("month")}${g("day")}-${g("hour")}${g("minute")}`;
}

/**
 * The attachment's file name. The mail builder writes it into the header as plain text, so it must be ASCII: the customer's
 * own file name is kept when it is plain letters / digits, otherwise we name it by kind and time ("whatsapp-voice-20261213-1531.ogg").
 */
export function attachmentName(o: {
  filename?: string | null;
  url?: string | null;
  mime?: string | null;
  type: WaFileType;
  createdAt: string | Date;
}): string {
  const ext = extFor(o);
  const original = (o.filename ?? "").trim().replace(/\.[a-z0-9]{1,8}$/i, "");
  if (original && /^[A-Za-z0-9 ._()-]+$/.test(original)) {
    const base = original.replace(/\s+/g, "_").replace(/^[._-]+/, "").slice(0, 60);
    if (base) return `${base}.${ext}`;
  }
  return `whatsapp-${KIND_EN[o.type] ?? "file"}-${stamp(o.createdAt)}.${ext}`;
}

/** The content type for the attachment: what WhatsApp told us, else what the extension says, else a neutral binary type. */
export function contentTypeFor(o: { mime?: string | null; responseType?: string | null; ext: string }): string {
  const fromRow = baseMime(o.mime);
  if (fromRow && fromRow !== "application/octet-stream") return fromRow;
  const fromRes = baseMime(o.responseType);
  if (fromRes && fromRes !== "application/octet-stream") return fromRes;
  return MIME_BY_EXT[o.ext] ?? "application/octet-stream";
}

export function sizeTextHe(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function fileMailSubject(type: WaFileType, who: string): string {
  return `קובץ מוואטסאפ — ${fileKindHe(type)} (${who})`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The body of the mail (RTL, plain structure); each site wraps it with its own mail design. */
export function fileMailInnerHtml(o: {
  type: WaFileType;
  who: string;
  whenText: string;
  outgoing: boolean;
  fileName: string;
  sizeText: string;
  caption?: string | null;
  /** Studio only: the saved transcript / description of the file. */
  summary?: string | null;
}): string {
  const kind = fileKindHe(o.type);
  const direction = o.outgoing ? `${kind} ששלחת` : `${kind} שהתקבלה`;
  const line = (label: string, value: string) =>
    `<div style="margin:2px 0"><span style="color:#8a7466">${label}: </span>${value}</div>`;
  const summaryLabel = o.type === "audio" ? "תמלול" : "תיאור";
  return (
    `<div dir="rtl" style="direction:rtl;text-align:right">` +
    `<p style="margin:0 0 10px">הקובץ מצורף למייל הזה.</p>` +
    line("סוג", esc(direction)) +
    line("לקוחה", esc(o.who)) +
    line("מתי", esc(o.whenText)) +
    line("קובץ", `<span dir="ltr">${esc(o.fileName)}</span> · ${esc(o.sizeText)}`) +
    (o.caption?.trim()
      ? `<div style="background:#F7F3EE;border-radius:10px;padding:12px 16px;margin:12px 0;white-space:pre-line">${esc(o.caption.trim().slice(0, 1200))}</div>`
      : "") +
    (o.summary?.trim()
      ? `<div style="background:#F7F3EE;border-radius:10px;padding:12px 16px;margin:12px 0;white-space:pre-line"><b>${summaryLabel}:</b> ${esc(o.summary.trim().slice(0, 2000))}</div>`
      : "") +
    `</div>`
  );
}
