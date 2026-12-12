// Fills in a person's name for a WhatsApp number from the names the STUDIO site already saved (orders, bookings, clients,
// leads, profiles ...). Read-only and best effort: a table that cannot be read is skipped, and when nothing is found the
// screen simply shows the number. Matching is by the last 9 digits of the phone (formats differ between tables).
// The photographer site has the same file with ITS tables (see AGENTS.md); the pure rules are in whatsapp-names.ts.
import { indexNamesWithSource, phoneKey, type LabeledNameRecords, type NameRecord, type NameWithSource } from "@/lib/whatsapp-names";

/** `label` = the short Hebrew text shown as the name's source ("הזמנת ניו-בורן" ...). */
type Source = { table: string; nameCol: string; phoneCol: string; label: string };

/** Most trusted first: real clients (orders, bookings), then client records, accounts, then leads and visitors. */
const SOURCES: Source[] = [
  { table: "newborn_package_orders", nameCol: "contact_name", phoneCol: "contact_phone", label: "הזמנת ניו-בורן" },
  { table: "outdoor_package_orders", nameCol: "contact_name", phoneCol: "contact_phone", label: "הזמנת צילומי חוץ" },
  { table: "studio_custom_orders", nameCol: "contact_name", phoneCol: "contact_phone", label: "חבילה מותאמת" },
  { table: "bookings", nameCol: "contact_name", phoneCol: "contact_phone", label: "הזמנת סטודיו" },
  { table: "orders", nameCol: "contact_name", phoneCol: "contact_phone", label: "הזמנת אביזרים" },
  { table: "album_orders", nameCol: "contact_name", phoneCol: "contact_phone", label: "הזמנת אלבום" },
  { table: "cm_clients", nameCol: "full_name", phoneCol: "phone", label: "לקוחה ביומן" },
  { table: "profiles", nameCol: "full_name", phoneCol: "phone", label: "פרופיל באתר" },
  { table: "inquiry_leads", nameCol: "name", phoneCol: "phone", label: "פנייה" },
  { table: "leads", nameCol: "full_name", phoneCol: "phone", label: "ליד" },
  { table: "funnel_leads", nameCol: "name", phoneCol: "phone", label: "ליד ממשפך" },
  { table: "booking_drafts", nameCol: "name", phoneCol: "phone", label: "הזמנה שלא הושלמה" },
  { table: "waitlist_entries", nameCol: "full_name", phoneCol: "phone", label: "רשימת המתנה" },
  { table: "subscription_requests", nameCol: "full_name", phoneCol: "phone", label: "בקשת מנוי" },
  { table: "visitor_identities", nameCol: "name", phoneCol: "phone", label: "מבקרת באתר" },
];

const ROWS_PER_TABLE = 1000;
const CACHE_MS = 10 * 60 * 1000;

// The list screen refreshes every few seconds; numbers that were already looked up (found or not) are not looked up again
// for ten minutes, so an unnamed number does not cost a round of table reads on every refresh.
const cache = new Map<string, { value: NameWithSource | null; at: number }>();

/** phone-key -> saved name + the Hebrew label of the table it came from, only for the numbers in `phones` that have one in some saved record. */
export async function lookupSavedNames(phones: Iterable<string | null | undefined>): Promise<Map<string, NameWithSource>> {
  const result = new Map<string, NameWithSource>();
  const now = Date.now();
  const missing = new Set<string>();
  for (const p of phones) {
    const key = phoneKey(p);
    if (!key) continue;
    const hit = cache.get(key);
    if (hit && now - hit.at < CACHE_MS) {
      if (hit.value) result.set(key, hit.value);
    } else {
      missing.add(key);
    }
  }
  if (missing.size === 0) return result;

  let lists: LabeledNameRecords[] = [];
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
      if (r.status === "fulfilled") return { label: SOURCES[i].label, records: r.value };
      console.warn("[SWEETBABY] whatsapp name lookup skipped", SOURCES[i].table, r.reason?.message ?? r.reason);
      return { label: SOURCES[i].label, records: [] };
    });
  } catch (e) {
    console.error("[SWEETBABY] whatsapp name lookup failed", e);
    return result;
  }

  const found = indexNamesWithSource(lists, missing);
  for (const key of missing) {
    const value = found.get(key) ?? null;
    cache.set(key, { value, at: now });
    if (value) result.set(key, value);
  }
  return result;
}
