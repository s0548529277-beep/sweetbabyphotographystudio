// WhatsApp Business client routed through the Lovable connector gateway
// (the "SWEETBABY's WhatsApp Business" connection linked to this project).
// The gateway injects Meta's access token and phone-number id, so paths
// carry no account identifiers and no Graph version: `/messages` sends,
// `/media/<id>` reads media metadata, `/media_download` fetches the bytes.
// Credentials live only in the two headers below — never in URLs.
//
//   WHATSAPP_API_KEY  — per-connection key, injected by the connector link
//   LOVABLE_API_KEY   — project key, already present

import { explainWhatsAppFailure } from "./whatsapp-errors";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/whatsapp";

function gatewayHeaders(): Record<string, string> {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const connectionKey = process.env.WHATSAPP_API_KEY;
  if (!lovableKey || !connectionKey) {
    throw new Error("WhatsApp is not connected yet — missing gateway credentials.");
  }
  return {
    Authorization: `Bearer ${lovableKey}`,
    "X-Connection-Api-Key": connectionKey,
  };
}

async function postToMessagesEndpoint(
  body: Record<string, unknown>,
): Promise<{ wamid: string | null }> {
  const res = await fetch(`${GATEWAY_URL}/messages`, {
    method: "POST",
    headers: { ...gatewayHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`[SWEETBABY] whatsapp send failed [${res.status}]: ${text}`);
    // Hebrew explanation first (shown to the admin in /admin/whatsapp), raw
    // Meta text kept after it for debugging.
    let code: number | string | null = null;
    let title: string | null = null;
    try {
      const parsed = JSON.parse(text);
      code = parsed?.error?.code ?? null;
      title = parsed?.error?.error_data?.details ?? parsed?.error?.message ?? null;
    } catch {
      // body was not JSON — fall back to the raw text below
    }
    throw new Error(`${explainWhatsAppFailure(title ?? text, code)} (${res.status}: ${text.slice(0, 300)})`);
  }
  const json = JSON.parse(text);
  return { wamid: json?.messages?.[0]?.id ?? null };
}

/** Sends a plain text message. `to` is digits-only, country code included, no "+" (e.g. "972501234567"). */
export async function sendWhatsAppText(
  to: string,
  body: string,
): Promise<{ wamid: string | null }> {
  return postToMessagesEndpoint({ to, type: "text", text: { body } });
}

/**
 * Sends an approved message TEMPLATE — the only way to message a number
 * that hasn't written in within the last 24h (WhatsApp/Meta's own policy;
 * a plain sendWhatsAppText to such a number is rejected). `languageCode`
 * and the order/count of `bodyParams` must match exactly what was
 * registered in Meta's WhatsApp Manager for this template name — see
 * whatsapp-templates.ts. Meta renders the actual approved wording from the
 * template name + these parameters; this call never sends free-form text.
 */
export async function sendWhatsAppTemplate(
  to: string,
  templateName: string,
  languageCode: string,
  bodyParams: string[],
): Promise<{ wamid: string | null }> {
  return postToMessagesEndpoint({
    to,
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode },
      ...(bodyParams.length
        ? { components: [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) }] }
        : {}),
    },
  });
}

export type WhatsAppMediaType = "image" | "video" | "document" | "audio" | "sticker";

/**
 * Sends a media message by public URL (the "link" method) — the admin UI
 * uploads the file to Supabase Storage first (same "items" bucket the photo
 * galleries already use) and passes its URL here, which avoids needing
 * Meta's separate binary-upload endpoint entirely.
 */
export async function sendWhatsAppMedia(
  to: string,
  type: WhatsAppMediaType,
  link: string,
  caption?: string,
  filename?: string,
): Promise<{ wamid: string | null }> {
  // WhatsApp rejects captions on audio and stickers.
  const canCaption = type === "image" || type === "video" || type === "document";
  const media: Record<string, unknown> = { link };
  if (caption && canCaption) media.caption = caption;
  // A document shows (and downloads) under this name instead of the storage file's random one.
  if (type === "document" && filename) media.filename = filename;
  return postToMessagesEndpoint({ to, type, [type]: media });
}

/**
 * Resolves a Meta media id (from an incoming message) to a short-lived
 * download URL + mime type, through the gateway. The URL expires after ~5
 * minutes and still needs authorization to fetch — see downloadWhatsAppMedia.
 */
export async function fetchWhatsAppMediaInfo(
  mediaId: string,
): Promise<{ url: string; mimeType: string; fileSize: number | null } | null> {
  const res = await fetch(`${GATEWAY_URL}/media/${mediaId}`, {
    headers: gatewayHeaders(),
  });
  if (!res.ok) return null;
  const json = await res.json().catch(() => null);
  if (!json?.url) return null;
  return {
    url: json.url,
    mimeType: json.mime_type ?? "application/octet-stream",
    fileSize: typeof json.file_size === "number" ? json.file_size : null,
  };
}

const MAX_MEDIA_BYTES = 20 * 1024 * 1024;

/**
 * Downloads the actual media bytes through the gateway's media_download
 * endpoint (the Meta URL goes in a header, never the query string). Reads
 * the body as a stream with a hard byte cap instead of arrayBuffer(), so an
 * untrusted oversized response can't buffer unbounded into memory.
 */
export async function downloadWhatsAppMedia(
  url: string,
  declaredSize?: number | null,
): Promise<ArrayBuffer | null> {
  if (declaredSize && declaredSize > MAX_MEDIA_BYTES) return null;
  const res = await fetch(`${GATEWAY_URL}/media_download`, {
    headers: { ...gatewayHeaders(), "X-WhatsApp-Media-URL": url },
  });
  if (!res.ok || !res.body) return null;

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_MEDIA_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

export const WHATSAPP_MEDIA_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/tiff": "tif",
  "image/bmp": "bmp",
  "image/svg+xml": "svg",
  "video/mp4": "mp4",
  "video/3gpp": "3gp",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/x-matroska": "mkv",
  "video/x-msvideo": "avi",
  "audio/ogg": "ogg",
  "audio/opus": "opus",
  "audio/mpeg": "mp3",
  "audio/aac": "aac",
  "audio/amr": "amr",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.oasis.opendocument.text": "odt",
  "application/vnd.oasis.opendocument.spreadsheet": "ods",
  "application/rtf": "rtf",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip",
  "application/vnd.rar": "rar",
  "application/x-7z-compressed": "7z",
  "application/json": "json",
  "application/xml": "xml",
  "text/plain": "txt",
  "text/csv": "csv",
  "text/html": "html",
  "text/xml": "xml",
  "text/vcard": "vcf",
  "text/x-vcard": "vcf",
};

/** Meta reports voice notes as "audio/ogg; codecs=opus" — strip the parameters so the extension lookup and content-type are clean. */
export function normalizeMime(mime: string): string {
  return mime.split(";")[0].trim().toLowerCase();
}

/** Storage-safe file extension: from the mime type, else from the original file name, else "bin". */
export function mediaExtension(mime: string, filename?: string | null): string {
  const byMime = WHATSAPP_MEDIA_EXT[mime];
  if (byMime) return byMime;
  const fromName = (filename ?? "").match(/\.([A-Za-z0-9]{1,8})$/)?.[1]?.toLowerCase();
  return fromName ?? "bin";
}
