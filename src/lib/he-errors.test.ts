import { describe, expect, test } from "bun:test";
import { heError, hebrewAuthError, hebrewErrorMessage } from "./he-errors";

describe("heError", () => {
  test("maps known auth errors", () => {
    expect(heError(new Error("Invalid login credentials"))).toBe("המייל או הסיסמה שגויים.");
    expect(heError("User already registered")).toContain("כבר רשומה");
  });

  test("reads the message of a plain Supabase error object", () => {
    expect(heError({ message: "duplicate key value violates unique constraint", code: "23505" })).toBe("הרשומה כבר קיימת.");
    expect(heError({ message: "JWT expired" })).toBe("אין הרשאה לפעולה זו.");
  });

  test("replaces unknown English text with the Hebrew fallback", () => {
    expect(heError(new Error("Something odd happened"), "הפעולה נכשלה")).toBe("הפעולה נכשלה");
    expect(heError(undefined, "הפעולה נכשלה")).toBe("הפעולה נכשלה");
  });

  test("keeps messages that are already Hebrew, even when they contain numbers", () => {
    expect(heError(new Error("הזמנה 500 לא נמצאה"))).toBe("הזמנה 500 לא נמצאה");
    expect(heError("יש תקלה כרגע, נסי שוב מאוחר יותר.")).toBe("יש תקלה כרגע, נסי שוב מאוחר יותר.");
  });

  test("turns a zod issue list into its first message", () => {
    const issues = JSON.stringify([{ message: "יש להזין שם", path: ["name"] }]);
    expect(heError(new Error(issues))).toBe("יש להזין שם");
    expect(heError(new Error(JSON.stringify([{ message: "Required", path: ["name"] }])), "חסר שדה חובה")).toBe("חסר שדה חובה");
  });

  test("maps storage, size, network and rate-limit errors", () => {
    expect(heError(new Error("Payload too large"))).toBe("הקובץ גדול מדי.");
    expect(heError(new Error("Bucket not found"))).toContain("מקום האחסון");
    expect(heError(new TypeError("Load failed"))).toBe("בעיית תקשורת — נסי שוב.");
    expect(heError(new Error("Failed to fetch"))).toBe("בעיית תקשורת — נסי שוב.");
    expect(heError(new Error("429 Too Many Requests"))).toContain("יותר מדי ניסיונות");
  });

  test("aliases return the same text", () => {
    expect(hebrewErrorMessage("Request timed out")).toBe(heError("Request timed out"));
    expect(hebrewAuthError(new Error("Email not confirmed"))).toContain("לא אומת");
    expect(hebrewAuthError(new Error("boom"))).toBe("ההתחברות נכשלה — נסי שוב.");
  });
});
