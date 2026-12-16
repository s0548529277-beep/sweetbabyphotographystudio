// Recorded (audio-file) version of the phone bot's fixed phrases — shared,
// dependency-free helpers. The files are Emma-voice recordings with a soft
// "Für Elise" background (see public/voice-prompts/), uploaded into the
// Yemot system's root as ivr2:/sbp_<key>.wav by the admin screen
// (/admin/voice-bot-text -> "הקלטות במקום הקראה"). The IVR route (api.yemot.ivr.ts)
// then plays `f-<prefix>sbp_<key><ext>` instead of Yemot's own text-to-speech
// whenever a spoken string contains one of the recorded phrases.
//
// OFF by default (no row = off). "owner" = only the owner's two phone numbers
// hear the recordings (to test on a real call), "on" = every caller.
// The exact `f-` path format is NOT verified against a live call yet, which is
// why prefix and extension are admin-editable settings and not constants.

export type VoiceAudioMode = "off" | "owner" | "on";
/** Which narrator is heard when recordings are active: Emma (woman), Asaf (man), Alma (a second woman) or Maya (a young Israeli woman, ElevenLabs; chosen by the owner 2026-12-13). */
export type VoiceAudioVoice = "female" | "male" | "alma" | "maya";

/** Any stored / posted value -> a known voice (default: Emma). */
export function parseVoiceAudioVoice(value: unknown): VoiceAudioVoice {
  return value === "male" || value === "alma" || value === "maya" ? value : "female";
}

export const VOICE_AUDIO_MODE_KEY = "voice_audio_mode";
export const VOICE_AUDIO_PREFIX_KEY = "voice_audio_prefix";
export const VOICE_AUDIO_EXT_KEY = "voice_audio_ext";
export const VOICE_AUDIO_VOICE_KEY = "voice_audio_voice";

/** Callers who hear the recordings in "owner" mode (local format, no country code). */
export const VOICE_AUDIO_OWNER_PHONES = ["0548529277", "0583270184"];

export const VOICE_AUDIO_FILE_PREFIX = "sbp_";

/** Yemot file name (without extension): sbp_<key> for Emma, sbp_m_<key> for the man, sbp_a_<key> for Alma, sbp_my_<key> for Maya. */
export function voiceAudioFileName(key: string, voice: VoiceAudioVoice = "female"): string {
  const tag = voice === "male" ? "m_" : voice === "alma" ? "a_" : voice === "maya" ? "my_" : "";
  return `${VOICE_AUDIO_FILE_PREFIX}${tag}${key}`;
}

/**
 * The wording each recording says, plain unvocalized Hebrew (niqqud made the
 * recorded voice worse). While recordings are active these REPLACE the
 * editable phrase texts, so the strings the IVR code builds always match what
 * was recorded. Change a text here -> re-record that file.
 */
export const VOICE_AUDIO_TEXTS: Record<string, string> = {
  // 2026-11-30 (owner): the opening says that studio / props orders are on the site only; the keypad menu follows it.
  // 2026-12-13 (owner): warmer opening - no reception / cannot answer -> press 1 and leave a message, it reaches
  // Michal's e-mail and she answers. The same three openings (day, night before / after midnight) are recorded in Maya.
  greeting: "שלום, ברוכים הבאים לסטודיו סוויט בייבי. לפעמים אין קליטה ולפעמים אי אפשר לענות, ובדיוק בשביל זה יש כאן הודעה. מקישים אחת ומשאירים הודעה קצרה עם שם ובמה מדובר, והיא מגיעה ישר למייל של הצלמת מיכל סיבוני, שתשמח לחזור אליכם. הזמנות סטודיו ואביזרים באתר בלבד, לחפש בגוגל סטודיו סוויט בייבי.",
  menu_prompt:
    "אפשר לשאול אותי על הזמנת סטודיו, השכרת אביזרים, דרכי הגעה או הדרכה לשימוש בסטודיו, ואפשר גם להשאיר הודעה לצלמת מיכל סיבוני. או פשוט לשאול כל שאלה אחרת.",
  menu_prompt_dtmf:
    "אפשר להקיש עכשיו: אחת להשארת הודעה, שתיים להזמנת סטודיו כאן בטלפון, שלוש לדרכי הגעה, ארבע להדרכה לשימוש בסטודיו, חמש למידע על השכרת אביזרים.",
  dtmf_leave_message_confirm: "לאישור ושליחת ההודעה הקישו אחת. להקלטה מחדש הקישו שתיים.",
  dtmf_leave_message_redo: "בסדר, אפשר להגיד את ההודעה שוב.",
  studio_blurb:
    "השכרת סטודיו: שעה ראשונה מאה שמונים שקלים, כל שעה נוספת מאה שקלים. לשריון נדרשת מקדמה של תשעים שקלים. יש גם חבילת ניו בורן: שלוש שעות רצופות, בין אחת עשרה בבוקר לשמונה בערב, בשלוש מאות ועשרים שקלים, מחיר קבוע ללא כפל מבצעים והנחות. את כל הפרטים וההזמנה אפשר לראות באתר.",
  props_blurb:
    "השכרת אביזרים: באתר יש קטלוג של יותר מארבע מאות אביזרים. מינימום הזמנה מאה שקלים, והמחיר הוא לכל עשרים וארבע שעות השכרה.",
  guide_choice_prompt: "רוצים שאספר את כל ההדרכה לשימוש בסטודיו, או שיש תקלה או שאלה מסוימת?",
  full_guide_spoken:
    "הדרכה מלאה לשימוש בסטודיו. נתחיל במשדר. יש קופסה עם המשדר מאחורי הדלת בכניסה. מחברים את המשדר למצלמה עד הסוף. מפעילים אותו: יש שני לחצנים בצד, מזיזים אותם ימינה ולמעלה. לא נדלק? מנסים שוב. עדיין לא? מחליפים סוללה. הסוללות נמצאות בקופסת הציוד שמעל עמדת הרקע הוורוד. עכשיו הפלאש. מפעילים אותו בלחיצה ארוכה על הכפתור עם סימן הברק, ומיד מסובבים את הגלגלת. בודקים שהמסך דולק. עושים צילום בדיקה קצר, והפלאש אמור להבזיק. בודקים את התמונה: לא שרופה מדי ולא חשוכה מדי. לתיקון העוצמה מסובבים את הגלגלת שוב: מספר נמוך יותר בגלגלת אומר אור חזק יותר. עכשיו המצלמה. למי שאין ניסיון בצילום מקצועי, מומלץ לכוון את המצלמה על אוטומט. חובה לצלם דרך העינית ולא דרך המסך, כי ברוב המצלמות במצב הזה המסך לא יעבוד בכלל. אם הפלאש לא הבזיק, בודקים בסדר הזה: שהמשדר מחובר עד הסוף למצלמה, שהמשדר מופעל כמו שצריך, ושהפלאש עצמו דולק ומחובר. לגבי הרקעים. רקעי צבע, חום בהיר, צהוב או כחול, אפשר לדרוך עליהם בזהירות, אבל רק המצולמים. ילדים עם נעליים זה בסדר, אבל הורים וצלמים, בלי נעליים על הרקע, בבקשה. רקעי נייר, לבן או ירוק במבוק, אסור לדרוך עליהם בכלל, בשום מצב. על הרצפה לפניהם חובה להניח פלטת פורמייקה לבנה מבריקה, או קרשי עץ לבנים או חומים, כי זה מגן על הנייר ונותן ברק. אפשר להשאיר את הנייר מגולגל בתחתית עם רצפת העץ, ולפתוח ולסגור בעדינות. לפני הצילומים, לנקות היטב עם מטלית או מגבונים. שאלה או תקלה שלא מכוסות כאן? אפשר להתקשר: אפס חמש ארבע, שמונה חמש שתיים, תשע שתיים שבע שבע.",
  arrival_spoken:
    "דרכי הגעה. ברכב: בוויז לכתוב תלמוד ירושלמי עשרים וארבע, בית שמש. באוטובוס: קווים שתיים, ארבע או שש, ולרדת בתחנת פומבדיתא או בשדרות האמוראים. משם הולכים אל המעבר עם המדרגות שבין הבניינים חמישים ושבע וחמישים ותשע בשדרות האמוראים. בסוף המעבר, בצד ימין, זה בניין עשרים וארבע. הסטודיו נמצא בחדר הכחול בחניה.",
  leave_message_prompt:
    "בשמחה. אפשר להגיד עכשיו את ההודעה, כדאי לציין שם ובמה מדובר, ואני אעביר אותה לצלמת מיכל סיבוני יחד עם מספר הטלפון שממנו התקשרתם.",
  leave_message_thanks: "תודה רבה, ההודעה הועברה לצלמת מיכל סיבוני, והיא תחזור אליכם בהקדם. יש עוד משהו שאפשר לעזור בו?",
  personal_message_intro: "הנה ההודעה שממתינה לך:",
  personal_messages_none: "אין לך כרגע הודעות אישיות ממתינות.",
  transfer_to_ai_intro: "עוברים עכשיו לשיחה חופשית עם סוויט בוט, הבינה המלאכותית של הסטודיו. אפשר לשאול כל שאלה, או לבקש לשריין תור.",
  didnt_hear: "סליחה, לא שמעתי טוב. אפשר לחזור על זה?",
  anything_else: "יש עוד משהו שאפשר לעזור בו?",
  no_human_transfer:
    "כרגע אין מי שיכול לענות לשיחה. אפשר להשאיר הודעה עכשיו, ואני אעביר אותה מיד לצלמת מיכל סיבוני יחד עם מספר הטלפון שממנו התקשרתם.",
  temporary_error:
    "מצטערים, נתקלנו בתקלה קטנה. אפשר להגיד את ההודעה עכשיו, ואני אעביר אותה מיד לצלמת מיכל סיבוני יחד עם מספר הטלפון שממנו התקשרתם.",
  final_error_hangup: "מצטערים, נתקלנו בתקלה. הצלמת מיכל סיבוני תחזור אליכם טלפונית. תודה ולהתראות.",
  thinking_filler: "רגע אחד.",
  // Added 2026-11-29 (owner: night message + "לא זוהתה בחירה" in the recorded voice too).
  // The two night greetings REPLACE greeting + night notice as ONE continuous recording
  // (the code used to split the greeting around the notice, which left all of it as TTS).
  greeting_night_late:
    "שלום, ברוכים הבאים לסטודיו סוויט בייבי. אחרי עשר בלילה אין מענה. איסוף והחזרת אביזרים אפשר לתאם מחר משמונה בבוקר. אפשר להשאיר הודעה: מקישים אחת ומשאירים הודעה קצרה עם שם ובמה מדובר, והיא מגיעה ישר למייל של הצלמת מיכל סיבוני, שתשמח לחזור אליכם. הזמנות סטודיו ואביזרים באתר בלבד, לחפש בגוגל סטודיו סוויט בייבי.",
  greeting_night_early:
    "שלום, ברוכים הבאים לסטודיו סוויט בייבי. אחרי עשר בלילה אין מענה. איסוף והחזרת אביזרים אפשר לתאם משמונה בבוקר. אפשר להשאיר הודעה: מקישים אחת ומשאירים הודעה קצרה עם שם ובמה מדובר, והיא מגיעה ישר למייל של הצלמת מיכל סיבוני, שתשמח לחזור אליכם. הזמנות סטודיו ואביזרים באתר בלבד, לחפש בגוגל סטודיו סוויט בייבי.",
  no_choice: "לא זוהתה בחירה.",
  silence_goodbye: "לא התקבלה בחירה. אפשר להתקשר שוב בכל עת, ואפשר גם להשאיר הודעה לצלמת מיכל סיבוני. להתראות.",
  // Added 2026-12-16 (owner: the temporary lost-phone notice in Maya's voice, then the regular opening and menu).
  // Played ONLY while the option "voice_lost_phone_notice" is on, in front of the regular opening. Recorded in Maya
  // only (see VOICE_AUDIO_MAYA_ONLY_KEYS). The number is written in words, as in the guide, so text-to-speech reads it right.
  lost_phone_notice:
    "שימו לב, יש כרגע תקלה זמנית בטלפון, והטלפון של מיכל אבד. אפשר לחייג בינתיים למספר אפס חמש שמונה, שלוש שתיים שבע, אפס אחת שמונה ארבע. אפשר גם להשאיר הודעה, ומיכל תחזור אליכם ממספר אחר.",
};

/**
 * Recordings that exist in ONE voice only. The temporary lost-phone notice was recorded in Maya (the live voice) alone; for the
 * other three voices the plan leaves the notice out, so its text is read by Yemot's text-to-speech instead of a missing file.
 */
export const VOICE_AUDIO_MAYA_ONLY_KEYS = ["lost_phone_notice"];

/**
 * Which recordings carry the soft background music. Owner 2026-12-13: music ONLY under the opening
 * (the three greetings, acoustic arpeggio); the menus and every extension message are the voice alone.
 * The music is baked into these files; the Emma / Asaf / Alma files made earlier still have Fur Elise
 * under the two menus as well (the Maya files do not). Informational - see the AGENTS.md log.
 */
export const VOICE_AUDIO_MUSIC_KEYS = ["greeting", "greeting_night_late", "greeting_night_early"];

export const VOICE_AUDIO_KEYS = Object.keys(VOICE_AUDIO_TEXTS);

/** The recordings that exist for this voice (all of them for Maya; the Maya-only ones are left out for the other voices). */
export function voiceAudioKeysFor(voice: VoiceAudioVoice): string[] {
  return voice === "maya" ? VOICE_AUDIO_KEYS : VOICE_AUDIO_KEYS.filter((k) => !VOICE_AUDIO_MAYA_ONLY_KEYS.includes(k));
}

/** "+972 54-852-9277" / "972548529277" / "0548529277" -> "0548529277". */
export function localPhone(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  return digits.startsWith("972") ? `0${digits.slice(3)}` : digits;
}

/** Whether this caller should hear the recordings under the given mode. */
export function isVoiceAudioActive(mode: VoiceAudioMode, callerPhone: string): boolean {
  if (mode === "on") return true;
  if (mode === "owner") return VOICE_AUDIO_OWNER_PHONES.includes(localPhone(callerPhone));
  return false;
}

export type AudioPlanItem = { text: string; file: string };
export type AudioPlan = { prefix: string; ext: string; items: AudioPlanItem[] };

export function buildAudioPlan(prefix: string, ext: string, voice: VoiceAudioVoice = "female"): AudioPlan {
  return {
    prefix,
    ext,
    items: voiceAudioKeysFor(voice).map((key) => ({ text: VOICE_AUDIO_TEXTS[key], file: voiceAudioFileName(key, voice) })),
  };
}

/** The phrase map with every recorded phrase replaced by the exact recorded wording. */
export function withRecordedTexts<T extends Record<string, string>>(phrases: T): T {
  return { ...phrases, ...VOICE_AUDIO_TEXTS } as T;
}

export type AudioPart = { kind: "file"; file: string } | { kind: "text"; text: string };

/**
 * Splits a spoken string into recorded-file parts and leftover text parts, in
 * order. At each step the earliest match wins (the longest one on a tie), so
 * "<greeting> <menu>" becomes [greeting file, menu file] and dynamic text
 * (a caller's name, a personal message) stays as text between them.
 */
export function splitTextByAudio(text: string, items: AudioPlanItem[]): AudioPart[] {
  const out: AudioPart[] = [];
  let rest = text;
  while (rest) {
    let best: { index: number; item: AudioPlanItem } | null = null;
    for (const item of items) {
      if (!item.text) continue;
      const index = rest.indexOf(item.text);
      if (index < 0) continue;
      if (!best || index < best.index || (index === best.index && item.text.length > best.item.text.length)) best = { index, item };
    }
    if (!best) {
      out.push({ kind: "text", text: rest });
      break;
    }
    if (best.index > 0) out.push({ kind: "text", text: rest.slice(0, best.index) });
    out.push({ kind: "file", file: best.item.file });
    rest = rest.slice(best.index + best.item.text.length);
  }
  return out.filter((p) => p.kind === "file" || p.text.trim().length > 0);
}

/** Result of uploading one recording into Yemot (admin button and /api/voice-audio-upload). */
export type VoiceAudioUploadResult = { ok: boolean; key: string; voice: VoiceAudioVoice; message: string; field?: string };
