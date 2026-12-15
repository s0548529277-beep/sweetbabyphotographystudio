// Server functions of /admin/email-photos (the photo sets of the price-list mails, drafts and WhatsApp photo sends; see price-list-photos.ts).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PHOTO_SETS_KEY, PHOTO_TOPICS, sanitizePhotoSets, type PhotoSetsSetting, type PhotoTopic, type ResolvedPhotoSets } from "@/lib/price-list-photos";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

const TOPIC_IDS = PHOTO_TOPICS.map((t) => t.id) as [PhotoTopic, ...PhotoTopic[]];

/** What she saved, and what is in use right now (the saved photos, else the defaults), so the page can show both. */
export const getPriceListPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ saved: PhotoSetsSetting; current: ResolvedPhotoSets }> => {
    await assertAdmin(context.supabase, context.userId);
    const m = await import("@/lib/price-list-photos.server");
    const [saved, current] = await Promise.all([m.readSavedPhotoSets(), m.loadPhotoSets()]);
    return { saved, current };
  });

export const savePriceListPhotos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ strips: z.record(z.array(z.string().max(1000)).max(12)), cards: z.record(z.array(z.string().max(1000)).max(12)) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const clean = sanitizePhotoSets({ strips: data.strips, cards: data.cards });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("app_settings")
      .upsert({ key: PHOTO_SETS_KEY, value: JSON.stringify(clean), updated_at: new Date().toISOString() });
    if (error) throw new Error("השמירה נכשלה");
    return { ok: true as const, saved: clean };
  });

/** The photos of one topic as addresses a phone can open (for sending them as images in WhatsApp). */
export const getTopicPhotoUrls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ topic: z.enum(TOPIC_IDS) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { loadPhotoSets } = await import("@/lib/price-list-photos.server");
    const sets = await loadPhotoSets();
    return { urls: sets.strips[data.topic].filter((u) => u.startsWith("https://")).slice(0, 4) };
  });
