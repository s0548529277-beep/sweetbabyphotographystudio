// Pure rules of the phone-line WhatsApp tools (menu 8 + extension 9): typed numbers, spoken wording and the keypad
// state machine. Nothing here touches the database, WhatsApp or the AI — only the steps that need none of those.
import { describe, expect, test } from "bun:test";
import {
  cleanForSpeech,
  describeIncomingForVoice,
  isWaStage,
  localPhone,
  normalizeTypedPhone,
  relativeTimeHe,
  runWaStage,
  safeSearchTerm,
  searchResultsForTool,
  shortSendFailure,
  spokenDigits,
  waEntryStep,
  waRepromptFor,
  WA_STAGE_INPUT,
  WA_TEMPLATE_CHOICES,
  WA_TEMPLATE_ENUM,
  type VoiceWaMessage,
  type WaDraft,
  type WaStage,
  type WaStep,
} from "./voice-whatsapp-admin.server";
import { findWhatsAppTemplate } from "./whatsapp-templates";

const NOW = new Date("2026-12-10T12:00:00Z");
const msg = (over: Partial<VoiceWaMessage> = {}): VoiceWaMessage => ({
  id: "1",
  phone: "972501234567",
  name: "דנה",
  body: "היי, מתי אפשר?",
  mediaType: null,
  mediaMime: null,
  mediaFilename: null,
  mediaUrl: null,
  mediaSummary: null,
  createdAt: new Date(NOW.getTime() - 5 * 60_000).toISOString(),
  direction: "in",
  ...over,
});

function ask(step: WaStep) {
  if (step.kind !== "ask") throw new Error(`expected ask, got ${step.kind}`);
  return step;
}
const run = (stage: WaStage, digits = "", draft: WaDraft | null = null, speech = "") => runWaStage({ stage, digits, speech, draft });

describe("typed phone numbers", () => {
  test("Israeli mobile with 0 or 972 is accepted", () => {
    expect(normalizeTypedPhone("0501234567")).toBe("972501234567");
    expect(normalizeTypedPhone("972501234567")).toBe("972501234567");
    expect(normalizeTypedPhone("050-123 4567")).toBe("972501234567");
  });
  test("wrong lengths and non-mobile numbers are refused", () => {
    expect(normalizeTypedPhone("")).toBeNull();
    expect(normalizeTypedPhone("12345")).toBeNull();
    expect(normalizeTypedPhone("0212345678")).toBeNull();
    expect(normalizeTypedPhone("05012345678901")).toBeNull();
  });
  test("localPhone and spokenDigits", () => {
    expect(localPhone("972501234567")).toBe("0501234567");
    expect(spokenDigits("0501234567")).toBe("0 5 0 1 2 3 4 5 6 7");
  });
});

describe("spoken wording", () => {
  test("relative time", () => {
    expect(relativeTimeHe(new Date(NOW.getTime() - 20_000), NOW)).toBe("הרגע");
    expect(relativeTimeHe(new Date(NOW.getTime() - 5 * 60_000), NOW)).toBe("לפני 5 דקות");
    expect(relativeTimeHe(new Date(NOW.getTime() - 2 * 3600_000), NOW)).toBe("לפני שעתיים");
    expect(relativeTimeHe(new Date(NOW.getTime() - 26 * 3600_000), NOW)).toBe("אתמול");
  });
  test("links and emoji are not read out", () => {
    const t = cleanForSpeech("הנה הקישור https://example.com/x?y=1 😊 תודה");
    expect(t).not.toContain("https");
    expect(t).not.toContain("😊");
    expect(t).toContain("קישור");
  });
  test("text message, voice note with and without a transcript, photo", () => {
    expect(describeIncomingForVoice(msg(), null, NOW)).toBe("מדנה, לפני 5 דקות: היי, מתי אפשר?");
    const voice = msg({ mediaType: "audio", body: null });
    expect(describeIncomingForVoice(voice, "אפשר לשנות את השעה", NOW)).toContain("תמלול: אפשר לשנות את השעה");
    expect(describeIncomingForVoice(voice, null, NOW)).toContain("לא הצלחתי לתמלל");
    expect(describeIncomingForVoice(msg({ mediaType: "image", body: null }), null, NOW)).toContain("תמונה");
  });
  test("the saved text of a file is read aloud: transcript for a voice note, description for a picture", () => {
    const voice = msg({ mediaType: "audio", body: null, mediaSummary: "אפשר להקדים לעשר" });
    expect(describeIncomingForVoice(voice, null, NOW)).toContain("תמלול: אפשר להקדים לעשר");
    const pic = msg({ mediaType: "image", body: null, mediaSummary: "תינוק ישן על שמיכה לבנה" });
    expect(describeIncomingForVoice(pic, null, NOW)).toContain("תיאור: תינוק ישן על שמיכה לבנה");
    const doc = msg({ mediaType: "document", body: null, mediaFilename: "אישור.pdf", mediaSummary: "אישור תשלום על 300 שקלים" });
    expect(describeIncomingForVoice(doc, null, NOW)).toContain("תיאור: אישור תשלום על 300 שקלים");
    expect(describeIncomingForVoice(msg({ mediaType: "audio", body: null }), null, NOW)).toContain("לא הצלחתי לתמלל");
  });
  test("an unknown sender is named by the last four digits", () => {
    expect(describeIncomingForVoice(msg({ name: null }), null, NOW)).toContain("4 5 6 7");
  });
  test("search term is safe for a filter, results carry the number", () => {
    expect(safeSearchTerm('דנה,(or)%*"')).toBe("דנה or");
    const [r] = searchResultsForTool([msg()], NOW);
    expect(r.phone).toBe("972501234567");
    expect(r.direction).toBe("התקבלה");
  });
  test("send failure reason is the Hebrew part only", () => {
    expect(shortSendFailure("החשבון נעול (400: {\"error\":1})")).toBe("החשבון נעול");
    expect(shortSendFailure("")).toBe("השליחה נכשלה");
  });
});

describe("templates", () => {
  test("every template the phone may send exists", () => {
    for (const id of WA_TEMPLATE_ENUM) expect(findWhatsAppTemplate(id)).toBeDefined();
    expect(WA_TEMPLATE_CHOICES.map((c) => c.id).sort()).toEqual([...WA_TEMPLATE_ENUM].sort());
  });
});

describe("keypad menu 8", () => {
  test("every stage has an input definition", () => {
    expect(isWaStage("wa_menu")).toBe(true);
    expect(isWaStage("menu_dtmf")).toBe(false);
    expect(isWaStage(null)).toBe(false);
    expect(Object.keys(WA_STAGE_INPUT).every((s) => isWaStage(s))).toBe(true);
  });
  test("entry offers send, hear, door code and back", () => {
    const step = ask(waEntryStep());
    expect(step.stage).toBe("wa_menu");
    expect(step.say).toContain("לשליחת הודעה");
    expect(step.say).toContain("לשמיעת ההודעות");
    expect(step.say).toContain("קוד פתיחה");
  });
  test("9 goes back to the main menu; an unknown digit repeats the same stage as invalid", async () => {
    expect((await run("wa_menu", "9")).kind).toBe("back");
    const bad = ask(await run("wa_menu", "7"));
    expect(bad.stage).toBe("wa_menu");
    expect(bad.invalid).toBe(true);
    const empty = ask(await run("wa_menu", ""));
    expect(empty.invalid).toBe(true);
  });
  test("1 starts sending, 2 there = type a number on the keypad", async () => {
    expect(ask(await run("wa_menu", "1")).stage).toBe("wa_send_target");
    const step = ask(await run("wa_send_target", "2"));
    expect(step.stage).toBe("wa_send_phone");
    expect(step.say).toContain("סולמית");
    expect(ask(await run("wa_send_target", "9")).stage).toBe("wa_menu");
  });
  test("a typed number is read back digit by digit and confirmed or retyped", async () => {
    const confirm = ask(await run("wa_send_phone", "0501234567"));
    expect(confirm.stage).toBe("wa_send_phone_confirm");
    expect(confirm.say).toContain("0 5 0 1 2 3 4 5 6 7");
    expect(confirm.draft.phone).toBe("972501234567");
    const retype = ask(await run("wa_send_phone_confirm", "2", confirm.draft));
    expect(retype.stage).toBe("wa_send_phone");
    expect(retype.draft.phone).toBeUndefined();
    const ok = ask(await run("wa_send_phone_confirm", "1", confirm.draft));
    expect(ok.stage).toBe("wa_send_type");
    expect(ok.draft.phone).toBe("972501234567");
  });
  test("a wrong number asks again", async () => {
    const step = ask(await run("wa_send_phone", "12345"));
    expect(step.stage).toBe("wa_send_phone");
    expect(step.say).toContain("לא תקין");
  });
  test("template path: choose, confirm text mentions the recipient, 2 cancels without sending", async () => {
    const draft: WaDraft = { wa: true, phone: "972501234567", name: "דנה" };
    expect(ask(await run("wa_send_type", "1", draft)).stage).toBe("wa_send_template");
    const confirm = ask(await run("wa_send_template", "2", draft));
    expect(confirm.stage).toBe("wa_send_confirm_template");
    expect(confirm.draft.templateId).toBe("session_confirmed");
    expect(confirm.say).toContain("דנה");
    const cancelled = ask(await run("wa_send_confirm_template", "2", confirm.draft));
    expect(cancelled.stage).toBe("wa_menu");
    expect(cancelled.say).toContain("בוטל");
  });
  test("spoken text path: dictate, read back, redo", async () => {
    const draft: WaDraft = { wa: true, phone: "972501234567", name: null };
    expect(ask(await run("wa_send_type", "2", draft)).stage).toBe("wa_send_speak");
    const confirm = ask(await run("wa_send_speak", "", draft, "אשמח לדבר איתך מחר"));
    expect(confirm.stage).toBe("wa_send_confirm_text");
    expect(confirm.say).toContain("אשמח לדבר איתך מחר");
    expect(confirm.draft.text).toBe("אשמח לדבר איתך מחר");
    expect(ask(await run("wa_send_confirm_text", "2", confirm.draft)).stage).toBe("wa_send_speak");
    const silent = ask(await run("wa_send_speak", "", draft, ""));
    expect(silent.stage).toBe("wa_send_speak");
    expect(silent.invalid).toBe(true);
  });
  test("hear menu: 9 back to the WhatsApp menu, 3 = send to a typed number, 2 without anyone to answer", async () => {
    expect(ask(await run("wa_hear_menu", "9")).stage).toBe("wa_menu");
    expect(ask(await run("wa_hear_menu", "3")).stage).toBe("wa_send_phone");
    const none = ask(await run("wa_hear_menu", "2", { wa: true, hearLast: null }));
    expect(none.stage).toBe("wa_hear_menu");
    const reply = ask(await run("wa_hear_menu", "2", { wa: true, hearLast: { phone: "972501234567", name: "דנה" } }));
    expect(reply.stage).toBe("wa_send_type");
    expect(reply.draft.phone).toBe("972501234567");
  });
  test("the repeat prompt of a stage never carries message text from other people", () => {
    const draft: WaDraft = { wa: true, phone: "972501234567", hearLast: { phone: "972501234567", name: "דנה" } };
    expect(waRepromptFor("wa_hear_menu", draft)).not.toContain("דנה");
    expect(waRepromptFor("wa_send_phone_confirm", draft)).toContain("0 5 0 1 2 3 4 5 6 7");
  });
});
