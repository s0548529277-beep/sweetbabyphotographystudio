// Pure glue for "which name do we show for this WhatsApp number" — studio only (the shared rules are in whatsapp-names.ts).
// The reads of messages / saved records / manual names are in whatsapp-names-resolve.server.ts; tests in whatsapp-names-resolve.test.ts.
import { cleanName, phoneKey, resolveNameWithSource, type NameWithSource } from "./whatsapp-names";

/** phone-key -> name + source for every given phone that has one (manual name > WhatsApp name > saved record). */
export function combineNames(
  phones: Iterable<string | null | undefined>,
  manual: Map<string, string>,
  fromMessages: Map<string, string>,
  fromRecords: Map<string, NameWithSource>,
): Map<string, NameWithSource> {
  const out = new Map<string, NameWithSource>();
  for (const p of phones) {
    const key = phoneKey(p);
    if (!key || out.has(key)) continue;
    const r = resolveNameWithSource(p, manual, fromMessages, fromRecords);
    if (r) out.set(key, r);
  }
  return out;
}

/** The name for a phone out of a combineNames map, or null. */
export function nameOf(map: Map<string, NameWithSource>, phone: string | null | undefined): string | null {
  return map.get(phoneKey(phone))?.name ?? null;
}

/** First word of a name ("אורית עשור" -> "אורית"); "" for an empty name. */
export function firstWordOf(name: string | null | undefined): string {
  const n = cleanName(name);
  return n ? n.split(" ")[0] : "";
}

/**
 * Phone filters for the saved MANUAL names that contain the search words (so searching "אורית" also finds the chat of a number
 * that was named by hand — the messages themselves never carry that name). Returns phone-keys (last 9 digits), at most `max`.
 */
export function manualNameMatches(term: string, manual: Map<string, string>, max = 5): string[] {
  const t = (term ?? "").trim().toLowerCase();
  if (t.length < 2) return [];
  const out: string[] = [];
  for (const [key, name] of manual) {
    if (name.toLowerCase().includes(t)) out.push(key);
    if (out.length >= max) break;
  }
  return out;
}
