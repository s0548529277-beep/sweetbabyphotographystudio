// ONE place that answers "what name do we show for this WhatsApp number": a name typed by hand first, then the name WhatsApp
// passed with the customer's messages, then the name saved for that number in the studio's records (orders, leads ...).
// Used by the conversation list, the home card, the phone read-aloud, the "unanswered for an hour" mail and the mail screen.
// Read-only and best effort: a failed read just means fewer names. Pure rules: whatsapp-names-resolve.ts / whatsapp-names.ts.
import { combineNames, nameOf } from "@/lib/whatsapp-names-resolve";
import { namesFromMessages, phoneKey, type NameWithSource } from "@/lib/whatsapp-names";
import { loadManualNames } from "@/lib/whatsapp-manual-names.server";
import { lookupSavedNames } from "@/lib/whatsapp-names.server";

type MessageNameRow = { phone: string | null; contact_name?: string | null };

/**
 * phone-key (last 9 digits) -> name + source, only for the phones that have a name somewhere.
 * `knownRows` (newest first) = messages the caller already loaded, so no extra read is needed; without it the newest messages
 * of these numbers that carry a WhatsApp name are read here.
 */
export async function resolveWhatsAppNames(
  phones: Iterable<string | null | undefined>,
  knownRows?: MessageNameRow[],
): Promise<Map<string, NameWithSource>> {
  const list = Array.from(new Set(Array.from(phones).filter((p): p is string => !!p && !!phoneKey(p))));
  if (list.length === 0) return new Map();

  const manual = await loadManualNames();

  let rows: MessageNameRow[] = knownRows ?? [];
  if (!knownRows) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await (supabaseAdmin as any)
        .from("whatsapp_messages")
        .select("phone, contact_name")
        .in("phone", list)
        .not("contact_name", "is", null)
        .order("created_at", { ascending: false })
        .limit(400);
      if (error) throw new Error(error.message);
      rows = (data ?? []) as MessageNameRow[];
    } catch (e) {
      console.warn("[SWEETBABY] whatsapp names: message names read failed", (e as Error)?.message ?? e);
    }
  }
  const fromMessages = namesFromMessages(rows);
  // the (more expensive) record lookup only for numbers nobody named yet
  const need = list.filter((p) => !manual.has(phoneKey(p)) && !fromMessages.has(phoneKey(p)));
  const fromRecords = need.length ? await lookupSavedNames(need) : new Map<string, NameWithSource>();
  return combineNames(list, manual, fromMessages, fromRecords);
}

/** Name + source for one number (null when nobody knows it). */
export async function resolveNameForPhone(phone: string): Promise<NameWithSource | null> {
  const key = phoneKey(phone);
  if (!key) return null;
  // the stored phone format can differ from what was typed (972…, 0…): look the number up in the formats we store
  const variants = Array.from(new Set([phone.trim(), `972${key}`, `0${key}`]));
  const map = await resolveWhatsAppNames(variants);
  return map.get(key) ?? null;
}

export { nameOf };
