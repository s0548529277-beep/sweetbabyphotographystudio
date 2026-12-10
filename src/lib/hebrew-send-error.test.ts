import { describe, expect, test } from "bun:test";
import { hebrewSendError } from "./whatsapp-errors";

const HEB = /[֐-׿]/;

describe("hebrewSendError", () => {
  test("network / filter errors become a clear Hebrew sentence", () => {
    for (const raw of ["Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed", "fetch failed", "The operation was aborted due to timeout"]) {
      const out = hebrewSendError(new Error(raw));
      expect(out).toContain("החיבור לשרת נחסם או נותק");
      expect(out).not.toContain(raw);
    }
  });

  test("permission errors", () => {
    expect(hebrewSendError(new Error("new row violates row-level security policy for table \"objects\""))).toContain("אין הרשאה");
    expect(hebrewSendError({ message: "Unauthorized", statusCode: 401 })).toContain("אין הרשאה");
    expect(hebrewSendError("JWT expired")).toContain("אין הרשאה");
  });

  test("size and type errors", () => {
    expect(hebrewSendError(new Error("The object exceeded the maximum allowed size"))).toContain("גדול מדי");
    expect(hebrewSendError(new Error("Payload too large"))).toContain("גדול מדי");
    expect(hebrewSendError(new Error("mime type application/x is not supported"))).toContain("לא נתמך");
  });

  test("not connected / Meta media errors", () => {
    expect(hebrewSendError(new Error("WhatsApp is not connected yet — missing gateway credentials."))).toContain("עדיין לא מחובר");
    expect(hebrewSendError(new Error("(#131053) Media upload error"))).toContain("לא הצליח להוריד או לקרוא את הקובץ");
  });

  test("a Hebrew message is kept and its English tail moves into a small technical suffix", () => {
    const out = hebrewSendError(new Error("החשבון חסום זמנית (400: {\"error\":{\"message\":\"Business Account locked\"}})"));
    expect(out.startsWith("החשבון חסום זמנית")).toBe(true);
    expect(out).toContain("פרטים טכניים");
    expect(out).toContain("Business Account locked");
    expect(hebrewSendError(new Error("הקובץ גדול מדי — עד 500KB"))).toBe("הקובץ גדול מדי — עד 500KB");
  });

  test("the default 'send failed: <english>' prefix is rewritten", () => {
    expect(hebrewSendError("השליחה נכשלה: Failed to fetch")).toContain("החיבור לשרת נחסם או נותק");
    const out = hebrewSendError("השליחה נכשלה: Something odd happened");
    expect(out).toContain("פרטים טכניים: Something odd happened");
    expect(out.startsWith("השליחה נכשלה")).toBe(true);
  });

  test("unknown English falls back to the Hebrew fallback with a technical suffix", () => {
    const out = hebrewSendError(new Error("Some brand new failure nobody has seen"), "שליחת הקובץ נכשלה");
    expect(out.startsWith("שליחת הקובץ נכשלה")).toBe(true);
    expect(out).toContain("(פרטים טכניים: Some brand new failure nobody has seen)");
  });

  test("empty / unknown shapes still give Hebrew", () => {
    expect(hebrewSendError(undefined)).toMatch(HEB);
    expect(hebrewSendError(null, "הפעולה נכשלה")).toBe("הפעולה נכשלה");
    expect(hebrewSendError({})).toMatch(HEB);
  });

  test("technical suffix is capped", () => {
    const out = hebrewSendError(new Error("x".repeat(500)));
    expect(out.length).toBeLessThan(220);
  });

  test("never returns a bare English sentence", () => {
    for (const raw of ["Bucket not found", "duplicate key value violates unique constraint", "Internal Server Error", "boom"]) {
      expect(hebrewSendError(new Error(raw))).toMatch(HEB);
    }
  });
});
