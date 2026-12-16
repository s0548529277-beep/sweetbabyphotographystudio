// Phone line (Yemot) while the owner's phone is lost (owner request 2026-12-16): pure helpers, no server imports.
//  1. The temporary spoken notice + "leave a message" flow (stage LOST_PHONE_STAGE in api.yemot.ivr.ts), behind the option
//     "voice_lost_phone_notice" of the options center.
//  2. A mail to the owner about the calls that came in, with the caller's number (job `voiceCallAlert` of the scheduler route,
//     behind the option "voice_call_alert_mail"). The rules for choosing the calls and building the mail live here and are tested.

/** Stage name of a call that is waiting for the caller's message while the notice is on. */
export const LOST_PHONE_STAGE = "lost_phone";
/** Stage after the message was taken (the call is hung up right after). */
export const LOST_PHONE_DONE_STAGE = "lost_phone_done";

// The texts go through Yemot's text-to-speech (yemot.server.ts strips . - " ' & | = and splits at sentence ends), so no
// quotation marks and no hyphens inside them.
// The notice itself ("the phone was lost, dial this number, you can leave a message") is a Maya recording played in front of
// the regular opening: VOICE_AUDIO_TEXTS.lost_phone_notice (voice-audio.ts). The texts below belong to the old stand-alone
// "lost_phone" stage, which only calls that were already inside it when the notice changed still use.
/** Once, when nothing was heard. */
export const LOST_PHONE_REPROMPT = "לא שמעתי. אפשר להשאיר הודעה עם שם ובמה מדובר, ומיכל תחזור אליכם ממספר אחר.";
/** After the message was sent to the studio's mailbox. */
export const LOST_PHONE_THANKS = "תודה רבה, ההודעה הועברה למיכל והיא תחזור אליכם ממספר אחר בהקדם. להתראות.";
/** The caller stayed silent twice. */
export const LOST_PHONE_GOODBYE = "לא נשמעה הודעה. אפשר להתקשר שוב ולהשאיר הודעה, ומיכל תחזור אליכם ממספר אחר. להתראות.";
/** Yemot's own error text when the account has no speech-recognition units left: never mailed as if it were a message. */
export const LOST_PHONE_NO_RECOGNITION =
  "לא הצלחתי להקליט הודעה כרגע. מספר הטלפון שלכם נשמר, ומיכל תחזור אליכם ממספר אחר. להתראות.";

/** Context line of the message mail (sendMessageToStudio) for a message taken in this mode. */
export const LOST_PHONE_MESSAGE_CONTEXT = "התקבל בזמן שהטלפון של מיכל אבד (הודעה זמנית בקו ימות)";

/** "0501234567" / "972501234567" / "+972-50-123-4567" -> "050-123-4567"; a landline "021234567" -> "02-123-4567"; unknown -> "". */
export function formatCallerPhone(raw: unknown): string {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00972")) d = d.slice(5);
  else if (d.startsWith("972")) d = d.slice(3);
  if (d.length === 9 && !d.startsWith("0")) d = `0${d}`;
  if (d.length === 10 && d.startsWith("0")) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 9 && d.startsWith("0")) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return d;
}

/** International digits for a wa.me link ("0501234567" -> "972501234567"), or "" when it is not an Israeli number. */
export function whatsappDigits(raw: unknown): string {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.startsWith("00972")) d = d.slice(5);
  else if (d.startsWith("972")) d = d.slice(3);
  else if (d.startsWith("0")) d = d.slice(1);
  return d.length === 9 || d.length === 8 ? `972${d}` : "";
}

export type VoiceSessionRow = {
  call_sid: string;
  from_number: string | null;
  stage?: string | null;
  messages?: unknown;
  created_at: string;
  updated_at?: string | null;
};

export type CallToReport = {
  callSid: string;
  phone: string; // as the caller shows ("" = no caller id)
  at: string; // ISO time the call started
  leftMessage: boolean;
  spokeToBot: boolean;
};

/** A session counts as a finished call when nothing was written to it for this long. */
export const CALL_DONE_AFTER_MIN = 3;
/** Calls older than this are never reported late (a long quiet stretch such as Shabbat is still covered). */
export const CALL_LOOKBACK_HOURS = 72;
export const MAX_CALLS_PER_MAIL = 25;

/**
 * A message was left in this call: either the old stand-alone stage finished, or (since the notice is played in front of the regular
 * opening) the caller pressed 1 / asked to leave a message and heard that it was passed on ("ההודעה הועברה ...").
 */
export function messageWasLeft(stage: string | null | undefined, messages: unknown): boolean {
  if (stage === LOST_PHONE_DONE_STAGE) return true;
  if (!Array.isArray(messages)) return false;
  return messages.some((m) => m && (m as { role?: string }).role === "assistant" && String((m as { content?: unknown }).content ?? "").includes("ההודעה הועברה"));
}

function userTurns(messages: unknown): number {
  if (!Array.isArray(messages)) return 0;
  return messages.filter((m) => m && (m as { role?: string }).role === "user" && String((m as { content?: unknown }).content ?? "").trim()).length;
}

/**
 * Yemot calls that were not reported yet and have finished (a call still going is picked up by the next run, so the mail can say
 * whether a message was left). Oldest first, at most MAX_CALLS_PER_MAIL.
 */
export function pickCallsToReport(rows: VoiceSessionRow[], reported: ReadonlySet<string>, now: Date = new Date()): CallToReport[] {
  const oldest = now.getTime() - CALL_LOOKBACK_HOURS * 3600_000;
  const doneBefore = now.getTime() - CALL_DONE_AFTER_MIN * 60_000;
  const out: CallToReport[] = [];
  for (const r of rows) {
    if (!r.call_sid.startsWith("yemot:") || reported.has(r.call_sid)) continue;
    const started = Date.parse(r.created_at);
    const last = Date.parse(r.updated_at ?? r.created_at);
    if (!Number.isFinite(started) || started < oldest) continue;
    if ((Number.isFinite(last) ? last : started) > doneBefore) continue;
    const turns = userTurns(r.messages);
    out.push({
      callSid: r.call_sid,
      phone: formatCallerPhone(r.from_number),
      at: new Date(started).toISOString(),
      leftMessage: messageWasLeft(r.stage, r.messages),
      spokeToBot: turns > 0,
    });
  }
  out.sort((a, b) => a.at.localeCompare(b.at));
  return out.slice(0, MAX_CALLS_PER_MAIL);
}

export function callAlertSubject(calls: CallToReport[]): string {
  if (calls.length === 1) return `📞 שיחה נכנסת · ${calls[0].phone || "מספר לא מזוהה"}`;
  return `📞 ${calls.length} שיחות נכנסות בקו הטלפון`;
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/** "יום ד׳ · ו׳ בטבת · 14:35" — weekday and Hebrew date in letters, time in Israel. */
export function callTimeLabel(iso: string, hebrewDateOf: (d: Date) => string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const heb = hebrewDateOf(new Date(`${day}T12:00:00Z`));
  return [get("weekday"), heb, `${get("hour")}:${get("minute")}`].filter(Boolean).join(" · ");
}

/** The mail body: one card per call, newest last. RTL, inline styles (the studio shell adds the signature). */
export function renderCallAlertHtml(
  calls: CallToReport[],
  hebrewDateOf: (d: Date) => string,
  ownerNumber: (phone: string) => boolean = () => false,
  opts: { instant?: boolean } = {},
): string {
  const rows = calls
    .map((c) => {
      const wa = whatsappDigits(c.phone);
      const note = opts.instant
        ? "השיחה נכנסה עכשיו. אם יושאר הודעה, היא תגיע במייל נפרד."
        : c.leftMessage
        ? "השאיר/ה הודעה (ההודעה עצמה מגיעה במייל נפרד)"
        : c.spokeToBot
          ? "דיבר/ה עם הבוט"
          : "לא השאיר/ה הודעה";
      const own = ownerNumber(c.phone) ? `<div style="font-size:12px;color:#8a6a50;margin-top:2px">המספר שלך או של בעלך, כנראה בדיקה של הקו</div>` : "";
      return `<div style="border:1px solid #e3d6c4;border-radius:12px;padding:12px 14px;margin:10px 0;background:#fff">
<div style="font-size:17px;font-weight:bold;color:#2d3d2b;text-align:right" dir="ltr">${esc(c.phone || "מספר לא מזוהה")}</div>
<div style="font-size:12px;color:#6b6b6b;margin:2px 0 6px">${esc(callTimeLabel(c.at, hebrewDateOf))}</div>
<div style="font-size:14px;color:#3e3029">${esc(note)}</div>${own}
${wa ? `<div style="margin-top:8px"><a href="https://wa.me/${wa}" style="display:inline-block;border:1px solid #2d3d2b;color:#2d3d2b;text-decoration:none;font-size:13px;padding:5px 15px;border-radius:14px">לפתוח בוואטסאפ</a></div>` : ""}
</div>`;
    })
    .join("");
  return `<div dir="rtl" style="direction:rtl;text-align:right;font-family:Arial,sans-serif;max-width:620px;margin:auto">
<p style="font-size:15px;color:#3e3029;margin:0 0 6px">${calls.length === 1 ? "נכנסה שיחה לקו הטלפון של הסטודיו:" : "נכנסו שיחות לקו הטלפון של הסטודיו:"}</p>
${rows}
<p style="font-size:12px;color:#6b6b6b">${opts.instant ? "המייל נשלח ברגע שהשיחה נכנסה, ולא בשבת ובחגים ולא בלילה (שיחות כאלה מדווחות בבוקר)." : "המייל נשלח כל רבע שעה לכל היותר, אחרי שהשיחה הסתיימה, ולא בשבת ובחגים."} אפשר לכבות אותו ב״מרכז אפשרויות״ בניהול.</p>
</div>`;
}
