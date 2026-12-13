/**
 * Gallery sign-in codes that can be mailed again unchanged (owner 2026-12-13: "בשליחה חוזרת ישאר אותו קוד פעיל וישלח
 * שוב אותו קוד"). The database keeps only a hash of each code, so the code is not stored: it is derived from the
 * order id and the id of its row with an HMAC keyed by a server-only secret. The same row therefore always gives the
 * same six digits, and nobody without the secret can work a code out.
 */

export async function deriveGalleryCodeWith(secret: string, orderId: string, rowId: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(`gallery-code:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${orderId}:${rowId}`)));
  const n = ((sig[0] << 24) | (sig[1] << 16) | (sig[2] << 8) | sig[3]) >>> 0;
  return String(100000 + (n % 900000));
}

export async function deriveGalleryCode(orderId: string, rowId: string): Promise<string> {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("חסר מפתח חתימה בשרת");
  return deriveGalleryCodeWith(secret, orderId, rowId);
}
