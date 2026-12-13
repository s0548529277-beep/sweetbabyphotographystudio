// Orchestration tests for the WhatsApp bot: the fallback rules, "never send twice", the bot mark and `sent_by`.
// Everything outside the module (database, WhatsApp send, AI, file download, options) is replaced through `botIo`,
// so nothing here touches a network, a database or a real AI.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { BotFileError } from "./whatsapp-bot-files.server";
import { botIo, runWhatsAppBotReply, runWhatsAppNonTextReply } from "./whatsapp-bot.server";
import { KIND_STATE_KEY, parseKindState } from "./whatsapp-conversation-kind";
import { PRICE_LIST_ASK_TEXT, PRICE_LIST_PROMPT_NOTE, buildWhatsAppPriceList } from "./whatsapp-price-list";

type Row = Record<string, any>;

type FakeState = {
  session: { messages: Array<{ role: string; content: string }>; handoff_requested_at: string | null } | null;
  inboundMedia: Array<{ wa_message_id: string; media_type?: string }>;
  recentOut: Row[];
  /** Simulates a live table that has no sent_by column yet. */
  noSentByColumn: boolean;
  inserts: Row[];
  /** Upserts into whatsapp_bot_sessions (the saved conversation history). */
  upserts: Row[];
  /** app_settings: the conversation-kind map lives here. */
  settings: Record<string, string>;
  settingsUpserts: Row[];
};

function makeDb(state: FakeState) {
  const from = (table: string) => {
    const ctx = { table, filters: [] as Array<[string, string, unknown]> };
    const settingKey = () => String(ctx.filters.find((f) => f[1] === "key")?.[2] ?? "");
    const b: any = {
      select: () => b,
      eq: (k: string, v: unknown) => (ctx.filters.push(["eq", k, v]), b),
      in: (k: string, v: unknown) => (ctx.filters.push(["in", k, v]), b),
      not: () => b,
      gte: () => b,
      order: () => b,
      limit: () => b,
      maybeSingle: () => {
        if (ctx.table === "app_settings") {
          const v = state.settings[settingKey()];
          return Promise.resolve({ data: v === undefined ? null : { value: v }, error: null });
        }
        return Promise.resolve({ data: ctx.table === "whatsapp_bot_sessions" ? state.session : null, error: null });
      },
      insert: (row: Row) => {
        if (state.noSentByColumn && "sent_by" in row) {
          return Promise.resolve({ error: { message: "Could not find the 'sent_by' column of 'whatsapp_messages' in the schema cache" } });
        }
        state.inserts.push(row);
        return Promise.resolve({ error: null });
      },
      upsert: (row: Row) => {
        if (ctx.table === "app_settings") {
          state.settings[String(row.key)] = String(row.value);
          state.settingsUpserts.push(row);
        } else {
          state.upserts.push(row);
        }
        return Promise.resolve({ error: null });
      },
      then: (res: any, rej: any) => {
        const dir = ctx.filters.find((f) => f[1] === "direction")?.[2];
        const data = ctx.table === "whatsapp_messages" ? (dir === "in" ? state.inboundMedia : state.recentOut) : [];
        return Promise.resolve({ data, error: null }).then(res, rej);
      },
    };
    return b;
  };
  return { from };
}

const real = { ...botIo };
let state: FakeState;
let sent: Array<{ to: string; body: string }>;
let generated: Array<Parameters<typeof botIo.generate>[0]>;
let options: Record<string, boolean>;
let genImpl: () => Promise<string>;
let readImpl: () => Promise<any>;
let sendImpl: () => void;

beforeEach(() => {
  state = { session: null, inboundMedia: [{ wa_message_id: "wamid.me" }], recentOut: [], noSentByColumn: false, inserts: [], upserts: [], settings: {}, settingsUpserts: [] };
  sent = [];
  generated = [];
  // The price-list switch is OFF here so the older tests keep describing the AI path exactly as before; the "price list" block turns it on.
  options = { whatsapp_bot_reads_files: true, whatsapp_bot_mark: true, whatsapp_bot_price_list: false };
  genImpl = async () => "היי! אשמח לעזור.\n[[סיכום: שואלת על שכירת הסטודיו]]";
  readImpl = async () => ({ parts: [{ type: "file", data: { type: "data", data: new Uint8Array([1]) }, mediaType: "audio/ogg" }], extractedText: null, truncated: false });
  sendImpl = () => undefined;
  botIo.db = async () => makeDb(state);
  botIo.sendText = (async (to: string, body: string) => {
    sendImpl();
    sent.push({ to, body });
    return { wamid: `wamid.out${sent.length}` };
  }) as any;
  botIo.generate = async (args) => {
    generated.push(args);
    return genImpl();
  };
  botIo.readFile = (async () => readImpl()) as any;
  botIo.option = async (key: string, fallback: boolean) => (key in options ? options[key] : fallback);
});

afterEach(() => {
  Object.assign(botIo, real);
});

const voice = { url: "https://x/voice.ogg", mime: "audio/ogg", filename: null, size: 30_000, wamid: "wamid.me" };
const FIXED_PREFIX = "קיבלתי את ההקלטה";

describe("file reading is OFF", () => {
  test("a voice note gets the old fixed reply, marked, and the AI is not called", async () => {
    options.whatsapp_bot_reads_files = false;
    await runWhatsAppNonTextReply("972501", "דנה", "audio", null, voice);
    expect(generated).toHaveLength(0);
    expect(sent).toHaveLength(1);
    expect(sent[0].body.startsWith("🤖 " + FIXED_PREFIX)).toBe(true);
    expect(state.inserts[0].body).toBe(sent[0].body);
    expect(state.inserts[0].sent_by).toBe("bot");
  });

  test("a photo with a caption still goes to the AI as text only (no file part)", async () => {
    options.whatsapp_bot_reads_files = false;
    await runWhatsAppNonTextReply("972501", null, "image", "כמה עולה?", { ...voice, mime: "image/jpeg" });
    expect(generated).toHaveLength(1);
    expect(generated[0].userContent).toBe("[הלקוחה צירפה תמונה] כמה עולה?");
    expect(generated[0].extraSystem).toBeUndefined();
  });
});

describe("file reading is ON", () => {
  test("a voice note is read: one marked answer, a text-only history note, sent_by bot", async () => {
    await runWhatsAppNonTextReply("972501", "דנה", "audio", null, voice);
    expect(generated).toHaveLength(1);
    const content = generated[0].userContent as any[];
    expect(content[0]).toEqual({ type: "text", text: "[הלקוחה שלחה הקלטה קולית — הקשיבי לה והשיבי לה למה שנאמר בה]" });
    expect(content[1].type).toBe("file");
    expect(generated[0].extraSystem).toContain("[[סיכום:");
    expect(generated[0].timeoutMs).toBeGreaterThan(25_000);

    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe("🤖 היי! אשמח לעזור.");
    expect(sent[0].body).not.toContain("סיכום");

    expect(state.inserts).toHaveLength(1);
    expect(state.inserts[0]).toMatchObject({ direction: "out", phone: "972501", body: "🤖 היי! אשמח לעזור.", sent_by: "bot" });

    const saved = state.upserts[0].messages;
    expect(saved).toEqual([
      { role: "user", content: "[הלקוחה שלחה הקלטה קולית: שואלת על שכירת הסטודיו]" },
      { role: "assistant", content: "היי! אשמח לעזור." },
    ]);
    // no bytes anywhere in what is stored
    expect(JSON.stringify(state.upserts)).not.toContain("Uint8Array");
  });

  test("the previous conversation travels with the file", async () => {
    state.session = { messages: [{ role: "user", content: "שלום" }, { role: "assistant", content: "היי" }], handoff_requested_at: null };
    await runWhatsAppNonTextReply("972501", null, "audio", null, voice);
    expect(generated[0].history).toEqual([{ role: "user", content: "שלום" }, { role: "assistant", content: "היי" }]);
    expect(state.upserts[0].messages).toHaveLength(4);
  });

  test("a document keeps its name in the history note and the caption goes to the model", async () => {
    readImpl = async () => ({ parts: [{ type: "text", text: "--- תוכן הקובץ ---\nהצעה\n--- סוף ---" }], extractedText: "הצעה", truncated: false });
    genImpl = async () => "קראתי, תודה.";
    await runWhatsAppNonTextReply("972501", null, "document", "מה דעתך?", {
      url: "https://x/a.docx",
      mime: "application/zip",
      filename: "חוזה.docx",
      size: 9000,
      wamid: "wamid.me",
    });
    const content = generated[0].userContent as any[];
    expect(content[0].text).toContain('בשם "חוזה.docx"');
    expect(content[0].text).toContain("הכיתוב שלה: מה דעתך?");
    // no [[סיכום]] in the answer -> the history note falls back to an excerpt of the extracted text
    expect(state.upserts[0].messages[0].content).toBe('[הלקוחה שלחה מסמך Word בשם "חוזה.docx": הצעה · כיתוב: מה דעתך?]');
  });

  test("the bot mark can be switched off", async () => {
    options.whatsapp_bot_mark = false;
    await runWhatsAppNonTextReply("972501", null, "audio", null, voice);
    expect(sent[0].body).toBe("היי! אשמח לעזור.");
    expect(state.inserts[0].body).toBe("היי! אשמח לעזור.");
  });

  test("an answer that already starts with the robot is not marked twice", async () => {
    genImpl = async () => "🤖 תשובה";
    await runWhatsAppNonTextReply("972501", null, "audio", null, voice);
    expect(sent[0].body).toBe("🤖 תשובה");
  });
});

describe("fallbacks never leave the customer without exactly one reply", () => {
  test("download / extraction failure -> the fixed reply, once, AI never called", async () => {
    readImpl = async () => {
      throw new BotFileError("download", "HTTP 403");
    };
    await runWhatsAppNonTextReply("972501", null, "audio", null, voice);
    expect(generated).toHaveLength(0);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain(FIXED_PREFIX);
  });

  test("AI failure -> the fixed reply, once", async () => {
    genImpl = async () => {
      throw new Error("UnsupportedFunctionalityError: audio/ogg");
    };
    await runWhatsAppNonTextReply("972501", null, "audio", null, voice);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain(FIXED_PREFIX);
    expect(state.upserts[0].messages[0].content).toBe("[הלקוחה שלחה הקלטה קולית]");
  });

  test("an answer that is only the summary line -> the fixed reply", async () => {
    genImpl = async () => "[[סיכום: משהו]]";
    await runWhatsAppNonTextReply("972501", null, "audio", null, voice);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain(FIXED_PREFIX);
  });

  test("a photo with a caption whose reading fails falls back to the AI-on-caption reply", async () => {
    readImpl = async () => {
      throw new BotFileError("too_large");
    };
    await runWhatsAppNonTextReply("972501", null, "image", "כמה עולה?", { ...voice, mime: "image/jpeg" });
    expect(generated).toHaveLength(1);
    expect(generated[0].userContent).toBe("[הלקוחה צירפה תמונה] כמה עולה?");
    expect(sent).toHaveLength(1);
  });

  test("when the send itself fails there is NO second attempt", async () => {
    sendImpl = () => {
      throw new Error("Meta 131031");
    };
    await runWhatsAppNonTextReply("972501", null, "audio", null, voice);
    expect(generated).toHaveLength(1);
    expect(sent).toHaveLength(0);
    expect(state.inserts).toHaveLength(0);
  });
});

describe("silence rules", () => {
  test("a conversation handed to Michal stays silent (no download, no AI)", async () => {
    state.session = { messages: [], handoff_requested_at: "2026-12-09T10:00:00Z" };
    let downloaded = false;
    readImpl = async () => {
      downloaded = true;
      return { parts: [], extractedText: null, truncated: false };
    };
    await runWhatsAppNonTextReply("972501", null, "audio", null, voice);
    expect(sent).toHaveLength(0);
    expect(generated).toHaveLength(0);
    expect(downloaded).toBe(false);
  });

  test("the second photo of an album without a caption is not answered; with a caption it is", async () => {
    state.inboundMedia = [{ wa_message_id: "wamid.first" }, { wa_message_id: "wamid.me" }];
    await runWhatsAppNonTextReply("972501", null, "image", null, { ...voice, mime: "image/jpeg" });
    expect(sent).toHaveLength(0);
    expect(generated).toHaveLength(0);
    await runWhatsAppNonTextReply("972501", null, "image", "וזה?", { ...voice, mime: "image/jpeg" });
    expect(sent).toHaveLength(1);
  });

  test("a photo right after a voice note is a different kind of file, so it is answered", async () => {
    state.inboundMedia = [
      { wa_message_id: "wamid.voice", media_type: "audio" },
      { wa_message_id: "wamid.me", media_type: "image" },
    ];
    await runWhatsAppNonTextReply("972501", null, "image", null, { ...voice, mime: "image/jpeg" });
    expect(sent).toHaveLength(1);
  });

  test("two photos in a row are still an album even when a voice note came before them", async () => {
    state.inboundMedia = [
      { wa_message_id: "wamid.voice", media_type: "audio" },
      { wa_message_id: "wamid.first", media_type: "image" },
      { wa_message_id: "wamid.me", media_type: "image" },
    ];
    await runWhatsAppNonTextReply("972501", null, "image", null, { ...voice, mime: "image/jpeg" });
    expect(sent).toHaveLength(0);
  });

  test("the fourth file in a burst is never answered", async () => {
    state.inboundMedia = ["a", "b", "c", "wamid.me"].map((id) => ({ wa_message_id: id }));
    await runWhatsAppNonTextReply("972501", null, "image", "עוד אחת", { ...voice, mime: "image/jpeg" });
    expect(sent).toHaveLength(0);
  });

  test("reactions and stickers get nothing, even with a stored file", async () => {
    await runWhatsAppNonTextReply("972501", null, "reaction", null, null);
    await runWhatsAppNonTextReply("972501", null, "sticker", null, { ...voice, mime: "image/webp" });
    expect(sent).toHaveLength(0);
    expect(generated).toHaveLength(0);
  });

  test("a file the bot cannot read (zip) keeps the old fixed reply and is not downloaded", async () => {
    let downloaded = false;
    readImpl = async () => {
      downloaded = true;
      return { parts: [], extractedText: null, truncated: false };
    };
    await runWhatsAppNonTextReply("972501", null, "document", null, { url: "https://x/a.zip", mime: "application/zip", filename: "a.zip", size: 100, wamid: "wamid.me" });
    expect(downloaded).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain("קיבלתי את הקובץ");
  });
});

describe("the old fixed replies", () => {
  test("the same fixed reply is not repeated within ten minutes, marked or not", async () => {
    options.whatsapp_bot_reads_files = false;
    state.recentOut = [{ id: 1 }];
    await runWhatsAppNonTextReply("972501", null, "audio", null, voice);
    expect(sent).toHaveLength(0);
  });

  test("a location is answered with the address, marked, sent_by bot", async () => {
    await runWhatsAppNonTextReply("972501", null, "location", null, null);
    expect(sent[0].body.startsWith("🤖 קיבלתי את המיקום")).toBe(true);
    expect(state.inserts[0].sent_by).toBe("bot");
  });
});

describe("text replies and the log", () => {
  test("a text answer is marked in what is sent and logged, but not in the saved history", async () => {
    genImpl = async () => "שלום וברכה";
    await runWhatsAppBotReply("972501", "דנה", "היי");
    expect(sent[0].body).toBe("🤖 שלום וברכה");
    expect(state.inserts[0]).toMatchObject({ body: "🤖 שלום וברכה", sent_by: "bot" });
    expect(state.upserts[0].messages.at(-1)).toEqual({ role: "assistant", content: "שלום וברכה" });
    expect(generated[0].extraSystem).toBeUndefined();
  });

  test("the new-conversation reply is marked too", async () => {
    await runWhatsAppBotReply("972501", null, "אפשר שיחה חדשה?");
    expect(sent[0].body).toBe("🤖 התחלנו שיחה חדשה 💗 איך אפשר לעזור?");
    expect(state.inserts[0].sent_by).toBe("bot");
  });

  test("a failing AI on a text message sends nothing and does not throw", async () => {
    genImpl = async () => {
      throw new Error("all keys failed");
    };
    await runWhatsAppBotReply("972501", null, "היי");
    expect(sent).toHaveLength(0);
  });

  test("a table without the sent_by column still gets the row (retried without it)", async () => {
    state.noSentByColumn = true;
    await runWhatsAppBotReply("972501", null, "היי");
    expect(state.inserts).toHaveLength(1);
    expect("sent_by" in state.inserts[0]).toBe(false);
    expect(state.inserts[0].body.startsWith("🤖 ")).toBe(true);
  });
});

// ---- classification of the conversation: סטודיו / צילום / אישי / לא ברור ---------------------------------------------------

const savedKinds = () => parseKindState(state.settings[KIND_STATE_KEY]);

describe("conversation kind (text)", () => {
  test("the tag is cut from the answer, the kind is remembered and the history stays clean", async () => {
    genImpl = async () => "אפשר! השעה הראשונה 180 ₪.\n[[סוג: סטודיו]]";
    await runWhatsAppBotReply("972501234567", "דנה", "כמה עולה הסטודיו?");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe("🤖 אפשר! השעה הראשונה 180 ₪.");
    expect(sent[0].body).not.toContain("סוג");
    expect(state.inserts[0].body).toBe(sent[0].body);
    expect(state.upserts[0].messages.at(-1)).toEqual({ role: "assistant", content: "אפשר! השעה הראשונה 180 ₪." });
    expect(savedKinds()["501234567"].kind).toBe("studio");
  });

  test("a personal message gets NO reply at all, but is remembered and kept in the history", async () => {
    state.session = { messages: [{ role: "user", content: "שלום" }, { role: "assistant", content: "היי" }], handoff_requested_at: null };
    genImpl = async () => "[[סוג: אישי]]";
    await runWhatsAppBotReply("972501234567", "אמא", "מותק, באת לשבת?");
    expect(sent).toHaveLength(0);
    expect(state.inserts).toHaveLength(0);
    expect(savedKinds()["501234567"].kind).toBe("personal");
    expect(state.upserts).toHaveLength(1);
    expect(state.upserts[0].messages.at(-1)).toEqual({ role: "user", content: "מותק, באת לשבת?" });
  });

  test("two personal messages in a row are merged in the history (alternation is kept)", async () => {
    state.session = { messages: [{ role: "user", content: "הודעה ראשונה" }], handoff_requested_at: null };
    genImpl = async () => "[[סוג: אישי]]";
    await runWhatsAppBotReply("972501234567", null, "הודעה שנייה");
    expect(state.upserts[0].messages).toEqual([{ role: "user", content: "הודעה ראשונה\nהודעה שנייה" }]);
  });

  test("a personal tag wins even when the model also wrote text", async () => {
    genImpl = async () => "היי אמא! 💗\n[[סוג: אישי]]";
    await runWhatsAppBotReply("972501234567", null, "מה נשמע");
    expect(sent).toHaveLength(0);
    expect(state.inserts).toHaveLength(0);
  });

  test("an unclear conversation sends the clarifying question and is remembered as unclear", async () => {
    genImpl = async () => "את מחפשת שמיכל תצלם אותך, לשכור את הסטודיו לצילום עצמאי, או לשכור אביזרים?\n[[סוג: לא ברור]]";
    await runWhatsAppBotReply("972501234567", null, "היי, אפשר לשאול משהו?");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe("🤖 את מחפשת שמיכל תצלם אותך, לשכור את הסטודיו לצילום עצמאי, או לשכור אביזרים?");
    expect(savedKinds()["501234567"].kind).toBe("unclear");
  });

  test("a photography conversation is remembered as photo", async () => {
    genImpl = async () => "בשמחה! כדי שמיכל תחזור אלייך עם המחירון, אשמח לשם, טלפון ואימייל.\n[[סוג: צילום]]";
    await runWhatsAppBotReply("972501234567", null, "כמה עולה צילום ניו בורן?");
    expect(sent).toHaveLength(1);
    expect(savedKinds()["501234567"].kind).toBe("photo");
  });

  test("an answer with no tag is sent as before and writes nothing to the kind map", async () => {
    genImpl = async () => "שלום וברכה";
    await runWhatsAppBotReply("972501234567", null, "היי");
    expect(sent).toHaveLength(1);
    expect(state.settingsUpserts).toHaveLength(0);
  });

  test("a bad tag (the template echoed back) is cut but changes nothing", async () => {
    genImpl = async () => "אשמח לעזור.\n[[סוג: סטודיו|צילום|אישי|לא ברור]]";
    await runWhatsAppBotReply("972501234567", null, "היי");
    expect(sent[0].body).toBe("🤖 אשמח לעזור.");
    expect(state.settingsUpserts).toHaveLength(0);
  });

  test("an answer that is only a studio tag (no text) sends nothing", async () => {
    genImpl = async () => "[[סוג: סטודיו]]";
    await runWhatsAppBotReply("972501234567", null, "היי");
    expect(sent).toHaveLength(0);
    expect(state.inserts).toHaveLength(0);
  });

  test("the kind saved earlier is given to the model as a hint", async () => {
    state.settings[KIND_STATE_KEY] = JSON.stringify({ "501234567": { kind: "photo", at: "2026-12-10T08:00:00.000Z" } });
    genImpl = async () => "בשמחה.\n[[סוג: צילום]]";
    await runWhatsAppBotReply("972501234567", null, "ומה לגבי חלאקה?");
    expect(generated[0].extraSystem).toContain("צילום");
  });

  test("the kind map keeps one entry per phone and updates it", async () => {
    state.settings[KIND_STATE_KEY] = JSON.stringify({ "501234567": { kind: "unclear", at: "2026-12-10T08:00:00.000Z" }, "509999999": { kind: "studio", at: "2026-12-10T08:01:00.000Z" } });
    genImpl = async () => "קיבלתי.\n[[סוג: סטודיו]]";
    await runWhatsAppBotReply("972501234567", null, "אני רוצה לשכור את הסטודיו");
    const kinds = savedKinds();
    expect(Object.keys(kinds).sort()).toEqual(["501234567", "509999999"]);
    expect(kinds["501234567"].kind).toBe("studio");
    expect(kinds["509999999"].kind).toBe("studio");
  });

  test("a handed-off conversation stays silent and is not classified", async () => {
    state.session = { messages: [], handoff_requested_at: "2026-12-10T08:00:00.000Z" };
    await runWhatsAppBotReply("972501234567", null, "היי");
    expect(generated).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });
});

describe("conversation kind (files)", () => {
  test("a personal file gets no reply and NO fallback reply either", async () => {
    genImpl = async () => "[[סוג: אישי]]";
    await runWhatsAppNonTextReply("972501234567", "אחותי", "audio", null, voice);
    expect(sent).toHaveLength(0);
    expect(state.inserts).toHaveLength(0);
    expect(savedKinds()["501234567"].kind).toBe("personal");
    // the history keeps a text note, never bytes
    expect(state.upserts[0].messages.at(-1)).toEqual({ role: "user", content: "[הלקוחה שלחה הקלטה קולית]" });
    expect(JSON.stringify(state.upserts)).not.toContain("Uint8Array");
  });

  test("a file answer with both tags is sent clean", async () => {
    genImpl = async () => "קיבלתי את הקובץ, זו הצעת מחיר.\n[[סיכום: הצעת מחיר לצילום משפחה]]\n[[סוג: צילום]]";
    await runWhatsAppNonTextReply("972501234567", null, "audio", null, voice);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe("🤖 קיבלתי את הקובץ, זו הצעת מחיר.");
    expect(savedKinds()["501234567"].kind).toBe("photo");
    expect(state.upserts[0].messages[0].content).toContain("הצעת מחיר לצילום משפחה");
  });

  test("an empty file answer that is not personal still falls back to the old fixed reply", async () => {
    genImpl = async () => "[[סוג: סטודיו]]";
    await runWhatsAppNonTextReply("972501234567", null, "audio", null, voice);
    expect(sent).toHaveLength(1);
    expect(sent[0].body.startsWith("🤖 " + FIXED_PREFIX)).toBe(true);
  });

  test("the file turn gets the kind note together with the file note", async () => {
    state.settings[KIND_STATE_KEY] = JSON.stringify({ "501234567": { kind: "studio", at: "2026-12-10T08:00:00.000Z" } });
    await runWhatsAppNonTextReply("972501234567", null, "audio", null, voice);
    expect(generated[0].extraSystem).toContain("[[סיכום:");
    expect(generated[0].extraSystem).toContain("סטודיו");
  });
});

// ---- the photographer's price list (owner request 2026-12-13) ------------------------------------------------------------

describe("price list", () => {
  beforeEach(() => {
    options.whatsapp_bot_price_list = true;
  });

  test("a price question about newborn gets the fixed newborn list: AI not called, marked, logged, history keeps the unmarked text", async () => {
    await runWhatsAppBotReply("972501234567", "דנה", "היי, כמה עולה צילום ניו בורן?");
    expect(generated).toHaveLength(0);
    expect(sent).toHaveLength(1);
    const list = buildWhatsAppPriceList("newborn");
    expect(sent[0].body).toBe("🤖 " + list);
    expect(state.inserts).toHaveLength(1);
    expect(state.inserts[0]).toMatchObject({ direction: "out", phone: "972501234567", body: "🤖 " + list, sent_by: "bot" });
    expect(state.upserts[0].messages).toEqual([
      { role: "user", content: "היי, כמה עולה צילום ניו בורן?" },
      { role: "assistant", content: list },
    ]);
    expect(savedKinds()["501234567"].kind).toBe("photo");
  });

  test("a family / halaka question gets the outdoor list", async () => {
    await runWhatsAppBotReply("972501", null, "מחירון חלאקה בבקשה");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe("🤖 " + buildWhatsAppPriceList("outdoor"));
    expect(generated).toHaveLength(0);
  });

  test("a question that fits both lists sends two messages in order and saves them as one assistant turn", async () => {
    await runWhatsAppBotReply("972501", null, "כמה עולה צילום משפחה עם תינוק?");
    expect(sent.map((m) => m.body)).toEqual(["🤖 " + buildWhatsAppPriceList("newborn"), "🤖 " + buildWhatsAppPriceList("outdoor")]);
    expect(state.inserts).toHaveLength(2);
    expect(state.upserts).toHaveLength(1);
    expect(state.upserts[0].messages.at(-1).content).toBe(buildWhatsAppPriceList("newborn") + "\n\n" + buildWhatsAppPriceList("outdoor"));
  });

  test("a bare 'מחירון' gets the one question, and the answer '1' (or a topic) then gets the list", async () => {
    await runWhatsAppBotReply("972501", null, "מחירון");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe("🤖 " + PRICE_LIST_ASK_TEXT);
    expect(generated).toHaveLength(0);
    expect(savedKinds()["501"]).toBeUndefined();

    // the next message arrives with the saved history of the first turn
    state.session = { messages: state.upserts[0].messages, handoff_requested_at: null };
    sent.length = 0;
    await runWhatsAppBotReply("972501", null, "1");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toBe("🤖 " + buildWhatsAppPriceList("newborn"));
    expect(generated).toHaveLength(0);

    state.session = { messages: [...state.upserts[0].messages], handoff_requested_at: null };
    sent.length = 0;
    await runWhatsAppBotReply("972501", null, "משפחה");
    expect(sent[0].body).toBe("🤖 " + buildWhatsAppPriceList("outdoor"));
  });

  test("a studio / props / birth-basket question still goes to the AI, with the WhatsApp note", async () => {
    genImpl = async () => "השעה הראשונה 180 ₪.";
    await runWhatsAppBotReply("972501", null, "כמה עולה שעה בסטודיו?");
    await runWhatsAppBotReply("972502", null, "כמה עולה ניו בורן בסל לידה?");
    expect(generated).toHaveLength(2);
    expect(generated[0].extraSystem).toContain(PRICE_LIST_PROMPT_NOTE.trim());
    expect(sent.map((m) => m.body)).toEqual(["🤖 השעה הראשונה 180 ₪.", "🤖 השעה הראשונה 180 ₪."]);
  });

  test("switched off: the AI answers as before and the note is not added", async () => {
    options.whatsapp_bot_price_list = false;
    genImpl = async () => "אשמח לעזור";
    await runWhatsAppBotReply("972501", null, "כמה עולה צילום ניו בורן?");
    expect(generated).toHaveLength(1);
    expect(generated[0].extraSystem).toBeUndefined();
  });

  test("a conversation handed to Michal stays silent, price question or not", async () => {
    state.session = { messages: [], handoff_requested_at: "2026-12-13T10:00:00Z" };
    await runWhatsAppBotReply("972501", null, "כמה עולה צילום ניו בורן?");
    expect(sent).toHaveLength(0);
    expect(generated).toHaveLength(0);
  });

  test("asking for Michal wins over the price list", async () => {
    await runWhatsAppBotReply("972501", null, "אפשר מחירון ניו בורן? ואני רוצה לדבר עם מיכל");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain("שלחתי הודעה למיכל");
  });

  test("a failed send saves nothing and does not throw", async () => {
    sendImpl = () => {
      throw new Error("meta refused");
    };
    await runWhatsAppBotReply("972501", null, "כמה עולה צילום ניו בורן?");
    expect(sent).toHaveLength(0);
    expect(state.upserts).toHaveLength(0);
    expect(state.inserts).toHaveLength(0);
  });

  test("a photo with a price caption about newborn also gets the list", async () => {
    await runWhatsAppNonTextReply("972501", null, "image", "כמה עולה צילום ניו בורן?", { url: "https://x/a.jpg", mime: "image/jpeg", filename: null, size: 1000, wamid: "wamid.me" });
    expect(sent.length).toBeGreaterThanOrEqual(1);
  });
});
