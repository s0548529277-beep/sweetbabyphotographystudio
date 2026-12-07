// Plain constants (no `.server` suffix, like voice-bot-options.ts) so both
// the admin WhatsApp screen (client) and the webhook/admin server functions
// can import the same business-number labels without pulling server-only
// code into the client bundle.
//
// 2026-12-07: the studio's WhatsApp connection now is the 053-418-1051 line (Meta account "Lovable Labs"), so it is
// the first entry and the default tag of every message sent from the admin / the bot. The old 058 line stays listed
// only so the history of old conversations keeps its label. Receiving tags every incoming message/status with the
// number Meta says it was sent to (value.metadata.display_phone_number in the webhook payload). Sending FROM another
// number would need that number's own connection, which a project cannot have next to this one (one connection per
// project in Lovable).
export type BusinessNumberId = "main" | "old" | "booking";

export const BUSINESS_NUMBERS: { id: BusinessNumberId; label: string; digits: string }[] = [
  { id: "main", label: "קו וואטסאפ עסקי (053)", digits: "972534181051" },
  { id: "old", label: "קו ישן (058)", digits: "972583270184" },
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

/** Converts common Israeli phone input shapes ("054-123-4567", "0541234567", "+972 54-123-4567") to the digits-only, country-code-prefixed format sendWhatsAppText/sendWhatsAppTemplate require (e.g. "972541234567") — no "+", no leading "0". */
export function toWhatsAppPhone(input: string): string {
  const digits = input.replace(/\D/g, "");
  if (digits.startsWith("972")) return digits;
  if (digits.startsWith("0")) return `972${digits.slice(1)}`;
  return `972${digits}`;
}
