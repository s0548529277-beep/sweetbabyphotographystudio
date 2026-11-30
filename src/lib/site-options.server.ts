// Server-only reader of the options center. Never throws: any failure means "nothing saved" (all defaults).
import {
  SITE_OPTIONS_KEY,
  applyCollagesOffToPrompt,
  isOptionOn,
  parseOptions,
  type OptionsMap,
} from "./site-options";

/** Reads the saved switches with the given client, or with the service-role client when none is given. */
export async function loadSiteOptions(db?: any): Promise<OptionsMap> {
  try {
    const client = db ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
    const { data } = await (client as any).from("app_settings").select("value").eq("key", SITE_OPTIONS_KEY).maybeSingle();
    return parseOptions(data?.value);
  } catch (e) {
    console.error("[SWEETBABY] site options read failed, using defaults", e);
    return {};
  }
}

export async function isSiteOptionOn(key: string, db?: any): Promise<boolean> {
  return isOptionOn(await loadSiteOptions(db), key);
}

/** The bots' main instruction text, adapted to the switches (today: no collages while that option is off). */
export async function adaptPromptToOptions(system: string, db?: any): Promise<string> {
  const options = await loadSiteOptions(db);
  return isOptionOn(options, "site_collages") ? system : applyCollagesOffToPrompt(system);
}
