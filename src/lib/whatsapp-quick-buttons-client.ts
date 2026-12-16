// Browser side of the ready-made WhatsApp buttons: uploading a picture or a video for a button. Up to 8MB goes through the server
// (so a browser behind an internet filter that blocks the storage host still works); a bigger video (up to the 16MB of WhatsApp) is
// uploaded straight to storage, like the inbox does for big files.
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { hebrewSendError } from "@/lib/whatsapp-errors";
import { signQuickButtonPreview, uploadQuickButtonMedia } from "@/lib/whatsapp-quick-buttons.functions";
import { QUICK_LIMITS, checkQuickUpload, uploadExt, type MediaRef } from "@/lib/whatsapp-quick-buttons";

const SERVER_UPLOAD_MAX = 8 * 1024 * 1024;

function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? "");
      const comma = res.indexOf(",");
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error("לא הצלחתי לקרוא את הקובץ מהמחשב, נסי לבחור אותו שוב"));
    reader.readAsDataURL(file);
  });
}

export type QuickUpload = { ref: Extract<MediaRef, { type: "storage" }>; previewUrl: string };

/** Checks, shrinks (a picture over 5MB only) and uploads one file for a button. Throws Error with a Hebrew message. */
export async function uploadQuickMedia(original: File, kind: "image" | "video"): Promise<QuickUpload> {
  let file = original;
  // a picture over 5MB is refused by WhatsApp: shrink it first (a smaller one is kept exactly as it is, a designed picture stays sharp)
  if (kind === "image" && file.size > QUICK_LIMITS.imageBytes) file = await compressImage(file, 2400, 0.85);
  const mime = file.type || "";
  const problem = checkQuickUpload({ kind, mime, size: file.size, fileName: file.name });
  if (problem) throw new Error(problem);
  const sendMime = mime || (kind === "image" ? "image/jpeg" : "video/mp4");

  try {
    if (file.size <= SERVER_UPLOAD_MAX) {
      const fileBase64 = await fileToBase64(file);
      return await uploadQuickButtonMedia({ data: { fileBase64, kind, mime: sendMime, fileName: original.name } });
    }
    const ext = uploadExt(kind, sendMime);
    const path = `whatsapp-quick/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("items").upload(path, file, { upsert: false, contentType: sendMime });
    if (error) throw error;
    const { url } = await signQuickButtonPreview({ data: { path } });
    const name = original.name.trim().slice(0, 120);
    return { ref: { type: "storage", path, size: file.size, ...(name ? { name } : {}) }, previewUrl: url };
  } catch (e) {
    throw new Error(hebrewSendError(e, "העלאת הקובץ נכשלה, נסי שוב"));
  }
}
