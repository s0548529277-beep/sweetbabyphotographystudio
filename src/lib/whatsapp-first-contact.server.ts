// "Is this the very first message of this customer?" — used to mail Michal ONLY when a NEW customer writes for the first time
// (option "whatsapp_new_customer_mail"). Server only; best effort: any doubt or error answers false, so no mail is sent by mistake.

/**
 * True when `waMessageId` is the OLDEST message stored for this number (any direction, matched by the last 9 digits, so a
 * number written 0523… or 97252… is the same person). The message must already be saved. Messages mirrored from the other
 * site count too, so a customer the studio already talked to is not "new". Of several messages that arrive together
 * (an album of photos) only the oldest one is the first.
 */
export async function isFirstContact(db: any, phone: string, waMessageId: string): Promise<boolean> {
  try {
    const key = String(phone ?? "").replace(/\D/g, "").slice(-9);
    if (key.length < 7 || !waMessageId) return false;
    const { data, error } = await db
      .from("whatsapp_messages")
      .select("wa_message_id")
      .like("phone", `%${key}`)
      .order("created_at", { ascending: true })
      .limit(1);
    if (error) return false;
    const first = Array.isArray(data) ? data[0] : null;
    return !!first && first.wa_message_id === waMessageId;
  } catch (e) {
    console.warn("[SITE] whatsapp first-contact check failed, no mail", (e as Error)?.message ?? e);
    return false;
  }
}
