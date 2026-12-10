// Plain-language (Hebrew) explanations for the errors Meta's WhatsApp Cloud
// API returns, shared by the sender (whatsapp.server.ts), the webhook status
// handler and the studio alert mail. Pure functions, no server-only imports.
//
// Meta error codes seen in this project's whatsapp_messages.error column:
//   131031 / "Business Account locked"  — the account is restricted (usually until business verification)
//   131047 / "Re-engagement message"    — free-form text outside the 24h customer window; needs an approved template
//   131026                              — the number is not on WhatsApp / cannot receive
//   131049                              — Meta limited the message to protect the ecosystem (marketing quality)

export type WhatsAppFailureKind = "locked" | "window" | "not_on_whatsapp" | "limited" | "template" | "media" | "other";

export function classifyWhatsAppError(raw: string | null | undefined, code?: number | string | null): WhatsAppFailureKind {
  const text = String(raw ?? "").toLowerCase();
  const c = code == null ? "" : String(code);
  if (c === "131031" || text.includes("locked")) return "locked";
  if (c === "131047" || text.includes("re-engagement") || text.includes("24 hour") || text.includes("24h")) return "window";
  if (c === "131026" || text.includes("undeliverable") || text.includes("not a whatsapp")) return "not_on_whatsapp";
  if (c === "131049" || text.includes("ecosystem")) return "limited";
  if (c === "132001" || text.includes("template name") || text.includes("does not exist in")) return "template";
  if (text.includes("media upload") || c === "131053" || text.includes("media file")) return "media";
  return "other";
}

export function explainWhatsAppFailure(raw: string | null | undefined, code?: number | string | null): string {
  switch (classifyWhatsAppError(raw, code)) {
    case "locked":
      return "חשבון הוואטסאפ העסקי נעול או מוגבל על ידי מטא (בדרך כלל עד לסיום אימות העסק). אף הודעה לא תעבור עד שהנעילה תוסר ב-Meta Business Suite.";
    case "window":
      return "עברו יותר מ-24 שעות מאז שהלקוחה כתבה, ולכן אפשר לשלוח לה רק תבנית מאושרת (ולא הודעה רגילה).";
    case "not_on_whatsapp":
      return "המספר לא רשום בוואטסאפ או שאי אפשר לשלוח אליו.";
    case "limited":
      return "מטא הגבילה את ההודעה הזו (הגבלת איכות/שיווק). נסי שוב מאוחר יותר או שלחי תבנית מאושרת.";
    case "template":
      return "התבנית עדיין בבדיקה של מטא (או שהשם לא קיים בשפה שנבחרה). מטא לא מאפשרת לשלוח תבנית לפני שאושרה, ומחזירה את אותה שגיאה גם כשהשם שגוי. בדקי ב-WhatsApp Manager > תבניות הודעה שהסטטוס \"מאושר\".";
    case "media":
      return "וואטסאפ לא קיבלה את הקובץ — הפורמט או הקידוד שלו לא נתמכים אצלה. אם זו הקלטה, הקליטי שוב (הקלטה בפורמט ogg נתמכת) או שלחי קובץ שמע אחר.";
    default:
      return raw ? `השליחה נכשלה: ${raw}` : "השליחה נכשלה מסיבה לא ידועה.";
  }
}

/** Human label for incoming message types the site cannot show or answer. */
export function incomingTypeLabel(type: string): string {
  switch (type) {
    case "audio":
      return "הקלטה קולית";
    case "image":
      return "תמונה";
    case "video":
      return "סרטון";
    case "document":
      return "קובץ";
    case "sticker":
      return "מדבקה";
    case "location":
      return "מיקום";
    case "contacts":
      return "איש קשר";
    case "reaction":
      return "תגובה (אימוג'י)";
    default:
      return "הודעה מסוג לא נתמך";
  }
}

// ---------------------------------------------------------------------------
// Hebrew text for ANY error shown on the WhatsApp admin screen (toasts and failed bubbles).
// Browser / storage / server errors arrive in English ("Failed to fetch", "new row violates
// row-level security policy", ...) and Meta's raw text is appended in English by the sender; the
// main message must always be Hebrew, with the raw English kept only as a small technical suffix.
// ---------------------------------------------------------------------------

function errorText(e: unknown): string {
  if (e == null) return "";
  if (typeof e === "string") return e;
  if (typeof e === "object") {
    const o = e as { message?: unknown; error?: unknown; statusCode?: unknown; status?: unknown };
    const msg = typeof o.message === "string" ? o.message : typeof o.error === "string" ? o.error : "";
    const code = o.statusCode ?? o.status;
    return code != null && msg && !msg.includes(String(code)) ? `${msg} (${String(code)})` : msg;
  }
  return String(e);
}

const HEBREW_RE = /[֐-׿]/;

function technicalSuffix(raw: string): string {
  const tech = raw.replace(/\s+/g, " ").trim().slice(0, 140);
  return tech ? ` (פרטים טכניים: ${tech})` : "";
}

/** Maps a typical English error to a clear Hebrew sentence, or null when it is not a known one. */
function knownEnglishError(raw: string): string | null {
  const t = raw.toLowerCase();
  if (/failed to fetch|networkerror|network error|network request failed|load failed|fetch failed|err_[a-z_]+|timed out|timeout|aborted|connection (reset|closed|refused)|offline/.test(t)) {
    return "החיבור לשרת נחסם או נותק (ייתכן סינון אינטרנט) — נסי שוב";
  }
  if (/\b401\b|\b403\b|jwt|unauthorized|forbidden|row[- ]level security|permission denied|not authorized|invalid token|no authorization/.test(t)) {
    return "אין הרשאה — התחברי מחדש כמנהלת ונסי שוב";
  }
  if (/payload too large|entity too large|exceeded the maximum allowed size|file size|too large|\b413\b/.test(t)) {
    return "הקובץ גדול מדי";
  }
  if (/mime type|not supported|unsupported|invalid file type/.test(t)) {
    return "סוג הקובץ לא נתמך";
  }
  if (/bucket not found/.test(t)) return "אחסון הקבצים לא נמצא באתר — פני לתמיכה";
  if (/already exists|duplicate/.test(t)) return "הקובץ כבר קיים — נסי שוב";
  if (/not connected|missing gateway|missing .*credentials|whatsapp_api_key/.test(t)) {
    return "וואטסאפ עדיין לא מחובר לאתר — חסרים פרטי חיבור";
  }
  if (/131053|131052|media (upload|download) error|could not (download|fetch)|unable to (download|fetch)/.test(t)) {
    return "וואטסאפ לא הצליח להוריד או לקרוא את הקובץ — בדקי שהסוג והגודל מתאימים ונסי שוב";
  }
  return null;
}

/**
 * Hebrew main message for a failed send. Never returns a bare English sentence:
 *  - an already-Hebrew message is kept ("<hebrew> (400: {english})" moves the English into a small technical suffix);
 *  - a known English error becomes a clear Hebrew sentence;
 *  - anything else becomes `fallback` plus the raw text as a small technical suffix.
 */
export function hebrewSendError(e: unknown, fallback = "השליחה נכשלה — נסי שוב"): string {
  const raw = errorText(e).trim();
  if (!raw) return fallback;

  if (HEBREW_RE.test(raw)) {
    // Meta path: "<hebrew explanation> (400: <raw english body>)"
    const meta = raw.match(/^([\s\S]*?)\s*\((\d{3}): ([\s\S]*)\)\s*$/);
    if (meta && HEBREW_RE.test(meta[1])) return `${meta[1].trim()}${technicalSuffix(`${meta[2]}: ${meta[3]}`)}`;
    // Default of explainWhatsAppFailure: "השליחה נכשלה: <english>"
    const prefixed = raw.match(/^(השליחה נכשלה|השליחה בוואטסאפ נכשלה)[.:]\s*([\s\S]+)$/);
    if (prefixed && !HEBREW_RE.test(prefixed[2])) {
      return knownEnglishError(prefixed[2]) ?? `${fallback}${technicalSuffix(prefixed[2])}`;
    }
    return raw;
  }

  return knownEnglishError(raw) ?? `${fallback}${technicalSuffix(raw)}`;
}
