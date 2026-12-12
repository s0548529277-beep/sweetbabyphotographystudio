// Server-only: owner-only WhatsApp management over the phone (Yemot keypad menu "8" and the admin tools of the free AI
// conversation, extension 9). ONE place for the shared logic: listing / searching incoming messages, the voice-friendly
// wording, sending (text and approved templates) and the small keypad state machine of menu 8. The callers are locked to
// the owner's two numbers (isAdminVoiceCaller); extension 9 additionally requires the spoken PIN (see voice-chat.server.ts).
//
// Voice notes are NOT sent from here: Yemot's `record` directive is not wired in yemot.server.ts and WhatsApp does not accept
// the 8 kHz wav Yemot produces (it needs aac / mp3 / ogg-opus), so a voice-note option would have been faked.

import { DEFAULT_BUSINESS_PHONE, toWhatsAppPhone } from "./whatsapp-numbers";
import { findWhatsAppTemplate, templateDefaultParams, templateSummary, WHATSAPP_TEMPLATES } from "./whatsapp-templates";
import { cleanName, phoneKey } from "./whatsapp-names";
import { manualNameMatches } from "./whatsapp-names-resolve";

// ---------------------------------------------------------------------------------------------------------------
// Pure helpers (unit tested)
// ---------------------------------------------------------------------------------------------------------------

/** 972501234567 -> 0501234567 (the way the owner says and types a number). */
export function localPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.startsWith("972") ? `0${d.slice(3)}` : d;
}

/** "0501234567" -> "0 5 0 1 2 3 4 5 6 7" so the text-to-speech reads digit by digit. */
export function spokenDigits(digits: string): string {
  return digits.replace(/\D/g, "").split("").join(" ");
}

export function lastFour(phone: string): string {
  return phone.replace(/\D/g, "").slice(-4);
}

/**
 * What the keypad gave us (Israeli "05x…" or "972 5x…") -> WhatsApp digits ("9725…"), or null when it cannot be an Israeli
 * mobile number (9 digits after the country code, starting with 5).
 */
export function normalizeTypedPhone(input: string): string | null {
  const digits = (input ?? "").replace(/\D/g, "");
  if (digits.length < 9 || digits.length > 12) return null;
  const wa = toWhatsAppPhone(digits);
  return /^9725\d{8}$/.test(wa) ? wa : null;
}

/** "לפני 5 דקות" / "לפני שעתיים" / "אתמול" — short, speakable. */
export function relativeTimeHe(then: Date | string, now: Date = new Date()): string {
  const t = typeof then === "string" ? new Date(then) : then;
  const mins = Math.max(0, Math.round((now.getTime() - t.getTime()) / 60000));
  if (mins < 1) return "הרגע";
  if (mins < 60) return mins === 1 ? "לפני דקה" : mins === 2 ? "לפני שתי דקות" : `לפני ${mins} דקות`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? "לפני שעה" : hours === 2 ? "לפני שעתיים" : `לפני ${hours} שעות`;
  const days = Math.round(hours / 24);
  if (days === 1) return "אתמול";
  if (days === 2) return "שלשום";
  return `לפני ${days} ימים`;
}

/** Text for the text-to-speech: links, emoji and long runs are cut so a phone call does not read a URL letter by letter. */
export function cleanForSpeech(text: string | null | undefined, max = 300): string {
  let t = (text ?? "").replace(/https?:\/\/\S+/g, " קישור ");
  t = t.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, " ");
  t = t.replace(/\s+/g, " ").trim();
  if (t.length > max) t = `${t.slice(0, max).replace(/\s+\S*$/, "")} ...`;
  return t;
}

export type VoiceWaMessage = {
  id: string;
  phone: string;
  name: string | null;
  body: string | null;
  mediaType: string | null;
  mediaMime: string | null;
  mediaFilename: string | null;
  mediaUrl: string | null;
  /** Saved text of the file: a transcript for a voice note, a short description for a photo / video / document. */
  mediaSummary: string | null;
  createdAt: string;
  direction: string;
};

export function senderLabel(m: Pick<VoiceWaMessage, "phone" | "name">): string {
  const name = (m.name ?? "").trim();
  return name ? name : `המספר שמסתיים ב${spokenDigits(lastFour(m.phone))}`;
}

/** One incoming message as a spoken sentence; `transcript` is a fresh text of a voice note when the row has no saved one. */
export function describeIncomingForVoice(m: VoiceWaMessage, transcript: string | null | undefined, now: Date = new Date()): string {
  const who = senderLabel(m);
  const when = relativeTimeHe(m.createdAt, now);
  const head = `מ${who}, ${when}`;
  const saved = cleanForSpeech(m.mediaSummary ?? transcript, 400);
  const caption = m.body ? `, עם הכיתוב: ${cleanForSpeech(m.body, 200)}` : "";
  if (m.mediaType === "audio") {
    return saved ? `${head}: הודעה קולית. תמלול: ${saved}` : `${head}: הודעה קולית, לא הצלחתי לתמלל אותה.`;
  }
  if (m.mediaType === "image") return `${head}: תמונה${saved ? `. תיאור: ${saved}` : ""}${caption}.`;
  if (m.mediaType === "video") return `${head}: סרטון${saved ? `. תיאור: ${saved}` : ""}${caption}.`;
  if (m.mediaType === "document") {
    return `${head}: קובץ${m.mediaFilename ? ` בשם ${cleanForSpeech(m.mediaFilename, 60)}` : ""}${saved ? `. תיאור: ${saved}` : ""}.`;
  }
  const text = cleanForSpeech(m.body);
  if (!text) return `${head}: הודעה ללא טקסט.`;
  if ((m.body ?? "").startsWith("📍")) return `${head}: שיתפה מיקום.`;
  return `${head}: ${text}`;
}

/** Makes a free-text search safe for a PostgREST `.or()` filter (no commas, parentheses, wildcards). */
export function safeSearchTerm(query: string): string {
  return (query ?? "").replace(/[,()%*\\"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
}

export const WA_TEMPLATE_CHOICES = [
  { digit: 1, id: "session_reminder", say: "תזכורת לפגישה" },
  { digit: 2, id: "session_confirmed", say: "אישור פגישה" },
  { digit: 3, id: "session_feedback", say: "משוב אחרי הפגישה" },
] as const;

/** Short Hebrew reason out of the error text sendWhatsApp* throws ("<reason> (400: {...raw...})"). */
export function shortSendFailure(message: string | null | undefined): string {
  const m = String(message ?? "").split(/\s\(\d{3}:/)[0].trim();
  return m || "השליחה נכשלה";
}

// ---------------------------------------------------------------------------------------------------------------
// Data access
// ---------------------------------------------------------------------------------------------------------------

async function db(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const MESSAGE_COLUMNS =
  "id, phone, contact_name, body, media_type, media_mime, media_filename, media_url, media_summary, created_at, direction";

function toVoiceMessage(r: any): VoiceWaMessage {
  return {
    id: String(r.id),
    phone: String(r.phone),
    name: r.contact_name ?? null,
    body: r.body ?? null,
    mediaType: r.media_type ?? null,
    mediaMime: r.media_mime ?? null,
    mediaFilename: r.media_filename ?? null,
    mediaUrl: r.media_url ?? null,
    mediaSummary: r.media_summary ?? null,
    createdAt: String(r.created_at),
    direction: String(r.direction),
  };
}

/**
 * Gives every message the name the studio knows for that number — the SAME order as /admin/whatsapp: typed by hand > the name on
 * the customer's WhatsApp messages > the name saved in the studio's records (orders, leads ...) — so the read-aloud says
 * "מאורית" and not "המספר שמסתיים ב…" for a person the site knows. Best effort: on a failure the messages keep their own name.
 */
export async function withResolvedNames(rows: VoiceWaMessage[]): Promise<VoiceWaMessage[]> {
  if (rows.length === 0) return rows;
  try {
    const { resolveWhatsAppNames } = await import("./whatsapp-names-resolve.server");
    const names = await resolveWhatsAppNames(rows.map((m) => m.phone));
    return rows.map((m) => ({ ...m, name: names.get(phoneKey(m.phone))?.name ?? (cleanName(m.name) || null) }));
  } catch (e) {
    console.warn("[SWEETBABY] voice whatsapp: name lookup failed", (e as Error)?.message ?? e);
    return rows;
  }
}

/** The newest incoming messages (newest first). Delivery-status marker rows (phone "unknown") are skipped. */
export async function listRecentIncoming(limit = 5): Promise<VoiceWaMessage[]> {
  const supabase = await db();
  const { data, error } = await supabase
    .from("whatsapp_messages")
    .select(MESSAGE_COLUMNS)
    .eq("direction", "in")
    .neq("phone", "unknown")
    .order("created_at", { ascending: false })
    .limit(Math.max(1, Math.min(limit, 20)));
  if (error) throw new Error(error.message);
  return withResolvedNames(((data ?? []) as any[]).map(toVoiceMessage));
}

/** Who wrote last (phone + known name), or null when nothing came in. */
export async function lastIncomingConversation(): Promise<{ phone: string; name: string | null } | null> {
  const [m] = await listRecentIncoming(1);
  return m ? { phone: m.phone, name: m.name } : null;
}

/** Messages (both directions) whose text, name or number matches the words, newest first. */
export async function searchWhatsAppMessages(query: string, limit = 8): Promise<VoiceWaMessage[]> {
  const term = safeSearchTerm(query);
  if (term.length < 2) return [];
  const supabase = await db();
  const digits = term.replace(/\D/g, "");
  // The saved transcript / description is searchable too, so "the one about the schedule" finds a voice note.
  const filters = [`body.ilike.%${term}%`, `contact_name.ilike.%${term}%`, `media_summary.ilike.%${term}%`];
  if (digits.length >= 4) filters.push(`phone.ilike.%${digits.slice(-9)}%`);
  // A name typed by hand is not on the messages, so "send to Orit" also finds the number that was named Orit by hand.
  try {
    const { loadManualNames } = await import("./whatsapp-manual-names.server");
    for (const key of manualNameMatches(term, await loadManualNames())) filters.push(`phone.ilike.%${key}%`);
  } catch (e) {
    console.warn("[SWEETBABY] voice whatsapp: manual names read failed", (e as Error)?.message ?? e);
  }
  const { data, error } = await supabase
    .from("whatsapp_messages")
    .select(MESSAGE_COLUMNS)
    .neq("phone", "unknown")
    .or(filters.join(","))
    .order("created_at", { ascending: false })
    .limit(Math.max(1, Math.min(limit, 8)));
  if (error) throw new Error(error.message);
  return withResolvedNames(((data ?? []) as any[]).map(toVoiceMessage));
}

export type RecentReport = {
  text: string;
  count: number;
  last: { phone: string; name: string | null } | null;
};

/**
 * The last incoming messages as ONE spoken text. A file's text is normally saved when the message arrives; for a message that has
 * none yet (an older one, or a failed attempt) it is made now, up to 3 files at once and no longer than the budget, so the call
 * never waits long. Whatever could not be read is said honestly.
 */
export async function buildRecentReport(limit = 5, now: Date = new Date(), budgetMs = 14_000): Promise<RecentReport> {
  const rows = await listRecentIncoming(limit);
  if (rows.length === 0) return { text: "אין הודעות נכנסות אחרונות.", count: 0, last: null };
  const missing = rows.filter((m) => !m.mediaSummary && m.mediaUrl && m.mediaType).slice(0, 3);
  if (missing.length) {
    const { ensureMediaSummary } = await import("./whatsapp-media-summary.server");
    const supabase = await db();
    await Promise.race([
      Promise.all(
        missing.map(async (m) => {
          const t = await ensureMediaSummary(
            supabase,
            { id: m.id, direction: m.direction, media_type: m.mediaType, media_url: m.mediaUrl, media_mime: m.mediaMime, media_filename: m.mediaFilename },
            { timeoutMs: budgetMs },
          );
          if (t) m.mediaSummary = t;
        }),
      ),
      new Promise((resolve) => setTimeout(resolve, budgetMs + 1_000)),
    ]);
  }
  const parts = rows.map((m, i) => `הודעה מספר ${i + 1}. ${describeIncomingForVoice(m, null, now)}`);
  return { text: parts.join(" "), count: rows.length, last: { phone: rows[0].phone, name: rows[0].name } };
}

/** Search results for the AI tool: who, the number (so a send can use it), direction, how long ago and the text. */
export function searchResultsForTool(rows: VoiceWaMessage[], now: Date = new Date()) {
  return rows.map((m) => ({
    who: senderLabel(m),
    phone: m.phone,
    direction: m.direction === "out" ? "נשלחה מהסטודיו" : "התקבלה",
    when: relativeTimeHe(m.createdAt, now),
    text: describeIncomingForVoice({ ...m, direction: "in" }, null, now),
  }));
}

/** Search results as spoken text (saved transcripts and descriptions only, nothing is read now). */
export function formatSearchForVoice(rows: VoiceWaMessage[], now: Date = new Date()): string {
  if (rows.length === 0) return "לא נמצאו הודעות שמתאימות לחיפוש.";
  return rows
    .map((m, i) => {
      const dir = m.direction === "out" ? "נשלחה אל" : "התקבלה מ";
      const base = describeIncomingForVoice({ ...m, direction: "in" }, null, now).replace(/^מ/, "");
      return `${i + 1}. ${dir}${base}`;
    })
    .join(" ");
}

// ---------------------------------------------------------------------------------------------------------------
// Sending (same logging as /admin/whatsapp: business line 053, sent_by admin / admin_template)
// ---------------------------------------------------------------------------------------------------------------

export type SendResult = { ok: boolean; message: string };

/** "last" / empty = whoever wrote last; a name = the newest conversation of that name; otherwise a typed phone number. */
export async function resolveTarget(to: string): Promise<{ phone: string; name: string | null } | null> {
  const raw = (to ?? "").trim();
  if (!raw || /^(last|האחרון|האחרונה|אחרון|אחרונה|מי שכתב.*)$/i.test(raw)) return await lastIncomingConversation();
  const typed = normalizeTypedPhone(raw);
  if (typed) return { phone: typed, name: null };
  if (/[א-תa-zA-Z]/.test(raw)) {
    const [m] = await searchWhatsAppMessages(raw, 1);
    return m ? { phone: m.phone, name: m.name } : null;
  }
  return null;
}

export async function sendOwnerText(phone: string, text: string): Promise<SendResult> {
  const body = (text ?? "").trim();
  if (!body) return { ok: false, message: "אין טקסט לשליחה." };
  try {
    const { sendWhatsAppText } = await import("./whatsapp.server");
    const { wamid } = await sendWhatsAppText(phone, body);
    const supabase = await db();
    await supabase.from("whatsapp_messages").insert({
      wa_message_id: wamid,
      direction: "out",
      phone,
      body,
      status: "sent",
      sent_by: "admin",
      business_phone: DEFAULT_BUSINESS_PHONE,
    });
    return { ok: true, message: "ההודעה נשלחה." };
  } catch (e: any) {
    return { ok: false, message: shortSendFailure(e?.message) };
  }
}

export async function sendOwnerTemplate(phone: string, templateId: string, nameHint?: string | null): Promise<SendResult> {
  const template = findWhatsAppTemplate(templateId);
  if (!template) return { ok: false, message: "התבנית לא מוכרת." };
  // the name field: the name we were given (the conversation's name), else whatever the studio knows for that number, else the default
  let hint = nameHint?.trim() || null;
  if (!hint) {
    try {
      const { resolveNameForPhone } = await import("./whatsapp-names-resolve.server");
      hint = (await resolveNameForPhone(phone))?.name ?? null;
    } catch {
      hint = null;
    }
  }
  const defaults = templateDefaultParams(template.name, hint);
  const params = template.params.map((p) => defaults[p.key] ?? p.defaultValue ?? "-");
  try {
    const { sendWhatsAppTemplate } = await import("./whatsapp.server");
    const { wamid } = await sendWhatsAppTemplate(phone, template.id, template.language, params);
    const supabase = await db();
    await supabase.from("whatsapp_messages").insert({
      wa_message_id: wamid,
      direction: "out",
      phone,
      body: templateSummary(template, params),
      status: "sent",
      // Same as the admin screen: Michal's message, but it must not silence the bot for 24 hours.
      sent_by: "admin_template",
      business_phone: DEFAULT_BUSINESS_PHONE,
    });
    return { ok: true, message: "התבנית נשלחה." };
  } catch (e: any) {
    return { ok: false, message: shortSendFailure(e?.message) };
  }
}

/** A short TTL door code (4 digits) as the sentence to speak, or null on failure. Same helper the hidden menu 7 uses. */
export async function spokenDoorCode(minutes: number): Promise<string | null> {
  const { issueAdHocDoorCode } = await import("@/integrations/ttlock/client.server");
  const r = await issueAdHocDoorCode({ label: `פתיחה בטלפון (${minutes} דקות)`, validForMinutes: minutes, digits: 4 });
  if (!r) return null;
  const spoken = r.code.split("").join(" ");
  const validity = minutes === 10 ? "עשר דקות" : minutes === 180 ? "שלוש שעות" : `${minutes} דקות`;
  return `הקוד הוא ${spoken}. אני חוזרת, ${spoken}. הקוד בתוקף ל${validity}. הקישו סולמית אחרי הקוד.`;
}

// ---------------------------------------------------------------------------------------------------------------
// The keypad menu "8" (state machine; the IVR route only maps a step to a Yemot directive and saves the session)
// ---------------------------------------------------------------------------------------------------------------

export type WaStage =
  | "wa_menu"
  | "wa_send_target"
  | "wa_send_phone"
  | "wa_send_phone_confirm"
  | "wa_send_type"
  | "wa_send_template"
  | "wa_send_speak"
  | "wa_send_confirm_text"
  | "wa_send_confirm_template"
  | "wa_hear_menu";

export type WaDraft = {
  wa: true;
  phone?: string | null;
  name?: string | null;
  templateId?: string;
  text?: string;
  /** Whoever wrote last when the report was read (so "reply" needs no second lookup). Only a number and a name — the messages themselves are never stored in the session. */
  hearLast?: { phone: string; name: string | null } | null;
};

export type WaInput = { kind: "tap"; allowed: number[] } | { kind: "phone" } | { kind: "speech" };

/** How each stage is read from the caller: single digit from a list, a typed phone number (9-12 digits, # to finish), or speech. */
export const WA_STAGE_INPUT: Record<WaStage, WaInput> = {
  wa_menu: { kind: "tap", allowed: [1, 2, 3, 9] },
  wa_send_target: { kind: "tap", allowed: [1, 2, 9] },
  wa_send_phone: { kind: "phone" },
  wa_send_phone_confirm: { kind: "tap", allowed: [1, 2] },
  wa_send_type: { kind: "tap", allowed: [1, 2, 9] },
  wa_send_template: { kind: "tap", allowed: [1, 2, 3, 9] },
  wa_send_speak: { kind: "speech" },
  wa_send_confirm_text: { kind: "tap", allowed: [1, 2] },
  wa_send_confirm_template: { kind: "tap", allowed: [1, 2] },
  wa_hear_menu: { kind: "tap", allowed: [1, 2, 3, 9] },
};

export function isWaStage(stage: string | null | undefined): stage is WaStage {
  return !!stage && Object.prototype.hasOwnProperty.call(WA_STAGE_INPUT, stage);
}

export type WaStep =
  | {
      kind: "ask";
      stage: WaStage;
      say: string;
      draft: WaDraft;
      invalid?: boolean;
      /** Short text for the session log instead of `say` (set when `say` holds other people's private messages). */
      log?: string;
    }
  | { kind: "back"; say: string }
  | { kind: "hangup"; say: string };

const P_MENU = "ווטסאפ. אחד, לשליחת הודעה. שתיים, לשמיעת ההודעות האחרונות. שלוש, לקוד פתיחה לעשר דקות. תשע, לחזרה לתפריט הראשי.";
const P_TARGET = "למי לשלוח? אחד, למי שכתב אחרון. שתיים, להקשת מספר טלפון במקלדת. תשע, לחזרה.";
const P_PHONE = "הקישו את מספר הטלפון, מספר נייד שמתחיל בנול חמש או בתשע שבע שתיים, ובסיום הקישו סולמית.";
const P_TYPE = "אחד, לשליחת תבנית מאושרת. שתיים, להקלטת הודעת טקסט בדיבור. תשע, לחזרה.";
const P_TEMPLATE = `בחרו תבנית. ${WA_TEMPLATE_CHOICES.map((c) => `${["אחד", "שתיים", "שלוש"][c.digit - 1]}, ${c.say}`).join(". ")}. תשע, לחזרה.`;
const P_SPEAK = "אמרו עכשיו את ההודעה.";
const P_HEAR = "אחד, לשמיעה חוזרת. שתיים, לתשובה למי שכתב אחרון. שלוש, לשליחה למספר שתקישו. תשע, לחזרה.";

export const WA_PROMPTS = { P_MENU, P_TARGET, P_PHONE, P_TYPE, P_TEMPLATE, P_SPEAK, P_HEAR } as const;

const PROMPT_OF: Record<WaStage, string> = {
  wa_menu: P_MENU,
  wa_send_target: P_TARGET,
  wa_send_phone: P_PHONE,
  wa_send_phone_confirm: "אחד, לאישור המספר. שתיים, להקשה מחדש.",
  wa_send_type: P_TYPE,
  wa_send_template: P_TEMPLATE,
  wa_send_speak: P_SPEAK,
  wa_send_confirm_text: "אחד, לשליחה. שתיים, להקלטה מחדש.",
  wa_send_confirm_template: "אחד, לשליחה. שתיים, לביטול.",
  wa_hear_menu: P_HEAR,
};

function ask(stage: WaStage, say: string, draft: WaDraft, invalid = false, log?: string): WaStep {
  return { kind: "ask", stage, say, draft, invalid, ...(log ? { log } : {}) };
}

const HEARD_LOG = "[הוקראו הודעות ווטסאפ אחרונות]";

/** The prompt to repeat when the caller stayed silent in a stage (no private message text, same wording as the step that asked). */
export function waRepromptFor(stage: WaStage, draft: WaDraft | null | undefined): string {
  const d = draft ?? { wa: true as const };
  switch (stage) {
    case "wa_send_phone_confirm":
      return d.phone ? `המספר שהקשתם הוא ${spokenDigits(localPhone(d.phone))}. ${PROMPT_OF[stage]}` : P_PHONE;
    case "wa_send_confirm_text":
      return d.text ? `ההודעה היא: ${cleanForSpeech(d.text, 500)}. ${PROMPT_OF[stage]}` : P_SPEAK;
    case "wa_send_confirm_template": {
      const t = d.templateId ? findWhatsAppTemplate(d.templateId) : null;
      return t ? `לשלוח אל ${targetSpoken(d)} את התבנית? ${PROMPT_OF[stage]}` : P_MENU;
    }
    case "wa_send_type":
      return `ההודעה תישלח אל ${targetSpoken(d)}. ${P_TYPE}`;
    default:
      return PROMPT_OF[stage];
  }
}

/** Where the caller lands when she presses 8. */
export function waEntryStep(): WaStep {
  return ask("wa_menu", P_MENU, { wa: true });
}

function targetSpoken(d: WaDraft): string {
  if (d.name && d.name.trim()) return d.name.trim();
  return d.phone ? `המספר ${spokenDigits(localPhone(d.phone))}` : "הנמענת";
}

function typeStep(draft: WaDraft): WaStep {
  return ask("wa_send_type", `ההודעה תישלח אל ${targetSpoken(draft)}. ${P_TYPE}`, draft);
}

/**
 * One keypad / speech turn of menu 8. `digits` is what was typed (empty when nothing was pressed), `speech` is only set in
 * the speaking stage. An invalid or empty input returns the SAME stage with `invalid: true` (the route says the recorded
 * "no choice" phrase and repeats; it also stops after three in a row).
 */
export async function runWaStage(input: { stage: WaStage; digits: string; speech: string; draft: WaDraft | null }): Promise<WaStep> {
  const { stage } = input;
  const draft: WaDraft = { ...(input.draft ?? {}), wa: true };
  const d = input.digits.trim();
  const spec = WA_STAGE_INPUT[stage];
  const same = (say?: string) => ask(stage, say ?? PROMPT_OF[stage], draft, true);

  if (spec.kind === "tap") {
    if (!/^[0-9]$/.test(d) || !spec.allowed.includes(Number(d))) return same();
  }

  switch (stage) {
    case "wa_menu": {
      if (d === "9") return { kind: "back", say: "חוזרים לתפריט הראשי." };
      if (d === "3") {
        const say = await spokenDoorCode(10);
        return { kind: "hangup", say: say ?? "יצירת הקוד נכשלה, נסו שוב בעוד רגע." };
      }
      if (d === "1") return ask("wa_send_target", P_TARGET, { wa: true });
      // d === "2": hear the last messages
      try {
        const report = await buildRecentReport(5);
        return ask("wa_hear_menu", `${report.text} ${P_HEAR}`, { wa: true, hearLast: report.last }, false, HEARD_LOG);
      } catch (e) {
        console.error("[SWEETBABY] voice admin: reading the last WhatsApp messages failed", e);
        return ask("wa_menu", `לא הצלחתי לקרוא את ההודעות כרגע. ${P_MENU}`, { wa: true });
      }
    }
    case "wa_send_target": {
      if (d === "9") return ask("wa_menu", P_MENU, { wa: true });
      if (d === "2") return ask("wa_send_phone", P_PHONE, { wa: true });
      const last = await lastIncomingConversation().catch(() => null);
      if (!last) return ask("wa_send_target", `אין שיחה אחרונה. ${P_TARGET}`, { wa: true });
      return typeStep({ wa: true, phone: last.phone, name: last.name });
    }
    case "wa_send_phone": {
      const phone = normalizeTypedPhone(d);
      if (!phone) return ask("wa_send_phone", `המספר לא תקין. ${P_PHONE}`, { wa: true }, true);
      return ask(
        "wa_send_phone_confirm",
        `המספר שהקשתם הוא ${spokenDigits(localPhone(phone))}. אחד, לאישור המספר. שתיים, להקשה מחדש.`,
        { wa: true, phone, name: null },
      );
    }
    case "wa_send_phone_confirm": {
      if (d === "2") return ask("wa_send_phone", P_PHONE, { wa: true });
      return typeStep({ wa: true, phone: draft.phone, name: null });
    }
    case "wa_send_type": {
      if (d === "9") return ask("wa_menu", P_MENU, { wa: true });
      if (d === "1") return ask("wa_send_template", P_TEMPLATE, draft);
      return ask("wa_send_speak", P_SPEAK, draft);
    }
    case "wa_send_template": {
      if (d === "9") return typeStep(draft);
      const choice = WA_TEMPLATE_CHOICES.find((c) => c.digit === Number(d));
      if (!choice) return same();
      return ask(
        "wa_send_confirm_template",
        `לשלוח אל ${targetSpoken(draft)} את התבנית ${choice.say}? אחד, לשליחה. שתיים, לביטול.`,
        { ...draft, templateId: choice.id },
      );
    }
    case "wa_send_speak": {
      const text = (input.speech ?? "").trim();
      if (text.length < 2) return same(`לא שמעתי. ${P_SPEAK}`);
      return ask(
        "wa_send_confirm_text",
        `ההודעה היא: ${cleanForSpeech(text, 500)}. אחד, לשליחה כהודעת טקסט. שתיים, להקלטה מחדש.`,
        { ...draft, text },
      );
    }
    case "wa_send_confirm_text": {
      if (d === "2") return ask("wa_send_speak", P_SPEAK, draft);
      if (!draft.phone || !draft.text) return ask("wa_menu", `משהו השתבש. ${P_MENU}`, { wa: true });
      const r = await sendOwnerText(draft.phone, draft.text);
      return ask("wa_menu", `${r.message} ${P_MENU}`, { wa: true });
    }
    case "wa_send_confirm_template": {
      if (d === "2") return ask("wa_menu", `בוטל. ${P_MENU}`, { wa: true });
      if (!draft.phone || !draft.templateId) return ask("wa_menu", `משהו השתבש. ${P_MENU}`, { wa: true });
      const r = await sendOwnerTemplate(draft.phone, draft.templateId, draft.name);
      return ask("wa_menu", `${r.message} ${P_MENU}`, { wa: true });
    }
    case "wa_hear_menu": {
      if (d === "9") return ask("wa_menu", P_MENU, { wa: true });
      if (d === "1") {
        try {
          const report = await buildRecentReport(5);
          return ask("wa_hear_menu", `${report.text} ${P_HEAR}`, { wa: true, hearLast: report.last }, false, HEARD_LOG);
        } catch (e) {
          console.error("[SWEETBABY] voice admin: repeating the last WhatsApp messages failed", e);
          return ask("wa_hear_menu", `לא הצלחתי לקרוא את ההודעות כרגע. ${P_HEAR}`, draft);
        }
      }
      if (d === "3") return ask("wa_send_phone", P_PHONE, { wa: true });
      // d === "2": reply to whoever wrote last
      if (!draft.hearLast) return ask("wa_hear_menu", `אין למי להשיב. ${P_HEAR}`, draft);
      return typeStep({ wa: true, phone: draft.hearLast.phone, name: draft.hearLast.name });
    }
  }
}

/** The approved templates the phone tools may send (same ids as WA_TEMPLATE_CHOICES). */
export const WA_TEMPLATE_ENUM = ["session_reminder", "session_confirmed", "session_feedback"] as const;
export const WA_TEMPLATE_IDS: string[] = WHATSAPP_TEMPLATES.map((t) => t.id);
