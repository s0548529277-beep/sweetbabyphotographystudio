// Pure helpers for showing the PERSON'S NAME next to the phone number in the WhatsApp admin screens.
// The same file lives in both repos (studio + photographer site) — keep them byte-identical.
// No I/O here; the table lookup is in whatsapp-names.server.ts. Rules are tested in whatsapp-names.test.ts.

/** Last 9 digits of a phone in any format ("+972 52-397-5659", "972523975659", "0523975659") — the matching key. "" when it is not a usable number ("unknown", too short). */
export function phoneKey(phone: string | null | undefined): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-9) : "";
}

/** Israeli local format for display: 972523975659 -> 052-397-5659; any other number is returned as it is. */
export function formatPhoneLocal(phone: string | null | undefined): string {
  const raw = (phone ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("972") && digits.length === 12) return `0${digits.slice(3, 5)}-${digits.slice(5, 8)}-${digits.slice(8)}`;
  if (digits.startsWith("0") && digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  return raw;
}

const GENERIC_NAMES = new Set([
  "whatsapp business",
  "whatsapp",
  "unknown",
  "undefined",
  "null",
  "guest",
  "לקוח",
  "לקוחה",
  "לקוח/ה",
  "אורח",
  "אורחת",
  "בדיקה",
]);

/** Cleans a saved name (spaces, odd marks); returns "" when it is empty, a generic placeholder ("WhatsApp Business", "לקוחה") or only a phone number / digits. */
export function cleanName(name: string | null | undefined): string {
  const n = (name ?? "")
    .replace(/[‎‏‪-‮]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!n) return "";
  if (GENERIC_NAMES.has(n.toLowerCase())) return "";
  // a "name" that is really a phone number (or e-mail) tells the reader nothing the number does not already say
  if (/^[+\d\s\-().]+$/.test(n)) return "";
  if (/^\S+@\S+$/.test(n)) return "";
  return n;
}

/** True when the string is a usable person name (see cleanName). */
export function isUsableName(name: string | null | undefined): boolean {
  return cleanName(name) !== "";
}

/**
 * Name for each phone from the WhatsApp messages themselves: any message of that number that carries a real
 * `contact_name` (not only the newest row). `rows` newest first — the newest real name wins.
 */
export function namesFromMessages(rows: Array<{ phone: string | null; contact_name?: string | null }>): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of rows) {
    const key = phoneKey(r.phone);
    if (!key || out.has(key)) continue;
    const n = cleanName(r.contact_name);
    if (n) out.set(key, n);
  }
  return out;
}

/** One saved record with a person's name and phone (from a customer / lead / order / booking table). */
export type NameRecord = { phone: string | null | undefined; name: string | null | undefined };

/**
 * Builds phone-key -> name from saved records. `lists` are given in PRIORITY order (most trusted table first, inside a
 * table newest first): the first usable name for a number wins. Only the keys in `wanted` are kept (when given).
 */
export function indexNames(lists: NameRecord[][], wanted?: Set<string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const list of lists) {
    for (const rec of list) {
      const key = phoneKey(rec.phone);
      if (!key || out.has(key)) continue;
      if (wanted && !wanted.has(key)) continue;
      const n = cleanName(rec.name);
      if (n) out.set(key, n);
    }
  }
  return out;
}

/** Final name for a number: the name on its WhatsApp messages first, then the saved customer records, else "" (the screen then shows the number only). */
export function displayNameFor(phone: string | null | undefined, fromMessages: Map<string, string>, fromRecords: Map<string, string>): string {
  const key = phoneKey(phone);
  if (!key) return "";
  return fromMessages.get(key) ?? fromRecords.get(key) ?? "";
}

/** Text the search box matches for a conversation: name, number as stored, local format and the 0-prefixed form people type. */
export function searchHaystack(name: string, phone: string | null | undefined): string {
  const key = phoneKey(phone);
  return `${name} ${phone ?? ""} ${formatPhoneLocal(phone)} ${key ? `0${key}` : ""}`.toLowerCase();
}
