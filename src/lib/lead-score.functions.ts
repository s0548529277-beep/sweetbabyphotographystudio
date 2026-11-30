// Admin server functions of the lead scoring (see lead-score.ts). The feature is OFF by default (option
// `admin_lead_scoring`), so every function refuses while it is switched off, even when called directly.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ScoreWeights } from "./lead-score";

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

async function guard(context: { supabase: any; userId: string }) {
  await assertAdmin(context.supabase, context.userId);
  await (await import("./site-options.server")).assertOptionOn("admin_lead_scoring");
}

/** Admin: the weights in use (the saved ones, or the defaults). */
export const getLeadScoreWeights = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ScoreWeights> => {
    await guard(context);
    return (await import("./lead-score.server")).loadLeadScoreWeights();
  });

/** Admin: saves edited weights (unknown keys are dropped, numbers are kept in range). */
export const saveLeadScoreWeightsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ weights: z.record(z.union([z.number(), z.string()])) }).parse(d))
  .handler(async ({ data, context }): Promise<ScoreWeights> => {
    await guard(context);
    return (await import("./lead-score.server")).saveLeadScoreWeights(data.weights, context.userId);
  });

/** Admin: back to the default weights. */
export const resetLeadScoreWeightsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ScoreWeights> => {
    await guard(context);
    return (await import("./lead-score.server")).resetLeadScoreWeights();
  });
