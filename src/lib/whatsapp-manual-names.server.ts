// Names the owner typed by hand for a WhatsApp number (one JSON map in app_settings, no migration).
// Same file in both repos (byte-identical). Pure rules + tests: whatsapp-names.ts / whatsapp-names.test.ts.
import { MANUAL_NAMES_KEY, parseManualNames, withManualName } from "@/lib/whatsapp-names";

/** phone-key -> manual name. Best effort: a read error gives an empty map (the screen just shows the other names). */
export async function loadManualNames(): Promise<Map<string, string>> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", MANUAL_NAMES_KEY).maybeSingle();
    if (error) throw new Error(error.message);
    return parseManualNames((data?.value as string | null | undefined) ?? null);
  } catch (e) {
    console.warn("[WA-NAMES] manual names read failed", (e as Error)?.message ?? e);
    return new Map();
  }
}

/** Sets (or, with an empty name, removes) the manual name of a number. Read-modify-write; admin use only, low volume. Throws on failure. */
export async function saveManualName(phone: string, name: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { data, error } = await db.from("app_settings").select("value").eq("key", MANUAL_NAMES_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  const next = withManualName((data?.value as string | null | undefined) ?? null, phone, name, new Date().toISOString());
  const { error: upErr } = await db.from("app_settings").upsert({ key: MANUAL_NAMES_KEY, value: next }, { onConflict: "key" });
  if (upErr) throw new Error(upErr.message);
}
