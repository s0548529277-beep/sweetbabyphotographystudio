// Classification of a WhatsApp conversation by the studio bot (2026-12-10).
//
// Since the photographer site's bot was switched off, ONLY the studio bot answers WhatsApp, and one number carries
// three different worlds: the studio (studio / props rental), Michal's photography, and private messages from family,
// friends and suppliers. The bot decides which world a conversation belongs to inside the SAME AI turn that writes the
// answer (no second AI call): the model ends its answer with a line `[[סוג: סטודיו|צילום|אישי|לא ברור]]` which is cut
// before anything is sent, exactly like the `[[סיכום: …]]` line of the file turns.
//
//  - "אישי"    -> nothing is sent (the message is not a customer's)
//  - "לא ברור" -> the answer itself is one short clarifying question
//  - the latest kind per phone is kept in `app_settings` (small map, 500 phones) and shown as a tag in /admin/whatsapp
//
// Pure module (no I/O) so it can be tested and imported from the admin screen.

export const CONVERSATION_KINDS = ["studio", "photo", "personal", "unclear"] as const;
export type ConversationKind = (typeof CONVERSATION_KINDS)[number];

export const CONVERSATION_KIND_LABELS: Record<ConversationKind, string> = {
  studio: "סטודיו",
  photo: "צילום",
  personal: "אישי",
  unclear: "לא ברור",
};

/** app_settings key of the per-phone map. */
export const KIND_STATE_KEY = "whatsapp_conversation_kinds";
export const MAX_KIND_PHONES = 500;

/**
 * Appended to the bot's system prompt on every turn (text and file turns alike). It only ADDS rules: prices, the
 * photographer-price rule (name + phone + e-mail first), home visits and everything else stay in SYSTEM.
 * The topics follow the e-mail draft assistant (email-drafts.server.ts: topic studio / props = "סטודיו", newborn /
 * birth_basket / upsherin / family / outdoor = "צילום", everything else that is not a client = "אישי").
 */
export const CONVERSATION_KIND_NOTE = `

סיווג השיחה (פנימי — הלקוחה לא רואה אותו): בסוף כל תשובה שלך הוסיפי שורה אחרונה אחת בדיוק, באחד מארבעת הצורות: [[סוג: סטודיו]] או [[סוג: צילום]] או [[סוג: אישי]] או [[סוג: לא ברור]] (ערך אחד בלבד, בלי הסברים). השורה נמחקת לפני השליחה.
- סטודיו = השכרת הסטודיו או אביזרים: זמינות, מחיר, הזמנה קיימת, שינוי או ביטול, איסוף והחזרת אביזרים, הגעה וכניסה לסטודיו, קוד דלת, תשלום מקדמה, חדר משפחה, ציוד והדרכה.
- צילום = מי שרוצה שמיכל סיבוני תצלם אותה: ניו בורן, סל לידה, חלאקה, גיל שנה, סמאש קייק, צילומי חוץ או משפחה, חבילות ומחירון צילום, או בקשה לצילום בבית הלקוחה. בצילום חלים כללי הצילום שבהוראות: אין מחיר פומבי, מבקשים שם, טלפון ואימייל וממשיכים לפי הכלל הקיים.
- אישי = לא לקוחה: משפחה, חברות, קולגות, ספקים, שליחים, או הודעה שברור שנכתבה לאדם פרטי ולא לעסק. הודעה כזו לא נשלחת לשום מענה: כתבי רק את השורה [[סוג: אישי]] ושום טקסט אחר. סווגי "אישי" רק כשזה ברור מאוד. כל שאלה או בקשה שנשמעת כשל לקוחה — לא אישי. הודעה קצרה וסתמית ("היי", "מה נשמע", "אפשר לשאול משהו?") ממספר שאין עליו הקשר היא "לא ברור" ולא "אישי".
- לא ברור = אי אפשר להבין לאיזה שירות היא פונה (סטודיו, אביזרים או צילום של מיכל). אז התשובה כולה היא שאלת הבהרה אחת קצרה וחמה, למשל "את מחפשת שמיכל תצלם אותך, לשכור את הסטודיו לצילום עצמאי, או לשכור אביזרים?", ובסוף [[סוג: לא ברור]]. אל תנחשי ואל תתני מחיר, זמינות או פרטים עד שהיא עונה.
- אם סווגה השיחה קודם ומה שנכתב עכשיו עדיין מתאים — שמרי על אותו סיווג. אם הנושא התחלף באמצע — סווגי לפי מה שהיא שואלת עכשיו.
- בכל סוג: לא ממציאים מחיר, זמינות, שעה פנויה או פרט שאין בהוראות או בכלים (בדקי בכלים). קוד הדלת של הסטודיו אין לך גישה אליו — הוא נשלח ללקוחה במייל האישור אחרי אישור ההזמנה; אל תמציאי קוד, ואם היא מבקשת קוד או נתקעה בכניסה והיא לא מצליחה לפתור לבד — הפני אותה בחמימות לטלפון 054-8529277.`;

const KIND_RE = /\[\[\s*סוג\s*:([\s\S]*?)\]\]/g;
const OPEN_KIND_RE = /\[\[\s*סוג\s*:[\s\S]*$/;

/**
 * Maps the text inside the tag to a kind. Returns null for anything that is not exactly one kind (an empty value, the
 * template echoed back "סטודיו|צילום|…", two kinds at once), so a bad tag never silences or mislabels a conversation.
 */
export function kindFromLabel(value: string): ConversationKind | null {
  const v = value
    .replace(/["'״׳`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!v) return null;
  const found = new Set<ConversationKind>();
  if (/לא\s*ברור|unclear/i.test(v)) found.add("unclear");
  const rest = v.replace(/לא\s*ברור|unclear/gi, " ");
  if (/סטודיו|studio/i.test(rest)) found.add("studio");
  if (/צילום|photo/i.test(rest)) found.add("photo");
  if (/אישי|personal/i.test(rest)) found.add("personal");
  return found.size === 1 ? [...found][0] : null;
}

/** Cuts the `[[סוג: …]]` line out of the model's answer and returns the (last valid) kind it named. */
export function extractConversationKind(text: string): { reply: string; kind: ConversationKind | null } {
  let kind: ConversationKind | null = null;
  for (const m of text.matchAll(KIND_RE)) {
    const k = kindFromLabel(m[1]);
    if (k) kind = k;
  }
  const reply = text.replace(KIND_RE, "").replace(OPEN_KIND_RE, "").replace(/\n{3,}/g, "\n\n").trim();
  return { reply, kind };
}

// ---- the per-phone map ---------------------------------------------------------------------------------------------

export type KindEntry = { kind: ConversationKind; at: string };
export type KindState = Record<string, KindEntry>;

/** Same key everywhere (bot, route, admin list): the last 9 digits, so "+972 50-123-4567" and "972501234567" match. */
export function kindKey(phone: string | null | undefined): string {
  return String(phone ?? "").replace(/\D/g, "").slice(-9);
}

export function parseKindState(raw: unknown): KindState {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: KindState = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const e = v as { kind?: unknown; at?: unknown } | null;
    if (!e || typeof e !== "object") continue;
    if (!CONVERSATION_KINDS.includes(e.kind as ConversationKind)) continue;
    out[k] = { kind: e.kind as ConversationKind, at: typeof e.at === "string" ? e.at : "" };
  }
  return out;
}

/** Returns a NEW state with this phone's kind set, trimmed to the newest `max` phones. */
export function withKind(
  state: KindState,
  phone: string,
  kind: ConversationKind,
  now: Date = new Date(),
  max: number = MAX_KIND_PHONES,
): KindState {
  const key = kindKey(phone);
  if (!key) return state;
  const next: KindState = { ...state, [key]: { kind, at: now.toISOString() } };
  const keys = Object.keys(next);
  if (keys.length <= max) return next;
  const keep = keys.sort((a, b) => (next[b].at || "").localeCompare(next[a].at || "")).slice(0, max);
  const trimmed: KindState = {};
  for (const k of keep) trimmed[k] = next[k];
  return trimmed;
}

export function kindOfPhone(state: KindState, phone: string | null | undefined): ConversationKind | null {
  return state[kindKey(phone)]?.kind ?? null;
}

/**
 * History to keep when NO reply is sent (a personal message): the customer's text is added to the last user message
 * instead of as a new one, so the saved conversation keeps its user / assistant alternation.
 */
export function appendUserOnly<M extends { role: "user" | "assistant"; content: string }>(messages: M[], text: string): M[] {
  const last = messages[messages.length - 1];
  if (last && last.role === "user") {
    return [...messages.slice(0, -1), { ...last, content: `${last.content}\n${text}` }];
  }
  return [...messages, { role: "user", content: text } as M];
}

/** The hint added to a turn when the conversation was already classified. */
export function previousKindNote(kind: ConversationKind | null): string {
  if (!kind) return "";
  return `\n\nהשיחה הזו סווגה עד עכשיו כ"${CONVERSATION_KIND_LABELS[kind]}" — אם זה עדיין נכון, שמרי על הסיווג.`;
}
