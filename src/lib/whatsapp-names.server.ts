// Fills in a person's name for a WhatsApp number from the names the STUDIO site already saved (orders, bookings, clients,
// leads, profiles ...). Read-only and best effort: a table that cannot be read is skipped, and when nothing is found the
// screen simply shows the number. Matching is by the last 9 digits of the phone (formats differ between tables).
// The photographer site has the same file with ITS tables (see AGENTS.md); the pure rules are in whatsapp-names.ts.
import { indexNames, phoneKey, type NameRecord } from "@/lib/whatsapp-names";

type Source = { table: string; nameCol: string; phoneCol: string };

/** Most trusted first: real clients (orders, bookings), then client records, accounts, then leads and visitors. */
const SOURCES: Source[] = [
  { table: "newborn_package_orders", nameCol: "contact_name", phoneCol: "contact_phone" },
  { table: "outdoor_package_orders", nameCol: "contact_name", phoneCol: "contact_phone" },
  { table: "studio_custom_orders", nameCol: "contact_name", phoneCol: "contact_phone" },
  { table: "bookings", nameCol: "contact_name", phoneCol: "contact_phone" },
  { table: "orders", nameCol: "contact_name", phoneCol: "contact_phone" },
  { table: "album_orders", nameCol: "contact_name", phoneCol: "contact_phone" },
  { table: "cm_clients", nameCol: "full_name", phoneCol: "phone" },
  { table: "profiles", nameCol: "full_name", phoneCol: "phone" },
  { table: "inquiry_leads", nameCol: "name", phoneCol: "phone" },
  { table: "leads", nameCol: "full_name", phoneCol: "phone" },
  { table: "funnel_leads", nameCol: "name", phoneCol: "phone" },
  { table: "booking_drafts", nameCol: "name", phoneCol: "phone" },
  { table: "waitlist_entries", nameCol: "full_name", phoneCol: "phone" },
  { table: "subscription_requests", nameCol: "full_name", phoneCol: "phone" },
  { table: "visitor_identities", nameCol: "name", phoneCol: "phone" },
];

const ROWS_PER_TABLE = 1000;
const CACHE_MS = 10 * 60 * 1000;

// The list screen refreshes every few seconds; numbers that were already looked up (found or not) are not looked up again
// for ten minutes, so an unnamed number does not cost a round of table reads on every refresh.
const cache = new Map<string, { name: string; at: number }>();

/** phone-key -> saved name, only for the numbers in `phones` that have one in some saved record. */
export async function lookupSavedNames(phones: Iterable<string | null | undefined>): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const now = Date.now();
  const missing = new Set<string>();
  for (const p of phones) {
    const key = phoneKey(p);
    if (!key) continue;
    const hit = cache.get(key);
    if (hit && now - hit.at < CACHE_MS) {
      if (hit.name) result.set(key, hit.name);
    } else {
      missing.add(key);
    }
  }
  if (missing.size === 0) return result;

  let lists: NameRecord[][] = [];
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const settled = await Promise.allSettled(
      SOURCES.map(async (s) => {
        const { data, error } = await (supabaseAdmin as any)
          .from(s.table)
          .select(`${s.nameCol}, ${s.phoneCol}`)
          .not(s.phoneCol, "is", null)
          .order("created_at", { ascending: false })
          .limit(ROWS_PER_TABLE);
        if (error) throw new Error(`${s.table}: ${error.message}`);
        return ((data ?? []) as any[]).map((r) => ({ name: r[s.nameCol], phone: r[s.phoneCol] }) as NameRecord);
      }),
    );
    lists = settled.map((r, i) => {
      if (r.status === "fulfilled") return r.value;
      console.warn("[SWEETBABY] whatsapp name lookup skipped", SOURCES[i].table, r.reason?.message ?? r.reason);
      return [];
    });
  } catch (e) {
    console.error("[SWEETBABY] whatsapp name lookup failed", e);
    return result;
  }

  const found = indexNames(lists, missing);
  for (const key of missing) {
    const name = found.get(key) ?? "";
    cache.set(key, { name, at: now });
    if (name) result.set(key, name);
  }
  return result;
}
