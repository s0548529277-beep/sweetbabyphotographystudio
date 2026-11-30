// Server-only read / write of the lead-score weights (app_settings key `lead_score_weights`, one JSON string; no migration).
// Reading never throws: any failure means "nothing saved", i.e. the default weights.
import { LEAD_SCORE_WEIGHTS_KEY, parseWeights, sanitizeWeights, type ScoreWeights } from "./lead-score";

/** Reads the saved weights with the given client, or with the service-role client when none is given. */
export async function loadLeadScoreWeights(db?: any): Promise<ScoreWeights> {
  try {
    const client = db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const { data } = await (client as any).from("app_settings").select("value").eq("key", LEAD_SCORE_WEIGHTS_KEY).maybeSingle();
    return parseWeights(data?.value);
  } catch (e) {
    console.error("[SWEETBABY] lead score weights read failed, using defaults", e);
    return parseWeights(null);
  }
}

/** Saves the cleaned weights; throws a short Hebrew error when the write fails. */
export async function saveLeadScoreWeights(input: unknown, updatedBy: string | null, db?: any): Promise<ScoreWeights> {
  const clean = sanitizeWeights(input);
  const client = db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const { error } = await (client as any)
    .from("app_settings")
    .upsert(
      { key: LEAD_SCORE_WEIGHTS_KEY, value: JSON.stringify(clean), updated_at: new Date().toISOString(), updated_by: updatedBy },
      { onConflict: "key" },
    );
  if (error) throw new Error("השמירה נכשלה");
  return clean;
}

/** Back to the defaults (deletes the saved row). */
export async function resetLeadScoreWeights(db?: any): Promise<ScoreWeights> {
  const client = db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const { error } = await (client as any).from("app_settings").delete().eq("key", LEAD_SCORE_WEIGHTS_KEY);
  if (error) throw new Error("האיפוס נכשל");
  return parseWeights(null);
}
