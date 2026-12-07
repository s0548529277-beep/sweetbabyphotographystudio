/**
 * מבצע ניו-בורן 3 שעות (320 ₪) — הכללים בלבד, בלי שום import של שרת, כדי שדף ההזמנה,
 * אשף הצ'אט, הבוטים והבדיקות ישתמשו באותו מקור אחד.
 *
 * הזכאות היא שני תנאים ביחד:
 *  1. זמן: בדיוק 6 חצאי שעה, כולם בתוך 11:00–20:00 (שעת התחלה 11:00 … 17:00).
 *  2. סוג הצילום: הלקוחה בחרה "ניו-בורן" בשאלון תיאום הציפיות («סוג הצילום»).
 * (עד 2026-12-07 המבצע ניתן לכל מי שבחרה 3 שעות בחלון, בלי קשר לסוג הצילום.)
 *
 * מחיר קבוע וסופי: לא משתלב עם קופון, כרטיסייה, הנחה קבועה, קרדיט או קאשבק.
 */

export const NEWBORN_PACKAGE_WINDOW_START = "11:00";
export const NEWBORN_PACKAGE_WINDOW_END = "20:00";
export const NEWBORN_PACKAGE_PRICE = 320;

/** Same sentence everywhere the package is refused a discount / credit / cashback. */
export const NEWBORN_PACKAGE_NO_STACK = "מבצע ניו-בורן 3 שעות הוא מחיר קבוע וסופי — לא משתלב עם קופון, כרטיסייה, הנחה, קרדיט או קאשבק";

/** Shown when the hours fit the package but the shoot type is not newborn. */
export const NEWBORN_PACKAGE_ONLY_NEWBORN = "מבצע ניו-בורן ל-3 שעות (₪320) ניתן רק למי שבחרה ״ניו-בורן״ בתור סוג הצילום בשאלון.";

/** A questionnaire stays valid for this many days (same rule as /studio-rental's "continue to choose a date"). */
export const INTAKE_VALID_DAYS = 90;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** True when the free-text / dropdown shoot type means a newborn shoot ("ניו-בורן", "ניו בורן", "ניוברן", "newborn"). */
export function isNewbornSessionType(sessionType: string | null | undefined): boolean {
  const s = String(sessionType ?? "")
    .toLowerCase()
    .replace(/[\s\-־–—_'"׳״]/g, "");
  return s.includes("ניובורן") || s.includes("ניוברן") || s.includes("newborn");
}

/** Time rule only: 6 half-hour slots fully inside 11:00–20:00. */
export function isNewbornWindow(slots: number, startTime: string): boolean {
  if (slots !== 6) return false;
  const startMin = toMinutes(String(startTime ?? "").slice(0, 5));
  if (!Number.isFinite(startMin)) return false;
  return startMin >= toMinutes(NEWBORN_PACKAGE_WINDOW_START) && startMin + 180 <= toMinutes(NEWBORN_PACKAGE_WINDOW_END);
}

/** Full rule for a NEW booking: the right hours AND a newborn shoot type. */
export function qualifiesForNewbornPackage(slots: number, startTime: string, sessionType: string | null | undefined): boolean {
  return isNewbornWindow(slots, startTime) && isNewbornSessionType(sessionType);
}

/**
 * For a booking that already exists: is it priced as the package at this start time?
 * Judged by the stored `package` ("morning" = the newborn package, the name is kept so nothing stored breaks),
 * never by the hours alone — a regular 3-hour booking has no package price to lose when it is moved.
 */
export function isPricedAsNewbornPackage(row: { package?: string | null; slots: number | string }, startTime: string): boolean {
  return row.package === "morning" && isNewbornWindow(Number(row.slots), startTime);
}

/** The shoot type of a saved questionnaire row, only while the questionnaire is still valid (else ""). */
export function sessionTypeFromIntakeRow(
  row: { payload?: unknown; created_at?: string | null } | null | undefined,
  nowMs: number = Date.now(),
): string {
  if (!row) return "";
  const payload = row.payload && typeof row.payload === "object" ? (row.payload as Record<string, unknown>) : null;
  const type = typeof payload?.sessionType === "string" ? payload.sessionType.trim() : "";
  if (!type) return "";
  const created = row.created_at ? new Date(row.created_at).getTime() : NaN;
  if (!Number.isFinite(created)) return "";
  const age = nowMs - created;
  return age <= INTAKE_VALID_DAYS * 24 * 3600 * 1000 ? type : "";
}
