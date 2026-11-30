// Public read + admin write of the options center (see site-options.ts). Stored in app_settings, no migration.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SITE_OPTIONS_KEY, sanitizeOptions, type OptionsMap } from "./site-options";

/** Public: the saved switches (booleans only). Any failure means "nothing saved", so every option follows its default. */
export const getSiteOptions = createServerFn({ method: "GET" }).handler(async (): Promise<OptionsMap> => {
  const { loadSiteOptions } = await import("./site-options.server");
  return loadSiteOptions();
});

export const saveSiteOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ options: z.record(z.boolean()) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: roles } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (!roles?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
    const clean = sanitizeOptions(data.options);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("app_settings")
      .upsert(
        { key: SITE_OPTIONS_KEY, value: JSON.stringify(clean), updated_at: new Date().toISOString(), updated_by: context.userId },
        { onConflict: "key" },
      );
    if (error) throw new Error("השמירה נכשלה");
    return { ok: true as const, options: clean };
  });

/** Admin: back to the defaults (deletes the saved row). */
export const resetSiteOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: roles } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (!roles?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("app_settings").delete().eq("key", SITE_OPTIONS_KEY);
    if (error) throw new Error("האיפוס נכשל");
    return { ok: true as const };
  });
