import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Michal's saved ("permanent") version of the outdoor-shoot contract wording — the PDF document of
 * /admin/outdoor-contract-text. Kept as one JSON row in `app_settings` (no migration), like the
 * photographer site does. Nothing saved = the default wording in `outdoor-pdf-contract.ts`.
 */
export const OUTDOOR_PDF_TEMPLATE_KEY = "outdoor_contract_pdf_template";

type Db = any; // eslint-disable-line @typescript-eslint/no-explicit-any

async function assertAdmin(supabase: Db, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: { role: string }) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

export const getOutdoorPdfTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data } = await (context.supabase as Db)
      .from("app_settings")
      .select("value")
      .eq("key", OUTDOOR_PDF_TEMPLATE_KEY)
      .maybeSingle();
    try {
      const parsed = data?.value ? JSON.parse(data.value as string) : null;
      if (Array.isArray(parsed) && parsed.every((x) => typeof x === "string")) return { bodies: parsed as string[] };
    } catch {
      /* fall through to the default wording */
    }
    return { bodies: null as string[] | null };
  });

export const saveOutdoorPdfTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ bodies: z.array(z.string().max(60000)).min(1).max(8) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    // Server-side service client: signed-in users only have SELECT on app_settings.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as Db).from("app_settings").upsert(
      {
        key: OUTDOOR_PDF_TEMPLATE_KEY,
        value: JSON.stringify(data.bodies),
        updated_at: new Date().toISOString(),
        updated_by: context.userId,
      },
      { onConflict: "key" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const resetOutdoorPdfTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as Db).from("app_settings").delete().eq("key", OUTDOOR_PDF_TEMPLATE_KEY);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
