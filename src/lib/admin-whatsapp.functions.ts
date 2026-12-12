import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sendWhatsAppText, sendWhatsAppMedia, sendWhatsAppTemplate, type WhatsAppMediaType } from "@/lib/whatsapp.server";
import { DEFAULT_BUSINESS_PHONE, toWhatsAppPhone } from "@/lib/whatsapp-numbers";
import { findWhatsAppTemplate, templateSummary } from "@/lib/whatsapp-templates";
import { summarizeWhatsAppInbox, type WhatsAppSummaryRow } from "@/lib/whatsapp-inbox";
import { KIND_STATE_KEY, kindOfPhone, parseKindState } from "@/lib/whatsapp-conversation-kind";
import { cleanName, phoneKey } from "@/lib/whatsapp-names";
import { resolveNameForPhone, resolveWhatsAppNames } from "@/lib/whatsapp-names-resolve.server";
import { saveManualName } from "@/lib/whatsapp-manual-names.server";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

/** Whether the required env vars are set — lets the admin page show a setup banner instead of failing on the first send. Never leaks the actual values. */
export const getWhatsAppConfigStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    return {
      configured: !!(process.env.WHATSAPP_API_KEY && process.env.LOVABLE_API_KEY),
    };
  });

/**
 * One row per distinct phone number, each the newest message from/to it —
 * the inbox list on the left of /admin/whatsapp. whatsapp_messages has no
 * separate "conversations" table (kept simple, same spirit as
 * customer_chat_logs/voice_call_sessions elsewhere in this app), so this
 * groups client-side over the last 500 messages rather than adding a view —
 * plenty for how much volume a single studio's WhatsApp line sees.
 */
export const listWhatsAppConversations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("whatsapp_messages")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as any[];
    const byPhone = new Map<string, any>();
    for (const row of rows) {
      if (!byPhone.has(row.phone)) byPhone.set(row.phone, row);
    }
    // Each conversation also carries the kind the studio bot gave it (סטודיו / צילום / אישי / לא ברור), shown as a tag.
    // Best effort: when the map cannot be read the list is returned without tags.
    let kinds: ReturnType<typeof parseKindState> = {};
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: kindRow } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", KIND_STATE_KEY).maybeSingle();
      kinds = parseKindState(kindRow?.value);
    } catch (e) {
      console.error("[SWEETBABY] whatsapp conversation kinds read failed", e);
    }
    // The person's name next to the number: a name the owner typed by hand first, then a real name on ANY message of that
    // number, else the name saved for that number in the studio's own records (orders, bookings, clients, leads ...).
    // `display_name_source` says which of them it was. Numbers with no name anywhere stay numbers.
    const names = await resolveWhatsAppNames(byPhone.keys(), rows);
    return Array.from(byPhone.values()).map((row) => {
      const n = names.get(phoneKey(row.phone));
      return {
        ...row,
        conversation_kind: kindOfPhone(kinds, row.phone),
        display_name: n?.name ?? null,
        display_name_source: n?.source ?? null,
      };
    });
  });

/**
 * Small summary for the admin home card and the sidebar badge: how many conversations are waiting for a human answer,
 * how many outgoing messages failed lately, and the newest conversations that wrote in during the last 3 days with who
 * answered last (nobody / the bot / Michal). Reads only the newest 400 messages.
 */
export const getWhatsAppInboxSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("whatsapp_messages")
      .select("phone, contact_name, direction, body, media_type, media_filename, media_mime, media_summary, sent_by, status, created_at")
      .order("created_at", { ascending: false })
      .limit(400);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as WhatsAppSummaryRow[];
    // names for the card: same order as the conversation list (typed by hand > WhatsApp name > saved customer record)
    const resolved = await resolveWhatsAppNames(new Set(rows.map((r) => r.phone)), rows);
    const names = new Map(Array.from(resolved, ([key, v]) => [key, v.name] as const));
    return summarizeWhatsAppInbox(rows, Date.now(), 8, names);
  });

/**
 * Names (or clears, with an empty name) the conversation of a number by hand — for the numbers that have no name anywhere
 * (the site wrote first, so WhatsApp never passed one). The name is kept per phone and shown in the list, the header, the
 * search, the home card, the phone read-aloud and the unanswered mail; it beats every other name.
 */
export const setWhatsAppContactName = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ phone: z.string().min(1).max(40), name: z.string().max(80) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    if (!phoneKey(data.phone)) throw new Error("מספר הטלפון לא תקין");
    const typed = data.name.trim();
    // A placeholder like "לקוחה" or a bare number is not a name (the shared rules drop it), so say so instead of silently clearing.
    if (typed && !cleanName(typed)) throw new Error("זה לא שם — כתבי שם אמיתי של הלקוחה");
    try {
      await saveManualName(data.phone, typed);
    } catch (e: any) {
      throw new Error(`שמירת השם נכשלה (פרטים טכניים: ${e?.message ?? e})`);
    }
    return { ok: true, name: cleanName(typed) || null };
  });

/** The name known for a number typed into the "new conversation" dialog (manual > WhatsApp > saved records), or nulls. Never throws for "not found". */
export const lookupWhatsAppNameForPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ phone: z.string().min(1).max(40) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    try {
      const r = await resolveNameForPhone(data.phone);
      return { name: r?.name ?? null, source: r?.source ?? null };
    } catch (e) {
      console.warn("[SWEETBABY] whatsapp name lookup for phone failed", (e as Error)?.message ?? e);
      return { name: null, source: null };
    }
  });

export const listWhatsAppThread = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ phone: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: rows, error } = await context.supabase
      .from("whatsapp_messages")
      .select("*")
      .eq("phone", data.phone)
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Sends a text message and records it — uses supabaseAdmin (service role) for the insert, same "all writes to this table go through service_role" contract as the webhook, so there's no authenticated-insert RLS policy to maintain. */
export const sendWhatsAppMessageAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ phone: z.string().min(1), body: z.string().min(1) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { wamid } = await sendWhatsAppText(data.phone, data.body);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("whatsapp_messages").insert({
      wa_message_id: wamid,
      direction: "out",
      phone: data.phone,
      body: data.body,
      status: "sent",
      sent_by: "admin",
      business_phone: DEFAULT_BUSINESS_PHONE,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Sends an approved template message — the only way to message someone who
 * hasn't written in within the last 24h (free-form text is rejected by
 * WhatsApp/Meta's own policy in that case). Accepts a raw phone in any
 * common Israeli format (toWhatsAppPhone normalizes it) since this is a
 * brand-new conversation, not a reply inside an existing thread the admin
 * screen already has in WhatsApp's own "to" format.
 */
export const sendWhatsAppTemplateAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        phone: z.string().min(5).max(30),
        templateId: z.string().min(1),
        params: z.array(z.string().min(1).max(200)).max(5),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const template = findWhatsAppTemplate(data.templateId);
    if (!template) throw new Error("תבנית לא מוכרת");
    if (data.params.length !== template.params.length) throw new Error("מספר הפרטים לא תואם לתבנית");
    const phone = toWhatsAppPhone(data.phone);
    const { wamid } = await sendWhatsAppTemplate(phone, template.id, template.language, data.params);
    const summary = templateSummary(template, data.params);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("whatsapp_messages").insert({
      wa_message_id: wamid,
      direction: "out",
      phone,
      body: summary,
      status: "sent",
      // A template (confirmation / reminder) is Michal's message but must not silence the other site's bot for 24 hours.
      sent_by: "admin_template",
      business_phone: DEFAULT_BUSINESS_PHONE,
    });
    if (error) throw new Error(error.message);
    return { ok: true, phone };
  });

/** Whether the auto-reply bot has handed this conversation off to Michal (whatsapp_bot_sessions.handoff_requested_at set) — backs the "bot paused, talking to you directly" banner on /admin/whatsapp. */
export const getWhatsAppBotHandoff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ phone: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("whatsapp_bot_sessions")
      .select("handoff_requested_at")
      .eq("phone", data.phone)
      .maybeSingle();
    return { handoffRequestedAt: row?.handoff_requested_at ?? null };
  });

/** Clears the handoff so the auto-reply bot resumes answering this number. */
export const resumeWhatsAppBot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ phone: z.string().min(1) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("whatsapp_bot_sessions")
      .update({ handoff_requested_at: null })
      .eq("phone", data.phone);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Uploads a file the admin picked into the private `items` bucket (whatsapp-outgoing/) with the service role and
 * returns a 7-day signed URL for WhatsApp to fetch. This runs on the server so the browser never has to reach the
 * storage host directly (NetFree / other filters block it, which made every file send fail). The file arrives as
 * base64 (about 8 MB decoded at most); bigger files still use the direct browser upload as a fallback.
 * Input: { fileBase64, ext, contentType }.
 */
export const uploadWhatsAppMediaAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        fileBase64: z.string().min(1).max(11_500_000),
        ext: z.string().regex(/^[a-z0-9]{1,8}$/),
        contentType: z.string().min(1).max(120),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const bytes = Buffer.from(data.fileBase64, "base64");
    if (bytes.byteLength === 0) throw new Error("הקובץ ריק או שלא הגיע לשרת — נסי שוב");
    if (bytes.byteLength > 8.6 * 1024 * 1024) throw new Error("הקובץ גדול מדי להעלאה דרך השרת");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `whatsapp-outgoing/${crypto.randomUUID()}.${data.ext}`;
    const { error: upErr } = await supabaseAdmin.storage
      .from("items")
      .upload(path, bytes, { contentType: data.contentType, upsert: false });
    if (upErr) throw new Error(`שמירת הקובץ באחסון נכשלה (פרטים טכניים: ${upErr.message})`);
    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from("items")
      .createSignedUrl(path, 60 * 60 * 24 * 7);
    if (signErr || !signed?.signedUrl) {
      throw new Error(`יצירת הקישור לקובץ נכשלה (פרטים טכניים: ${signErr?.message ?? "no url"})`);
    }
    return { url: signed.signedUrl };
  });

/** Sends a photo/video/document by URL (already uploaded to Supabase Storage by the admin UI) and records it. */
export const sendWhatsAppMediaAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        phone: z.string().min(1),
        mediaUrl: z.string().url(),
        mediaType: z.enum(["image", "video", "document", "audio", "sticker"]),
        caption: z.string().optional(),
        /** Original file name (shown to the customer for a document and kept in the conversation). */
        filename: z.string().max(200).optional(),
        mimeType: z.string().max(120).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { wamid } = await sendWhatsAppMedia(
      data.phone,
      data.mediaType as WhatsAppMediaType,
      data.mediaUrl,
      data.caption,
      data.filename,
    );
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("whatsapp_messages").insert({
      wa_message_id: wamid,
      direction: "out",
      phone: data.phone,
      body: data.mediaType === "audio" || data.mediaType === "sticker" ? null : (data.caption ?? null),
      media_url: data.mediaUrl,
      // The table only allows image/video/document/audio — a sticker is stored (and shown) as an image.
      media_type: data.mediaType === "sticker" ? "image" : data.mediaType,
      media_filename: data.filename ?? null,
      media_mime: data.mimeType ?? null,
      status: "sent",
      sent_by: "admin",
      business_phone: DEFAULT_BUSINESS_PHONE,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
