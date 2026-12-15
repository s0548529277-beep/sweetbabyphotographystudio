// Auto-reply bot for the WhatsApp channel — reuses the exact same AI prompt
// and tools as the site-chat bot (SYSTEM + buildToolRules + buildAssistantTools
// in ai.functions.ts / ai-tools.server.ts) so a change to either one keeps
// both channels in sync automatically. See AGENTS.md's "phone voice bot" note
// for the parallel pattern on the Twilio/Yemot phone lines — this is the
// third channel sharing the same conversation logic.
//
// Per-phone state lives in whatsapp_bot_sessions (messages history,
// handoff_requested_at) — a small rolling window, not the full
// whatsapp_messages log, so the AI prompt doesn't grow unbounded.
import { stepCountIs, type ModelMessage, type UserContent } from "ai";
import { generateTextResilient } from "./ai-gateway.server";
import { buildAssistantTools } from "./ai-tools.server";
import { SYSTEM, buildToolRules } from "./ai.functions";
import { sendWhatsAppText } from "./whatsapp.server";
import {
  BURST_WINDOW_MS,
  FILE_READ_SYSTEM_NOTE,
  buildFileHistoryNote,
  buildFileReadContext,
  extractReadSummary,
  shouldSkipFileBurst,
  withBotMark,
  type ReadableBotFileKind,
} from "./whatsapp-bot-files";
import {
  CONVERSATION_KIND_NOTE,
  KIND_STATE_KEY,
  appendUserOnly,
  extractConversationKind,
  kindOfPhone,
  parseKindState,
  previousKindNote,
  withKind,
  type ConversationKind,
} from "./whatsapp-conversation-kind";
import { DEFAULT_BUSINESS_PHONE } from "./whatsapp-numbers";
import { planNonTextReply, type LegacyNonTextPlan, type ReadNonTextPlan } from "./whatsapp-nontext";
import {
  PRICE_LIST_ASK_TEXT,
  PRICE_LIST_OPTION,
  PRICE_LIST_PROMPT_NOTE,
  buildWhatsAppPriceList,
  planPriceList,
  type PriceListPlan,
} from "./whatsapp-price-list";

const STUDIO_EMAIL = "m0548529277@gmail.com";
const MAX_HISTORY_MESSAGES = 20;

type HistoryMsg = { role: "user" | "assistant"; content: string };

// Narrow, explicit phrase list — same reasoning as wantsToBookNow in
// voice-menu.server.ts: a customer asking for a real person should reliably
// hand off, not depend on the AI's own judgement call on that specific turn.
// 2026-11-02: the bare word "מיכל" was removed — the studio belongs to a
// photographer named Michal, so customers write "היי מיכל…" / "צילומים עם מיכל"
// all the time and the bot went silent after the first message. Only explicit
// requests to speak with her trigger a handoff now.
const HANDOFF_PHRASES = [
  "לדבר עם מיכל",
  "לדבר איתה",
  "רוצה את מיכל",
  "מבקשת את מיכל",
  "מבקש את מיכל",
  "שמיכל תחזור",
  "שמיכל תתקשר",
  "מיכל תחזור",
  "מיכל תתקשר",
  "מיכל בבקשה",
  "נציג",
  "נציגה",
  "בן אדם",
  "בנאדם",
  "אדם אמיתי",
  "לדבר עם מישהי",
  "לדבר עם בן אדם",
  "לדבר איתך",
  "רוצה לדבר עם אדם",
  "רוצה אדם",
];

export function wantsHumanHandoff(text: string): boolean {
  const normalized = text.trim();
  return HANDOFF_PHRASES.some((p) => normalized.includes(p));
}

// Lets a customer explicitly restart the conversation — e.g. after a long
// gap, or if the bot got confused on a previous thread — without needing an
// admin to clear anything. Per owner's explicit request alongside this
// feature: "ואפשרות לפתוח שיחה חדשה" (also give an option to start a new
// conversation).
const NEW_CONVERSATION_PHRASES = [
  "שיחה חדשה",
  "התחל שיחה חדשה",
  "התחילי שיחה חדשה",
  "להתחיל מחדש",
  "תתחילי מחדש",
  "אפשר להתחיל מחדש",
  "איפוס שיחה",
  "לאפס את השיחה",
];

export function wantsNewConversation(text: string): boolean {
  const normalized = text.trim();
  return NEW_CONVERSATION_PHRASES.some((p) => normalized.includes(p));
}

async function loadSession(
  supabaseAdmin: any,
  phone: string,
): Promise<{ messages: HistoryMsg[]; handoffRequestedAt: string | null }> {
  const { data } = await supabaseAdmin
    .from("whatsapp_bot_sessions")
    .select("messages, handoff_requested_at")
    .eq("phone", phone)
    .maybeSingle();
  return {
    messages: Array.isArray(data?.messages) ? (data.messages as HistoryMsg[]) : [],
    handoffRequestedAt: data?.handoff_requested_at ?? null,
  };
}

async function saveSession(
  supabaseAdmin: any,
  phone: string,
  messages: HistoryMsg[],
  handoffRequestedAt: string | null,
) {
  await supabaseAdmin.from("whatsapp_bot_sessions").upsert(
    {
      phone,
      messages: messages.slice(-MAX_HISTORY_MESSAGES),
      handoff_requested_at: handoffRequestedAt,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "phone" },
  );
}

async function notifyStudioOfHandoff(phone: string, contactName: string | null, text: string) {
  try {
    const { sendGmail } = await import("@/integrations/google/gmail.server");
    const html = `<p>לקוחה ${contactName ? `<strong>${contactName}</strong> ` : ""}(${phone}) מבקשת לדבר איתך בוואטסאפ ולא עם הבוט.</p><p>ההודעה שלה: "${text}"</p><p>אפשר להשיב לה ישירות מ-/admin/whatsapp.</p>`;
    await sendGmail({ to: STUDIO_EMAIL, subject: `💬 לקוחה מחכה לך בוואטסאפ — ${contactName || phone}`, html });
  } catch (e) {
    console.error("[SWEETBABY] whatsapp handoff email failed", e);
  }
}

type Session = { messages: HistoryMsg[]; handoffRequestedAt: string | null };

/** Who sent an outgoing row (whatsapp_messages.sent_by): every automatic reply is "bot", the handoff sentence "bot_handoff". */
type BotSender = "bot" | "bot_handoff";

/** The stored media of the incoming message, as the webhook already saved it (nothing is stored again here). */
export type BotIncomingFile = {
  url: string;
  mime: string;
  filename: string | null;
  size?: number | null;
  /** WhatsApp message id of THIS message, used to tell the first file of a burst from the later ones. */
  wamid?: string | null;
};

/** Seconds the AI gets per attempt on a file turn (a video or a long PDF is slower than a text question). */
const FILE_READ_AI_TIMEOUT_MS = 35_000;

/** Options-center switch; any failure to read it returns `fallback` (never throws). */
async function optionOn(key: string, fallback: boolean): Promise<boolean> {
  try {
    const { isSiteOptionOn } = await import("./site-options.server");
    return await isSiteOptionOn(key);
  } catch (e) {
    console.error("[SWEETBABY] whatsapp bot option read failed", key, e);
    return fallback;
  }
}

/**
 * The I/O this module runs on (database, WhatsApp send, AI, file download, options). Production always uses the real
 * implementations below; the tests replace single entries with fakes so the fallback and "never send twice" rules can
 * be checked without a network, a database or a real AI.
 */
export const botIo = {
  db: async (): Promise<any> => (await import("@/integrations/supabase/client.server")).supabaseAdmin,
  sendText: (to: string, body: string) => sendWhatsAppText(to, body),
  generate: (args: Parameters<typeof generateBotAiReply>[0]) => generateBotAiReply(args),
  readFile: async (kind: ReadableBotFileKind, file: { url: string; mime: string | null | undefined; filename: string | null | undefined }) =>
    (await import("./whatsapp-bot-files.server")).readBotFile(kind, file),
  option: (key: string, fallback: boolean) => optionOn(key, fallback),
};

/** Thrown only when the AI produced NO usable answer, i.e. before anything was sent, so a fallback is safe. */
class AiStageError extends Error {
  constructor(public reason: unknown) {
    super("ai stage failed");
    this.name = "AiStageError";
  }
}

/**
 * One AI turn with the exact prompt and tools of the site bot (SYSTEM + tool rules + the owner's extra knowledge). The
 * text path and the file path both go through here, so a change to the prompt or the tools applies to both. Returns the
 * raw answer; sending and saving are the caller's job.
 */
async function generateBotAiReply(args: {
  history: HistoryMsg[];
  userContent: UserContent;
  /** Appended AFTER everything else; only ever adds rules. */
  extraSystem?: string;
  timeoutMs?: number;
}): Promise<string> {
  const { israelNow } = await import("./availability.server");
  const now = israelNow();
  const { getBotKnowledgeText } = await import("./bot-knowledge.functions");
  const extraKnowledge = await getBotKnowledgeText();
  const toolRules = buildToolRules(now);
  const channelNote =
    "\n\nאת עונה כאן בתוך שיחת וואטסאפ, לא באתר — אם צריך לינק לעמוד באתר, כתבי אותו כקישור מלא (https://...) כדי שיהיה אפשר ללחוץ עליו גם מוואטסאפ.";
  const messages: ModelMessage[] = [
    ...args.history.map((m) => ({ role: m.role, content: m.content }) as ModelMessage),
    { role: "user", content: args.userContent },
  ];

  const { text } = await generateTextResilient(
    {
      system: await (await import("./site-options.server")).adaptPromptToOptions(
        SYSTEM + channelNote + toolRules + extraKnowledge + CONVERSATION_KIND_NOTE + (args.extraSystem ?? ""),
      ),
      // WhatsApp has no real account/login concept here — treated the same
      // as an unauthenticated site visitor (no create_studio_booking access).
      messages,
      tools: buildAssistantTools({ isAuthenticated: false }),
      stopWhen: stepCountIs(8),
    },
    args.timeoutMs,
  );
  return text;
}

/** The saved kind of every conversation (map in app_settings). Never throws: any failure means "nothing known". */
async function recallKinds(supabaseAdmin: any) {
  try {
    const { data } = await supabaseAdmin.from("app_settings").select("value").eq("key", KIND_STATE_KEY).maybeSingle();
    return parseKindState(data?.value);
  } catch (e) {
    console.error("[SWEETBABY] whatsapp conversation kinds read failed", e);
    return parseKindState(null);
  }
}

/** The hint "this conversation was classified as X before" for the next AI turn (empty when nothing is known). */
async function previousKindOf(supabaseAdmin: any, phone: string): Promise<string> {
  return previousKindNote(kindOfPhone(await recallKinds(supabaseAdmin), phone));
}

/**
 * Remembers the latest kind of this conversation, shown as a tag in /admin/whatsapp. Best effort and never throws: a
 * failed save must not stop the answer (or the silence for a personal message).
 */
async function rememberKind(supabaseAdmin: any, phone: string, kind: ConversationKind): Promise<void> {
  try {
    const state = await recallKinds(supabaseAdmin);
    await supabaseAdmin
      .from("app_settings")
      .upsert({ key: KIND_STATE_KEY, value: JSON.stringify(withKind(state, phone, kind)), updated_at: new Date().toISOString() });
  } catch (e) {
    console.error("[SWEETBABY] whatsapp conversation kind save failed", e);
  }
}

/**
 * Sends one automatic message to the customer. While the options-center switch "whatsapp_bot_mark" is on it starts
 * with the robot, so the customer knows a bot answered. Returns the text that was ACTUALLY sent (this is what is logged;
 * the saved conversation history keeps the unmarked text so the model does not learn to imitate the mark).
 */
async function sendBotText(phone: string, text: string): Promise<{ wamid: string | null; sent: string }> {
  const sent = withBotMark(text, await botIo.option("whatsapp_bot_mark", true));
  const { wamid } = await botIo.sendText(phone, sent);
  return { wamid, sent };
}

/**
 * Runs one auto-reply turn for an incoming WhatsApp text message and sends
 * the reply back over WhatsApp. Called from the webhook handler right after
 * the incoming message is logged. Never throws — a failure here shouldn't
 * fail the whole webhook delivery (the inbound message is already saved).
 */
export async function runWhatsAppBotReply(
  phone: string,
  contactName: string | null,
  incomingText: string,
): Promise<void> {
  try {
    const supabaseAdmin = await botIo.db();
    const session = await loadSession(supabaseAdmin, phone);

    if (wantsNewConversation(incomingText)) {
      await saveSession(supabaseAdmin, phone, [], null);
      // Marked like every other automatic reply: it is the bot talking, even though the customer asked for it.
      const { wamid, sent } = await sendBotText(phone, "התחלנו שיחה חדשה 💗 איך אפשר לעזור?");
      await logOutgoing(supabaseAdmin, phone, wamid, sent, "bot");
      return;
    }

    // Already handed off to Michal — stay silent so she isn't undercut by
    // the bot replying over her while she's handling this herself. An admin
    // clears this from /admin/whatsapp once the conversation is done.
    if (session.handoffRequestedAt) return;

    if (wantsHumanHandoff(incomingText)) {
      const nowIso = new Date().toISOString();
      await saveSession(supabaseAdmin, phone, [...session.messages, { role: "user", content: incomingText }], nowIso);
      await notifyStudioOfHandoff(phone, contactName, incomingText);
      const { wamid, sent } = await sendBotText(
        phone,
        "בטח 💗 שלחתי הודעה למיכל והיא תחזור אלייך בהקדם. אם זה דחוף אפשר גם להתקשר.",
      );
      await logOutgoing(supabaseAdmin, phone, wamid, sent, "bot_handoff");
      return;
    }

    // The photographer's price list (owner request 2026-12-13). Decided by code, never by the model: a clear price
    // question about newborn / family / halaka / one year gets the fixed, designed list; a bare "מחירון" gets one
    // short question. Everything else (studio, props, birth basket, no price word) continues to the AI below.
    const priceListOn = await botIo.option(PRICE_LIST_OPTION, true);
    if (priceListOn) {
      const lastBot = [...session.messages].reverse().find((m) => m.role === "assistant")?.content ?? null;
      const plan = planPriceList(incomingText, lastBot);
      if (plan) {
        await runPriceListReply(supabaseAdmin, phone, session, incomingText, plan);
        return;
      }
    }

    const history: HistoryMsg[] = [...session.messages, { role: "user", content: incomingText }];
    const extraSystem = (await previousKindOf(supabaseAdmin, phone)) + (priceListOn ? PRICE_LIST_PROMPT_NOTE : "");
    const raw = await botIo.generate({
      history: session.messages,
      userContent: incomingText,
      extraSystem: extraSystem || undefined,
    });
    // The model ends its answer with [[סוג: …]]; it is cut here and never sent.
    const { reply: text, kind } = extractConversationKind(raw);
    if (kind) await rememberKind(supabaseAdmin, phone, kind);

    // A personal message (family, friends, suppliers) gets no answer at all. The text stays in the history, so a
    // later question from the same number still has its context.
    if (kind === "personal") {
      await saveSession(supabaseAdmin, phone, appendUserOnly(session.messages, incomingText), null);
      return;
    }
    if (!text) {
      console.error("[SWEETBABY] whatsapp bot produced an empty reply, nothing sent");
      return;
    }

    const { wamid, sent } = await sendBotText(phone, text);
    await saveSession(supabaseAdmin, phone, [...history, { role: "assistant", content: text }], null);
    await logOutgoing(supabaseAdmin, phone, wamid, sent, "bot");
  } catch (e) {
    console.error("[SWEETBABY] whatsapp bot reply failed", e);
  }
}

/**
 * Sends the price list(s) (or the one question "which list?") and keeps the conversation history in step: the sent
 * text is saved UNMARKED as the assistant's message, so a follow-up ("what does the Pampering package include?") is
 * answered from what the customer actually saw. If a send fails halfway, what was already sent is still saved.
 */
async function runPriceListReply(
  supabaseAdmin: any,
  phone: string,
  session: Session,
  incomingText: string,
  plan: PriceListPlan,
): Promise<void> {
  const texts = plan.kind === "ask" ? [PRICE_LIST_ASK_TEXT] : plan.lists.map((k) => buildWhatsAppPriceList(k));
  const delivered: string[] = [];
  try {
    for (const text of texts) {
      const { wamid, sent } = await sendBotText(phone, text);
      delivered.push(text);
      await logOutgoing(supabaseAdmin, phone, wamid, sent, "bot");
    }
  } finally {
    if (delivered.length > 0) {
      await saveSession(
        supabaseAdmin,
        phone,
        [...session.messages, { role: "user", content: incomingText }, { role: "assistant", content: delivered.join("\n\n") }],
        null,
      );
      if (plan.kind === "send") await rememberKind(supabaseAdmin, phone, "photo");
    }
  }
}

/**
 * Answers an incoming message that is not plain text (voice note, photo,
 * video, file, location, contact card). What happens is decided by the pure
 * `planNonTextReply`:
 *  - `read`  (option "whatsapp_bot_reads_files"): the file is opened and the AI answers it like a text message;
 *            any failure BEFORE the answer is sent falls back to the old plan below;
 *  - `ai`    a caption goes to the normal AI reply;
 *  - `fixed` a short FIXED reply (never an availability / price claim);
 *  - `none`  reactions and stickers get nothing.
 * Never throws.
 */
export async function runWhatsAppNonTextReply(
  phone: string,
  contactName: string | null,
  type: string,
  caption: string | null,
  file: BotIncomingFile | null = null,
): Promise<void> {
  try {
    const readFiles = file ? await botIo.option("whatsapp_bot_reads_files", false) : false;
    const plan = planNonTextReply(type, caption, {
      readFiles,
      file: file ? { mime: file.mime, filename: file.filename, size: file.size } : null,
    });
    if (plan.kind === "none") return;
    if (plan.kind === "read" && file) {
      const outcome = await runFileReadTurn(phone, plan, file);
      if (outcome === "done") return;
      // Could not read / answer it: the customer still gets what she got before this feature existed.
      await runLegacyNonTextPlan(phone, contactName, plan.fallback);
      return;
    }
    if (plan.kind === "read") return; // unreachable: a read plan needs file details
    await runLegacyNonTextPlan(phone, contactName, plan);
  } catch (e) {
    console.error("[SWEETBABY] whatsapp non-text reply failed", e);
  }
}

/** The pre-existing behaviour for a non-text message: AI on the caption, or one fixed reply. */
async function runLegacyNonTextPlan(phone: string, contactName: string | null, plan: LegacyNonTextPlan): Promise<void> {
  if (plan.kind === "none") return;
  if (plan.kind === "ai") {
    await runWhatsAppBotReply(phone, contactName, plan.text);
    return;
  }
  const supabaseAdmin = await botIo.db();
  const session = await loadSession(supabaseAdmin, phone);
  // Same rule as the text bot: once the conversation was handed to Michal
  // the bot stays silent.
  if (session.handoffRequestedAt) return;
  // Someone who sends five photos in a row gets ONE explanation, not five. The sent text may carry the bot mark, so
  // both spellings are matched.
  const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: recent } = await supabaseAdmin
    .from("whatsapp_messages")
    .select("id")
    .eq("direction", "out")
    .eq("phone", phone)
    .in("body", [plan.reply, withBotMark(plan.reply, true)])
    .gte("created_at", since)
    .limit(1);
  if (recent && recent.length > 0) return;
  const { wamid, sent } = await sendBotText(phone, plan.reply);
  await saveSession(
    supabaseAdmin,
    phone,
    [...session.messages, { role: "user", content: plan.historyNote }, { role: "assistant", content: plan.reply }],
    null,
  );
  await logOutgoing(supabaseAdmin, phone, wamid, sent, "bot");
}

/**
 * How many files OF THE SAME KIND this customer sent before this one inside the burst window (0 = this is the first).
 * An album is several photos in a row; a voice note followed by a photo are two different things and both get an answer.
 */
async function filesBeforeInBurst(supabaseAdmin: any, phone: string, wamid: string | null | undefined): Promise<number> {
  try {
    const since = new Date(Date.now() - BURST_WINDOW_MS).toISOString();
    const { data } = await supabaseAdmin
      .from("whatsapp_messages")
      .select("wa_message_id, created_at, media_type")
      .eq("direction", "in")
      .eq("phone", phone)
      .not("media_url", "is", null)
      .gte("created_at", since)
      .order("created_at", { ascending: true })
      .order("wa_message_id", { ascending: true });
    const all = (Array.isArray(data) ? data : []) as Array<{ wa_message_id: string | null; media_type?: string | null }>;
    const ownRow = wamid ? all.find((r) => r.wa_message_id === wamid) : undefined;
    // Compare only with files of the same type (when the type is known), so a photo after a voice note is not an "album".
    const sameKind = ownRow?.media_type ? all.filter((r) => !r.media_type || r.media_type === ownRow.media_type) : all;
    const own = wamid ? sameKind.findIndex((r) => r.wa_message_id === wamid) : -1;
    return own >= 0 ? own : Math.max(0, sameKind.length - 1);
  } catch (e) {
    console.error("[SWEETBABY] whatsapp burst check failed", e);
    return 0;
  }
}

/** Keeps the reason of the last failed file reading in app_settings, so a "the bot could not read my file" report can be traced. */
async function rememberFileReadFailure(supabaseAdmin: any, kind: string, reason: string): Promise<void> {
  try {
    await supabaseAdmin.from("app_settings").upsert(
      { key: "whatsapp_file_read_last_error", value: JSON.stringify({ at: new Date().toISOString(), kind, reason: reason.slice(0, 600) }) },
      { onConflict: "key" },
    );
  } catch (e) {
    console.error("[SWEETBABY] could not save the file read failure", e);
  }
}

function excerptOf(text: string | null): string | null {
  if (!text) return null;
  const flat = text.replace(/\s+/g, " ").trim();
  return flat ? (flat.length > 160 ? `${flat.slice(0, 159)}…` : flat) : null;
}

/**
 * Opens the file the customer sent and answers it through the same AI turn as a text message.
 * Returns "done" when nothing more should happen (answered, or deliberately silent), "fallback" when it could not be
 * read or the AI gave nothing — and in that case NOTHING has been sent, so the caller can use the old reply.
 * Once the send has started this never returns "fallback" (the customer must never get two replies).
 */
async function runFileReadTurn(
  phone: string,
  plan: ReadNonTextPlan,
  file: BotIncomingFile,
): Promise<"done" | "fallback"> {
  const supabaseAdmin = await botIo.db();
  const session: Session = await loadSession(supabaseAdmin, phone);
  if (session.handoffRequestedAt) return "done";

  // A caption that asks for a person / a fresh start is handled by the text path (which owns those phrases).
  if (plan.caption && (wantsHumanHandoff(plan.caption) || wantsNewConversation(plan.caption))) return "fallback";

  // An album of ten photos gets one answer, not ten (and ten AI calls).
  const position = await filesBeforeInBurst(supabaseAdmin, phone, file.wamid);
  if (shouldSkipFileBurst(position, !!plan.caption)) return "done";

  // ---- everything up to the AI answer: any failure here leaves the customer untouched --------------------------
  let answer = "";
  let summary: string | null = null;
  let extractedText: string | null = null;
  let kind: ConversationKind | null = null;
  try {
    const read = await botIo.readFile(plan.fileKind, { url: file.url, mime: file.mime, filename: file.filename });
    extractedText = read.extractedText;
    const userContent: UserContent = [
      { type: "text", text: buildFileReadContext(plan.fileKind, file.filename, plan.caption) },
      ...read.parts,
    ];
    const raw = await botIo.generate({
      history: session.messages,
      userContent,
      extraSystem: FILE_READ_SYSTEM_NOTE + (await previousKindOf(supabaseAdmin, phone)),
      timeoutMs: FILE_READ_AI_TIMEOUT_MS,
    }).catch((e) => {
      throw new AiStageError(e);
    });
    const kinded = extractConversationKind(raw);
    kind = kinded.kind;
    const parsed = extractReadSummary(kinded.reply);
    // A personal file (a family photo, a supplier's invoice) is deliberately answered with nothing; any other empty
    // answer means the AI failed and the old fixed reply is used.
    if (!parsed.reply && kind !== "personal") throw new AiStageError("empty answer");
    answer = parsed.reply;
    summary = parsed.summary;
  } catch (e) {
    const why = e instanceof AiStageError ? e.reason : e;
    const whyText = why instanceof Error ? why.message : String(why);
    console.error("[SWEETBABY] whatsapp file read failed, using the fixed reply", plan.fileKind, whyText);
    await rememberFileReadFailure(supabaseAdmin, plan.fileKind, `${e instanceof AiStageError ? "ai" : "read"}: ${whyText}`);
    return "fallback";
  }

  if (kind) await rememberKind(supabaseAdmin, phone, kind);
  if (kind === "personal") {
    // No reply for a personal message; the history keeps a text note of the file for later context.
    const note = buildFileHistoryNote(plan.fileKind, file.filename, summary ?? excerptOf(extractedText), plan.caption);
    await saveSession(supabaseAdmin, phone, appendUserOnly(session.messages, note), null);
    return "done";
  }

  // ---- from here on the answer is going out: no fallback any more -----------------------------------------------
  try {
    const { wamid, sent } = await sendBotText(phone, answer);
    const note = buildFileHistoryNote(plan.fileKind, file.filename, summary ?? excerptOf(extractedText), plan.caption);
    await saveSession(
      supabaseAdmin,
      phone,
      [...session.messages, { role: "user", content: note }, { role: "assistant", content: answer }],
      null,
    );
    await logOutgoing(supabaseAdmin, phone, wamid, sent, "bot");
  } catch (e) {
    console.error("[SWEETBABY] whatsapp file reply send failed", plan.fileKind, e);
  }
  return "done";
}

/**
 * Logs the outgoing row. `sent_by` came with migration 0056; if the live table does not have the column yet, the
 * insert is retried without it so the message is still logged.
 */
async function logOutgoing(
  supabaseAdmin: any,
  phone: string,
  wamid: string | null,
  body: string,
  sentBy: BotSender = "bot",
) {
  const row = {
    wa_message_id: wamid,
    direction: "out",
    phone,
    body,
    status: "sent",
    business_phone: DEFAULT_BUSINESS_PHONE,
  };
  let { error } = await supabaseAdmin.from("whatsapp_messages").insert({ ...row, sent_by: sentBy });
  if (error && JSON.stringify(error).includes("sent_by")) {
    ({ error } = await supabaseAdmin.from("whatsapp_messages").insert(row));
  }
  if (error) console.error("[SWEETBABY] whatsapp bot outgoing log failed", error);
}
