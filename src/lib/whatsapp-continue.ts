// "Continue the conversation on WhatsApp" for the site chat bot (2026-12-13, owner request): the bot may offer a click-to-chat link to the
// studio's WhatsApp line ONLY when the visitor gave a phone number that can plausibly use WhatsApp. Numbers on a certain "kosher line"
// (a filtered phone without WhatsApp / data) never get the offer, and neither do landlines or foreign numbers.
//
// The decision is made here, in code, not by the model: the chat tools return the link only when `canOfferWhatsApp(phone)` is true.
// Identical file in both repos (studio and photographer site) - change both together.
//
// Kosher ranges: the rabbinical communications committee gives every cellular company its own prefixes for kosher lines, and a kosher
// number can only be ported to another kosher range. Only prefixes that several independent lists agree on are included
// (he.wikipedia "קידומת טלפון בישראל" / "סלולרי כשר", cellularisrael.helpjuice.com kosher table, kavyashir.co.il, tchumim.com,
// prog.co.il thread "055-67 זה מספר כשר"). 055-76 and 055-91 are deliberately NOT here (they are not committee ranges).
// Absence from this list does NOT prove a number is not kosher (new ranges are added); the bot therefore words the offer softly.

/** Local 10-digit form (05XXXXXXXX) of an Israeli mobile number, or null when it is not one. */
export function normalizeIsraeliMobile(phone: string): string | null {
  let d = String(phone ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("972")) d = "0" + d.slice(3);
  if (/^5\d{8}$/.test(d)) d = "0" + d; // typed without the leading zero
  return /^05\d{8}$/.test(d) ? d : null;
}

/** Local-number prefixes (digits only, no dashes) of the kosher ranges, by carrier. */
export const KOSHER_PREFIXES: readonly string[] = [
  "05041", // Pelephone
  "05271", "05276", // Cellcom
  "05331", "05341", "05351", // Hot Mobile
  "05484", "05485", // Partner
  "05532", // Free Telecom (x2one)
  "05552", // Anatel
  "05567", "055400", "055401", "055402", "055403", // Rami Levy / Milsa
  "05832", // Golan Telecom
];

/** True only for an Israeli mobile number that sits in a known kosher range. */
export function isCertainlyKosherPhone(phone: string): boolean {
  const n = normalizeIsraeliMobile(phone);
  return !!n && KOSHER_PREFIXES.some((p) => n.startsWith(p));
}

/** The bot may offer WhatsApp: a valid Israeli mobile number that is not on a kosher line. */
export function canOfferWhatsApp(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const n = normalizeIsraeliMobile(phone);
  return !!n && !isCertainlyKosherPhone(n);
}

/** The studio's WhatsApp line, 053-418-1051 (international form for wa.me). */
export const WHATSAPP_CONTINUE_LINE = "972534181051";

/** Click-to-chat link to the studio's WhatsApp line with a short opening message already typed. */
export function whatsappContinueUrl(text: string): string {
  return `https://wa.me/${WHATSAPP_CONTINUE_LINE}?text=${encodeURIComponent(text.slice(0, 300))}`;
}
