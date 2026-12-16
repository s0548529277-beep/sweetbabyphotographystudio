import { describe, expect, test } from "bun:test";
import { VOICE_AUDIO_TEXTS } from "./voice-audio";
import {
  CALL_DONE_AFTER_MIN,
  CALL_LOOKBACK_HOURS,
  LOST_PHONE_DONE_STAGE,
  LOST_PHONE_GOODBYE,
  LOST_PHONE_REPROMPT,
  LOST_PHONE_STAGE,
  LOST_PHONE_THANKS,
  MAX_CALLS_PER_MAIL,
  callAlertSubject,
  callTimeLabel,
  formatCallerPhone,
  messageWasLeft,
  pickCallsToReport,
  renderCallAlertHtml,
  whatsappDigits,
} from "./voice-call-alert";

const NOW = new Date("2026-12-16T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();

describe("formatCallerPhone", () => {
  test("mobile numbers in every spelling", () => {
    expect(formatCallerPhone("0501234567")).toBe("050-123-4567");
    expect(formatCallerPhone("972501234567")).toBe("050-123-4567");
    expect(formatCallerPhone("+972-50-123-4567")).toBe("050-123-4567");
    expect(formatCallerPhone("00972501234567")).toBe("050-123-4567");
    expect(formatCallerPhone("501234567")).toBe("050-123-4567");
  });
  test("landline and unknown", () => {
    expect(formatCallerPhone("021234567")).toBe("02-123-4567");
    expect(formatCallerPhone("")).toBe("");
    expect(formatCallerPhone(null)).toBe("");
    expect(formatCallerPhone("unknown")).toBe("");
  });
});

describe("whatsappDigits", () => {
  test("israeli numbers become international digits, others are empty", () => {
    expect(whatsappDigits("050-123-4567")).toBe("972501234567");
    expect(whatsappDigits("")).toBe("");
    expect(whatsappDigits("12345")).toBe("");
  });
});

describe("spoken texts are safe for Yemot", () => {
  test("no characters that the protocol uses as delimiters", () => {
    for (const t of [VOICE_AUDIO_TEXTS.lost_phone_notice, LOST_PHONE_REPROMPT, LOST_PHONE_THANKS, LOST_PHONE_GOODBYE]) {
      expect(/[-"'&|=]/.test(t)).toBe(false);
      expect(t.trim().length).toBeGreaterThan(20);
    }
  });
  test("the notice says what the owner asked for, including the number to dial", () => {
    const n = VOICE_AUDIO_TEXTS.lost_phone_notice;
    expect(n).toContain("הטלפון של מיכל אבד");
    expect(n).toContain("להשאיר הודעה");
    expect(n).toContain("ממספר אחר");
    // 058-327-0184 read digit by digit in words (owner 2026-12-16), grouped 3-3-4
    expect(n).toContain("אפס חמש שמונה, שלוש שתיים שבע, אפס אחת שמונה ארבע");
    // the notice is spoken in front of the regular opening, so it must not greet twice
    expect(n.startsWith("שלום")).toBe(false);
  });
});

describe("pickCallsToReport", () => {
  const row = (over: Partial<Parameters<typeof pickCallsToReport>[0][number]>) => ({
    call_sid: "yemot:1",
    from_number: "0501234567",
    stage: LOST_PHONE_STAGE,
    messages: [{ role: "assistant", content: "x" }],
    created_at: ago(30),
    updated_at: ago(29),
    ...over,
  });

  test("reports a finished call with the caller's number", () => {
    const r = pickCallsToReport([row({})], new Set(), NOW);
    expect(r).toHaveLength(1);
    expect(r[0].phone).toBe("050-123-4567");
    expect(r[0].leftMessage).toBe(false);
  });
  test("a call that is still going waits for the next run", () => {
    expect(pickCallsToReport([row({ updated_at: ago(CALL_DONE_AFTER_MIN - 1) })], new Set(), NOW)).toHaveLength(0);
    expect(pickCallsToReport([row({ updated_at: ago(CALL_DONE_AFTER_MIN + 1) })], new Set(), NOW)).toHaveLength(1);
  });
  test("a call is never reported twice", () => {
    expect(pickCallsToReport([row({})], new Set(["yemot:1"]), NOW)).toHaveLength(0);
  });
  test("only yemot calls, and only inside the lookback window", () => {
    expect(pickCallsToReport([row({ call_sid: "CA123" })], new Set(), NOW)).toHaveLength(0);
    const old = new Date(NOW.getTime() - (CALL_LOOKBACK_HOURS + 1) * 3600_000).toISOString();
    expect(pickCallsToReport([row({ created_at: old, updated_at: old })], new Set(), NOW)).toHaveLength(0);
  });
  test("a message left is noticed", () => {
    const r = pickCallsToReport(
      [row({ stage: LOST_PHONE_DONE_STAGE, messages: [{ role: "assistant", content: "x" }, { role: "user", content: "שלום" }] })],
      new Set(),
      NOW,
    );
    expect(r[0].leftMessage).toBe(true);
    expect(r[0].spokeToBot).toBe(true);
  });
  test("a message left through the regular menu (press 1) is noticed too", () => {
    const thanks = `${VOICE_AUDIO_TEXTS.leave_message_thanks} ${VOICE_AUDIO_TEXTS.menu_prompt_dtmf}`;
    const r = pickCallsToReport(
      [row({ stage: "leaving_message_dtmf", messages: [{ role: "assistant", content: "x" }, { role: "user", content: "הודעה" }, { role: "assistant", content: thanks }] })],
      new Set(),
      NOW,
    );
    expect(r[0].leftMessage).toBe(true);
    expect(messageWasLeft("menu_dtmf", [{ role: "assistant", content: VOICE_AUDIO_TEXTS.greeting }])).toBe(false);
    expect(messageWasLeft("menu_dtmf", null)).toBe(false);
  });
  test("oldest first and capped", () => {
    const rows = Array.from({ length: MAX_CALLS_PER_MAIL + 5 }, (_, i) => row({ call_sid: `yemot:${i}`, created_at: ago(200 - i), updated_at: ago(199 - i) }));
    const r = pickCallsToReport(rows, new Set(), NOW);
    expect(r).toHaveLength(MAX_CALLS_PER_MAIL);
    expect(r[0].callSid).toBe("yemot:0");
  });
  test("a call without caller id is still reported", () => {
    const r = pickCallsToReport([row({ from_number: null })], new Set(), NOW);
    expect(r[0].phone).toBe("");
    expect(callAlertSubject(r)).toContain("לא מזוהה");
  });
});

describe("mail", () => {
  const calls = pickCallsToReport(
    [
      { call_sid: "yemot:a", from_number: "0501234567", stage: LOST_PHONE_DONE_STAGE, messages: [{ role: "user", content: "היי" }], created_at: ago(40), updated_at: ago(38) },
      { call_sid: "yemot:b", from_number: "0527654321", stage: LOST_PHONE_STAGE, messages: [], created_at: ago(20), updated_at: ago(19) },
    ],
    new Set(),
    NOW,
  );
  const heb = () => "ו׳ בטבת תשפ״ז";

  test("subject: one call names the number, several give the count", () => {
    expect(callAlertSubject([calls[0]])).toBe("📞 שיחה נכנסת · 050-123-4567");
    expect(callAlertSubject(calls)).toBe("📞 2 שיחות נכנסות בקו הטלפון");
  });
  test("body has numbers, RTL, Hebrew date in letters, and no raw digits date", () => {
    const html = renderCallAlertHtml(calls, heb);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("050-123-4567");
    expect(html).toContain("052-765-4321");
    expect(html).toContain("ו׳ בטבת תשפ״ז");
    expect(html).toContain("השאיר/ה הודעה");
    expect(html).toContain("לא השאיר/ה הודעה");
    expect(html).toContain("https://wa.me/972501234567");
  });
  test("an owner number is flagged as a test", () => {
    const html = renderCallAlertHtml([calls[0]], heb, (p) => p === "050-123-4567");
    expect(html).toContain("כנראה בדיקה");
  });
  test("time label has weekday, hebrew date and clock", () => {
    const label = callTimeLabel("2026-12-16T12:35:00Z", heb);
    expect(label).toContain("ו׳ בטבת תשפ״ז");
    expect(label).toContain("14:35");
  });
});

describe("instant call mail", () => {
  test("says the call came in just now and does not claim that no message was left", () => {
    const html = renderCallAlertHtml([{ callSid: "yemot:x", phone: "050-123-4567", at: "2026-12-16T13:05:00.000Z", leftMessage: false, spokeToBot: false }], () => "ז׳ בטבת", () => false, { instant: true });
    expect(html).toContain("השיחה נכנסה עכשיו");
    expect(html).not.toContain("לא השאיר/ה הודעה");
    expect(html).toContain("050-123-4567");
    expect(html).toContain("ברגע שהשיחה נכנסה");
  });
  test("keeps the batch wording when it is not instant", () => {
    const html = renderCallAlertHtml([{ callSid: "yemot:x", phone: "050-123-4567", at: "2026-12-16T13:05:00.000Z", leftMessage: false, spokeToBot: false }], () => "ז׳ בטבת");
    expect(html).toContain("לא השאיר/ה הודעה");
    expect(html).toContain("כל רבע שעה");
  });
});
