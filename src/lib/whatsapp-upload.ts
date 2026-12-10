import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { uploadWhatsAppMediaAdmin } from "@/lib/admin-whatsapp.functions";
import { hebrewSendError } from "@/lib/whatsapp-errors";

export type OutgoingMediaType = "image" | "video" | "document" | "audio" | "sticker";

// Sending files — any type. WhatsApp's own limits decide how it goes out:
//   image jpeg/png <= 5MB -> photo; video mp4/3gp <= 16MB -> video; audio aac/mp3/m4a/amr/ogg <= 16MB -> audio;
//   everything else (Word, Excel, PowerPoint, PDF, ZIP, text, gif, heic, webp, other audio) <= 100MB -> document with
//   its real file name. A sticker is a separate button (webp <= 500KB).
const EXT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  csv: "text/csv",
  zip: "application/zip",
  rar: "application/vnd.rar",
  vcf: "text/vcard",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  amr: "audio/amr",
  mp4: "video/mp4",
  "3gp": "video/3gpp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const MB = 1024 * 1024;

/** Files up to this size go through the server (base64 inside a server function); bigger ones use the direct browser upload as a fallback. */
const SERVER_UPLOAD_MAX = 8 * MB;

/** Reads a file as the bare base64 string (no "data:...;base64," prefix). */
function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? "");
      const comma = res.indexOf(",");
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error("לא הצלחתי לקרוא את הקובץ מהמחשב — נסי לבחור אותו שוב"));
    reader.readAsDataURL(file);
  });
}

/** Uploads an outgoing file to the same "items" storage bucket the photo galleries already use and returns a signed URL — WhatsApp's Cloud API sends media by URL ("link" method). `asSticker` sends a .webp as a sticker (no compression, no caption). */
export async function uploadMediaToStorage(
  file: File,
  asSticker = false,
): Promise<{ url: string; type: OutgoingMediaType; filename: string; mime: string }> {
  const filename = file.name || "file";
  const rawExt = (filename.split(".").pop() ?? "").toLowerCase();
  const ext = /^[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : "bin";
  const mime = file.type || EXT_MIME[ext] || "application/octet-stream";

  let type: OutgoingMediaType;
  let toUpload: File = file;
  if (asSticker) {
    if (mime !== "image/webp") throw new Error("מדבקה חייבת להיות קובץ webp (עד 500KB). לשליחת תמונה רגילה — לחצי על הסיכה 📎 (קובץ), לא על המדבקה.");
    if (file.size > 500 * 1024) throw new Error("המדבקה גדולה מדי — עד 500KB");
    type = "sticker";
  } else if (mime === "image/jpeg" || mime === "image/png") {
    toUpload = await compressImage(file);
    // a photo over 5MB is refused by WhatsApp as an image — send the original as a file instead
    type = toUpload.size <= 5 * MB ? "image" : "document";
    if (type === "document") toUpload = file;
  } else if ((mime === "video/mp4" || mime === "video/3gpp") && file.size <= 16 * MB) {
    type = "video";
  } else if (/^audio\/(aac|mpeg|mp4|amr|ogg)/.test(mime) && file.size <= 16 * MB) {
    type = "audio";
  } else {
    type = "document";
  }
  if (type === "document" && file.size > 100 * MB) {
    throw new Error("הקובץ גדול מדי — וואטסאפ מאפשר עד 100MB");
  }

  // Preferred route: the server stores the file (service role) and returns the signed URL, so a browser that cannot
  // reach the storage host directly (an internet filter) still works. Larger files fall back to the direct upload.
  if (toUpload.size <= SERVER_UPLOAD_MAX) {
    try {
      const fileBase64 = await fileToBase64(toUpload);
      const { url } = await uploadWhatsAppMediaAdmin({ data: { fileBase64, ext, contentType: mime } });
      return { url, type, filename, mime };
    } catch (e) {
      throw new Error(hebrewSendError(e, "העלאת הקובץ נכשלה — נסי שוב"));
    }
  }

  const path = `whatsapp-outgoing/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("items").upload(path, toUpload, { upsert: false, contentType: mime });
  if (error) throw new Error(hebrewSendError(error, "העלאת הקובץ נכשלה — נסי שוב"));
  const { data, error: signErr } = await supabase.storage.from("items").createSignedUrl(path, 60 * 60 * 24 * 7);
  if (signErr || !data?.signedUrl) throw new Error(hebrewSendError(signErr, "יצירת הקישור לקובץ נכשלה — נסי שוב"));
  return { url: data.signedUrl, type, filename, mime };
}
