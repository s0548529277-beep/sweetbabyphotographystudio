// Server functions of the ready-made WhatsApp buttons (see whatsapp-quick-buttons.ts). Admin only. The sending itself reuses the
// existing admin send functions (sendWhatsAppMessageAdmin / sendWhatsAppMediaAdmin), so every message is saved in the conversation
// like any other; here the server only PREPARES a press (which photos, which signed addresses, which checks) in Hebrew.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

/** The list she sees (saved buttons on top of the defaults) with thumbnails and how many photos each category has. */
export const getQuickButtons = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { loadQuickButtonsState } = await import("@/lib/whatsapp-quick-buttons.server");
    return loadQuickButtonsState();
  });

/** Saves the list. Returns { ok: false, errors } (Hebrew) instead of throwing when a button is not valid. */
export const saveQuickButtons = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ buttons: z.array(z.unknown()).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { saveQuickButtons: save } = await import("@/lib/whatsapp-quick-buttons.server");
    return save(data.buttons);
  });

/**
 * Uploads a picture or a video for a button (the file arrives as base64, about 8MB decoded at most; a bigger video is uploaded from
 * the browser straight to storage by whatsapp-quick-buttons-client.ts). Returns the reference to keep in the button.
 */
export const uploadQuickButtonMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        fileBase64: z.string().min(1).max(11_500_000),
        kind: z.enum(["image", "video"]),
        mime: z.string().max(120),
        fileName: z.string().max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const bytes = Buffer.from(data.fileBase64, "base64");
    if (bytes.byteLength === 0) throw new Error("הקובץ ריק או שלא הגיע לשרת, נסי שוב");
    const { storeQuickMedia } = await import("@/lib/whatsapp-quick-buttons.server");
    return storeQuickMedia({ bytes, kind: data.kind, mime: data.mime, fileName: data.fileName });
  });

/** An address the admin screen can show for a file she uploaded straight to storage (a big video). */
export const signQuickButtonPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ path: z.string().regex(/^whatsapp-quick\/[A-Za-z0-9._-]{1,120}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { toSiteMediaUrl } = await import("@/lib/media-url");
    const { data: signed, error } = await supabaseAdmin.storage.from("items").createSignedUrl(data.path, 60 * 60 * 6);
    if (error || !signed?.signedUrl) throw new Error("הקובץ לא נמצא באחסון");
    return { url: toSiteMediaUrl(signed.signedUrl) };
  });

/** One press of a button, prepared: the steps the browser sends one after the other. Throws a Hebrew error when it cannot be sent. */
export const prepareQuickSend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ buttonId: z.string().min(1).max(60) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    await (await import("@/lib/site-options.server")).assertOptionOn("whatsapp_quick_buttons");
    const { prepareQuickSend: prepare } = await import("@/lib/whatsapp-quick-buttons.server");
    return prepare(data.buttonId);
  });
