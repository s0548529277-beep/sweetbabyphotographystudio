import { describe, expect, test } from "bun:test";
import {
  CONVERSATION_KIND_NOTE,
  MAX_KIND_PHONES,
  appendUserOnly,
  extractConversationKind,
  kindFromLabel,
  kindKey,
  kindOfPhone,
  parseKindState,
  previousKindNote,
  withKind,
} from "./whatsapp-conversation-kind";

describe("kindFromLabel", () => {
  test("each of the four labels", () => {
    expect(kindFromLabel("סטודיו")).toBe("studio");
    expect(kindFromLabel("צילום")).toBe("photo");
    expect(kindFromLabel("אישי")).toBe("personal");
    expect(kindFromLabel("לא ברור")).toBe("unclear");
  });
  test("spaces, quotes and underscores around it do not matter", () => {
    expect(kindFromLabel("  סטודיו ")).toBe("studio");
    expect(kindFromLabel("\"אישי\"")).toBe("personal");
    expect(kindFromLabel("לא  ברור")).toBe("unclear");
  });
  test("the template echoed back, an empty value or two kinds at once is nothing", () => {
    expect(kindFromLabel("סטודיו|צילום|אישי|לא ברור")).toBeNull();
    expect(kindFromLabel("")).toBeNull();
    expect(kindFromLabel("סטודיו וצילום")).toBeNull();
    expect(kindFromLabel("משהו אחר")).toBeNull();
  });
  test("'לא ברור' is not read as 'ברור' plus another kind", () => {
    expect(kindFromLabel("לא ברור")).toBe("unclear");
  });
});

describe("extractConversationKind", () => {
  test("cuts the tag at the end of the answer", () => {
    expect(extractConversationKind("שלום 💗\n[[סוג: סטודיו]]")).toEqual({ reply: "שלום 💗", kind: "studio" });
  });
  test("an answer with only the tag has an empty reply", () => {
    expect(extractConversationKind("[[סוג: אישי]]")).toEqual({ reply: "", kind: "personal" });
  });
  test("a tag that was cut off by the token limit is removed too (kind unknown)", () => {
    expect(extractConversationKind("אשמח לעזור.\n[[סוג: סטו")).toEqual({ reply: "אשמח לעזור.", kind: null });
  });
  test("with several tags the last valid one wins", () => {
    expect(extractConversationKind("א\n[[סוג: סטודיו]]\nב\n[[סוג: צילום]]").kind).toBe("photo");
  });
  test("text without a tag is untouched", () => {
    expect(extractConversationKind("סתם תשובה")).toEqual({ reply: "סתם תשובה", kind: null });
  });
  test("a tag in the middle does not leave a hole of blank lines", () => {
    expect(extractConversationKind("שורה א\n\n\n[[סוג: צילום]]\n\n\nשורה ב").reply).toBe("שורה א\n\nשורה ב");
  });
});

describe("the per-phone map", () => {
  test("the key is the last 9 digits", () => {
    expect(kindKey("+972 50-123-4567")).toBe("501234567");
    expect(kindKey("972501234567")).toBe("501234567");
    expect(kindKey(null)).toBe("");
  });
  test("parseKindState survives garbage", () => {
    expect(parseKindState(null)).toEqual({});
    expect(parseKindState("not json")).toEqual({});
    expect(parseKindState("[1,2]")).toEqual({});
    expect(parseKindState(JSON.stringify({ a: { kind: "bogus", at: "x" }, b: { kind: "studio", at: "t" }, c: 5 }))).toEqual({ b: { kind: "studio", at: "t" } });
  });
  test("withKind sets, replaces and looks up by phone in any format", () => {
    const t1 = new Date("2026-12-10T10:00:00Z");
    const a = withKind({}, "972501234567", "unclear", t1);
    expect(kindOfPhone(a, "+972-50-123-4567")).toBe("unclear");
    const b = withKind(a, "972501234567", "studio", new Date("2026-12-10T10:05:00Z"));
    expect(Object.keys(b)).toHaveLength(1);
    expect(kindOfPhone(b, "972501234567")).toBe("studio");
    expect(a["501234567"].kind).toBe("unclear"); // the old state is not changed
  });
  test("withKind keeps only the newest phones", () => {
    let state = {};
    for (let i = 0; i < 6; i++) {
      state = withKind(state, `97250000000${i}`, "studio", new Date(Date.UTC(2026, 11, 10, 8, i)), 4);
    }
    const keys = Object.keys(state).sort();
    expect(keys).toHaveLength(4);
    expect(keys).not.toContain("500000000");
    expect(keys).not.toContain("500000001");
    expect(MAX_KIND_PHONES).toBe(500);
  });
  test("a phone without digits is ignored", () => {
    expect(withKind({}, "unknown", "studio")).toEqual({});
  });
});

describe("appendUserOnly", () => {
  test("a new user message after an assistant message is a new entry", () => {
    expect(appendUserOnly([{ role: "user", content: "א" }, { role: "assistant", content: "ב" }], "ג")).toEqual([
      { role: "user", content: "א" },
      { role: "assistant", content: "ב" },
      { role: "user", content: "ג" },
    ]);
  });
  test("after a user message the text is merged into it", () => {
    expect(appendUserOnly([{ role: "user", content: "א" }], "ב")).toEqual([{ role: "user", content: "א\nב" }]);
  });
  test("an empty history starts with the user message", () => {
    expect(appendUserOnly([], "ב")).toEqual([{ role: "user", content: "ב" }]);
  });
});

describe("the prompt note", () => {
  test("names all four kinds, the tag and the silent rule", () => {
    for (const w of ["[[סוג: סטודיו]]", "[[סוג: צילום]]", "[[סוג: אישי]]", "[[סוג: לא ברור]]"]) expect(CONVERSATION_KIND_NOTE).toContain(w);
    expect(CONVERSATION_KIND_NOTE).toContain("לא נשלחת");
  });
  test("keeps the existing rules: no invented prices, availability or door code; unclear = one clarifying question", () => {
    expect(CONVERSATION_KIND_NOTE).toContain("לא ממציאים מחיר, זמינות");
    expect(CONVERSATION_KIND_NOTE).toContain("קוד הדלת");
    expect(CONVERSATION_KIND_NOTE).toContain("שאלת הבהרה אחת");
    expect(CONVERSATION_KIND_NOTE).toContain("שם, טלפון ואימייל");
  });
  test("previousKindNote is empty without a kind", () => {
    expect(previousKindNote(null)).toBe("");
    expect(previousKindNote("photo")).toContain("צילום");
  });
});
