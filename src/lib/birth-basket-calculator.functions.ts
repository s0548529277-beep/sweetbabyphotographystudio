// Server functions of the birth-basket redemption calculator (see birth-basket-calculator.ts):
//  - getBirthBasketCalc (public): the saved numbers merged with the defaults (any failure = the defaults)
//  - getBirthBasketCalcState / saveBirthBasketCalc / resetBirthBasketCalc (admin only, /admin/birth-basket-calc)
// The numbers are ONE JSON string in app_settings (CALC_SETTING_KEY); no migration.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CALC_SETTING_KEY, DEFAULT_CALC_CONFIG, sanitizeCalcConfig, type CalcConfig } from "./birth-basket-calculator";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

async function readSaved(): Promise<{ config: CalcConfig; saved: boolean; updatedAt: string | null }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any).from("app_settings").select("value, updated_at").eq("key", CALC_SETTING_KEY).maybeSingle();
  const raw = typeof data?.value === "string" && data.value.trim() !== "" ? data.value : null;
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  return { config: sanitizeCalcConfig(parsed), saved: !!raw, updatedAt: data?.updated_at ?? null };
}

/** Public: the numbers the calculator page uses. They are not secret (the owner's own prospectus shows them). */
export const getBirthBasketCalc = createServerFn({ method: "GET" }).handler(async (): Promise<CalcConfig> => {
  try {
    return (await readSaved()).config;
  } catch (e) {
    console.error("[SWEETBABY] birth-basket calc read failed, using defaults", e instanceof Error ? e.message : "unknown");
    return DEFAULT_CALC_CONFIG;
  }
});

/** Admin: the numbers, whether anything was ever saved, and the defaults (for the "restore" hint). */
export const getBirthBasketCalcState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ config: CalcConfig; saved: boolean; updatedAt: string | null; defaults: CalcConfig }> => {
    await assertAdmin(context.supabase, context.userId);
    const s = await readSaved();
    return { ...s, defaults: DEFAULT_CALC_CONFIG };
  });

export const saveBirthBasketCalc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ config: z.unknown() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const clean = sanitizeCalcConfig(data.config);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any)
      .from("app_settings")
      .upsert({ key: CALC_SETTING_KEY, value: JSON.stringify(clean), updated_at: new Date().toISOString(), updated_by: context.userId }, { onConflict: "key" });
    if (error) throw new Error("השמירה נכשלה");
    return { ok: true as const, config: clean };
  });

/** Admin: back to the numbers of the prospectus (deletes the saved row). */
export const resetBirthBasketCalc = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("app_settings").delete().eq("key", CALC_SETTING_KEY);
    if (error) throw new Error("השחזור נכשל");
    return { ok: true as const, config: DEFAULT_CALC_CONFIG };
  });
