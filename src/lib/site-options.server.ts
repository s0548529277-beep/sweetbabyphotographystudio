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

/** What a caller sees when it calls a server function of a feature that is switched off. */
export const OPTION_OFF_MESSAGE = "היכולת הזו כבויה. אפשר להדליק אותה ב״מרכז אפשרויות״ בניהול.";

export class OptionOffError extends Error {
  readonly optionKey: string;
  constructor(optionKey: string) {
    super(OPTION_OFF_MESSAGE);
    this.name = "OptionOffError";
    this.optionKey = optionKey;
  }
}

/**
 * Server-side enforcement of the options center: call it at the top of the server functions of a feature that is
 * switched off by default (modelled on requireOwnerWithOption of the nisan portal). While the option is off the
 * function refuses, even if somebody calls the endpoint directly instead of through the hidden page or menu entry.
 * Only for features whose option defaults to OFF or that did not run before: a read failure falls back to the default,
 * so an OFF-by-default feature stays refused. `db` is optional (tests pass a fake client).
 */
export async function assertOptionOn(key: string, db?: any): Promise<void> {
  if (!(await isSiteOptionOn(key, db))) throw new OptionOffError(key);
}

/** The bots' main instruction text, adapted to the switches (today: no collages while that option is off). */
export async function adaptPromptToOptions(system: string, db?: any): Promise<string> {
  const options = await loadSiteOptions(db);
  return isOptionOn(options, "site_collages") ? system : applyCollagesOffToPrompt(system);
}
