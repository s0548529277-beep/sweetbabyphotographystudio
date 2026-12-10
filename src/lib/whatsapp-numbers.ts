// Plain constants (no `.server` suffix, like voice-bot-options.ts) so both
// the admin WhatsApp screen (client) and the webhook/admin server functions
// can import the same business-number labels without pulling server-only
// code into the client bundle.
//
// 2026-12-07: the studio's WhatsApp connection now is the 053-418-1051 line (Meta account "Lovable Labs"), so it is
// the first entry and the default tag of every message sent from the admin / the bot.
// 2026-12-10: the old 058 line was removed (its conversations were deleted at the owner's request, backup in the
// database schema `backup`). Receiving tags every incoming message/status with the number Meta says it was sent to
// (value.metadata.display_phone_number in the webhook payload). Sending FROM another number would need that number's
// own connection, which a project cannot have next to this one (one connection per project in Lovable).
// The conversation table is also mirrored with the photographer site (see drizzle/migrations/0057), so the same 053
// label is used on both sites.
export type BusinessNumberId = "main" | "booking";

export const BUSINESS_NUMBERS: { id: BusinessNumberId; label: string; digits: string }[] = [
  { id: "main", label: "קו ראשי (053)", digits: "972534181051" },
  { id: "booking", label: "קו הזמנות (054)", digits: "972548529277" },
];

// The number of the working connector — tags outgoing admin-sent and bot messages.
export const DEFAULT_BUSINESS_PHONE = BUSINESS_NUMBERS[0].digits;

function lastDigits(s: string, n = 9): string {
  return s.replace(/\D/g, "").slice(-n);
}

/** Matches a phone string (any formatting — "+972 54-852-9277", "972548529277", …) to one of BUSINESS_NUMBERS by its last 9 digits (the local number without country code), so formatting differences from Meta's payload don't break the match. */
export function labelForBusinessPhone(phone?: string | null): string | undefined {
  if (!phone) return undefined;
  const target = lastDigits(phone);
  if (!target) return undefined;
  return BUSINESS_NUMBERS.find((b) => lastDigits(b.digits) === target)?.label;
}

/** A readable name for any business number: its label when known, else the number in local format ("053-418-1051"). */
export function businessPhoneName(phone?: string | null): string | undefined {
  if (!phone) return undefined;
  const known = labelForBusinessPhone(phone);
  if (known) return known;
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("972") && digits.length === 12) {
    return `0${digits.slice(3, 5)}-${digits.slice(5, 8)}-${digits.slice(8)}`;
  }
  return phone;
}

/** Orders business numbers the way BUSINESS_NUMBERS lists them (053 first); numbers that are not listed come last, in their given order. Duplicates (same last 9 digits) are dropped. */
export function orderBusinessPhones(phones: Iterable<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const p of phones) {
    if (!p) continue;
    const key = lastDigits(p);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    list.push(p);
  }
  const rank = (p: string) => {
    const i = BUSINESS_NUMBERS.findIndex((b) => lastDigits(b.digits) === lastDigits(p));
    return i === -1 ? BUSINESS_NUMBERS.length : i;
  };
  return list
    .map((p, i) => ({ p, i }))
    .sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i)
    .map((x) => x.p);
}

/** Converts common Israeli phone input shapes ("054-123-4567", "0541234567", "+972 54-123-4567") to the digits-only, country-code-prefixed format sendWhatsAppText/sendWhatsAppTemplate require (e.g. "972541234567") — no "+", no leading "0". */
export function toWhatsAppPhone(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.startsWith("972")) return digits;
  if (digits.startsWith("0")) return `972${digits.slice(1)}`;
  return `972${digits}`;
}
