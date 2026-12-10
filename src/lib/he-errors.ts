/**
 * Every message the visitor, the customer or the owner sees must be in Hebrew.
 * Supabase / auth / storage / network errors arrive in English, so they are
 * translated here before they reach a toast or an error line.
 *
 * `heError(err, fallback)` accepts an Error, a string, a Supabase error object
 * ({ message }) or a zod issue list, and always returns Hebrew text.
 */
const MAP: Array<[RegExp, string]> = [
  [/user already registered|already registered/i, "כתובת המייל כבר רשומה במערכת — אפשר להתחבר או לאפס סיסמה."],
  [/invalid login credentials/i, "המייל או הסיסמה שגויים."],
  [/email not confirmed/i, "המייל עדיין לא אומת. בדקי את תיבת הדואר."],
  [/password should be at least (\d+)/i, "הסיסמה קצרה מדי — נדרשים לפחות 6 תווים."],
  [/password.*(weak|pwned|easy to guess|known to be)/i, "הסיסמה חלשה מדי — בחרי סיסמה אחרת."],
  [/unable to validate email address|invalid email/i, "כתובת המייל אינה תקינה."],
  [/for security purposes.*(\d+) seconds/i, "נשלחה בקשה לאחרונה — נסי שוב בעוד כמה שניות."],
  [/email rate limit exceeded|over_email_send_rate_limit/i, "נשלחו יותר מדי מיילים — נסי שוב מאוחר יותר."],
  [/rate limit|too many requests|\b429\b/i, "יותר מדי ניסיונות בזמן קצר — נסי שוב בעוד רגע."],
  [/user not found/i, "המשתמש לא נמצא."],
  [/new password should be different/i, "הסיסמה החדשה חייבת להיות שונה מהקודמת."],
  [/token has expired|invalid token|otp_expired/i, "הקישור פג תוקף — יש לבקש קישור חדש."],
  [/anonymous sign-ins are disabled/i, "כניסת אורח אינה זמינה כרגע."],
  [/payload too large|request entity too large|file.*too large|exceeds the maximum allowed size|\b413\b/i, "הקובץ גדול מדי."],
  [/mime type .* is not supported|invalid mime|unsupported (media|file) type|unsupported file/i, "סוג הקובץ אינו נתמך."],
  [/bucket not found/i, "מקום האחסון לא נמצא — פני אלינו ונטפל בזה."],
  [/row-level security|violates row level|\brls\b/i, "אין הרשאה לפעולה זו."],
  [/load failed|networkerror|network request failed|network|fetch failed|failed to fetch|err_internet|connection (reset|refused|closed)/i, "בעיית תקשורת — נסי שוב."],
  [/unsupported provider/i, "אמצעי ההתחברות אינו זמין כרגע."],
  [/permission denied|not authorized|unauthorized|unauthenticated|forbidden|\bjwt\b|\b401\b|\b403\b/i, "אין הרשאה לפעולה זו."],
  [/duplicate key|already exists|unique constraint/i, "הרשומה כבר קיימת."],
  [/violates foreign key|foreign key constraint/i, "הפעולה לא אפשרית כי הרשומה מקושרת לנתונים אחרים."],
  [/violates not-null|null value in column/i, "חסר שדה חובה."],
  [/not found|no rows|does not exist|\b404\b/i, "לא נמצא."],
  [/timeout|timed out|deadline exceeded|\b504\b|\b408\b/i, "הפעולה ארכה זמן רב מדי — נסי שוב."],
  [/internal server error|bad gateway|service unavailable|\b50[0-3]\b/i, "תקלה זמנית בשרת — נסי שוב בעוד רגע."],
  [/not whatsapp-enabled|not a whatsapp user/i, "המספר הזה לא רשום בוואטסאפ."],
];

const HEBREW = /[֐-׿]/;

/** Pulls a text out of an Error, a string, `{ message }` or a zod issue list. */
function rawMessage(err: unknown): string {
  if (!err) return "";
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message || "";
  if (typeof err === "object") {
    const o = err as { message?: unknown; error?: unknown; issues?: unknown };
    if (typeof o.message === "string" && o.message) return o.message;
    if (typeof o.error === "string" && o.error) return o.error;
    if (Array.isArray(o.issues)) {
      const m = (o.issues as Array<{ message?: unknown }>).map((i) => (typeof i?.message === "string" ? i.message : "")).find(Boolean);
      if (m) return m;
    }
  }
  return "";
}

/** zod / server-function validation errors arrive as a JSON string of issues. */
function fromIssueJson(raw: string): string {
  const t = raw.trim();
  if (!t.startsWith("[") && !t.startsWith("{")) return raw;
  try {
    const parsed = JSON.parse(t);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.issues) ? parsed.issues : [];
    const m = list.map((i: { message?: unknown }) => (typeof i?.message === "string" ? i.message : "")).find(Boolean);
    return m || raw;
  } catch {
    return raw;
  }
}

/** Returns a Hebrew message for any error / string coming from the backend. */
export function heError(err: unknown, fallback = "משהו השתבש — נסי שוב."): string {
  const raw = fromIssueJson(rawMessage(err));
  if (!raw) return fallback;
  // Text that is already Hebrew (our own messages) is shown as is.
  if (HEBREW.test(raw)) return raw;
  for (const [re, he] of MAP) if (re.test(raw)) return he;
  // Any leftover English-only text is replaced — the site is Hebrew only.
  return fallback;
}

/** Same as `heError`, for code that prefers a descriptive name. */
export const hebrewErrorMessage = heError;

/** Hebrew text for a failed sign-in / sign-up (never the raw English line). */
export function hebrewAuthError(err: unknown): string {
  return heError(err, "ההתחברות נכשלה — נסי שוב.");
}
