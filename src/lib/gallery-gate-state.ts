/**
 * State helpers of the gallery sign-in gate (the email-code step of /newborn/gallery/$token and /outdoor/gallery/$token).
 *
 * Owner report 2026-12-13: "הממשק שלי מעצבן, של ChikTime פשוט וקל יותר" and "עד שאני חוזרת מהמייל הוא לא נותן לכתוב את
 * הקוד — היציאה מהחלון מפסיקה אפשרות להשים קוד". Cause: the "code was sent" step lived only in React state, so leaving the
 * page to read the mail (the mobile browser drops the tab) brought her back to step 1, and asking again made the first
 * code useless. These pure helpers keep the step in the browser's storage for as long as the code lives, and read the
 * one-tap link of the code mail (`?code=123456`).
 */

export const GALLERY_CODE_MINUTES = 15;

/** Minimal storage shape (window.localStorage fits; tests pass a Map-backed one). */
export type GateStorage = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

const pendingKey = (token: string) => `sb-gallery-pending:${token}`;

export type PendingCode = { maskedEmail: string | null; sentAt: number };

/** Remembers that a code was mailed for this gallery link. Never throws (private mode etc.). */
export function rememberCodeSent(storage: GateStorage | null, token: string, maskedEmail: string | null, now = Date.now()): void {
  try {
    storage?.setItem(pendingKey(token), JSON.stringify({ maskedEmail, sentAt: now } satisfies PendingCode));
  } catch {
    /* she simply sees step 1 again */
  }
}

/** The code step to restore, or null when nothing was sent / the code has expired. */
export function readPendingCode(storage: GateStorage | null, token: string, now = Date.now()): PendingCode | null {
  try {
    const raw = storage?.getItem(pendingKey(token));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<PendingCode>;
    if (typeof v.sentAt !== "number") return null;
    if (now - v.sentAt > GALLERY_CODE_MINUTES * 60_000) {
      storage?.removeItem(pendingKey(token));
      return null;
    }
    return { maskedEmail: typeof v.maskedEmail === "string" ? v.maskedEmail : null, sentAt: v.sentAt };
  } catch {
    return null;
  }
}

export function clearPendingCode(storage: GateStorage | null, token: string): void {
  try {
    storage?.removeItem(pendingKey(token));
  } catch {
    /* ignore */
  }
}

/** The 6-digit code carried by the mail's "כניסה לגלריה" button (`?code=123456`), else null. */
export function codeFromSearch(search: string): string | null {
  const m = /[?&]code=(\d{6})(?:&|$)/.exec(search);
  return m ? m[1] : null;
}

/** The same address without the `code` parameter (so a reload or a shared screenshot does not keep it). */
export function withoutCodeParam(search: string): string {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  params.delete("code");
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}
