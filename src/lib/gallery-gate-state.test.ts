import { describe, expect, it } from "bun:test";
import {
  GALLERY_CODE_MINUTES,
  clearPendingCode,
  codeFromSearch,
  readPendingCode,
  rememberCodeSent,
  withoutCodeParam,
  type GateStorage,
} from "./gallery-gate-state";

function memoryStorage(): GateStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe("gallery gate state", () => {
  it("restores the code step after she leaves and comes back", () => {
    const s = memoryStorage();
    rememberCodeSent(s, "tok1", "ha••@gmail.com", 1_000);
    const back = readPendingCode(s, "tok1", 1_000 + 5 * 60_000);
    expect(back?.maskedEmail).toBe("ha••@gmail.com");
  });

  it("forgets an expired code and other galleries are separate", () => {
    const s = memoryStorage();
    rememberCodeSent(s, "tok1", null, 0);
    expect(readPendingCode(s, "tok2", 1)).toBeNull();
    expect(readPendingCode(s, "tok1", (GALLERY_CODE_MINUTES + 1) * 60_000)).toBeNull();
    expect(s.data.size).toBe(0);
  });

  it("clear removes it and a broken value is ignored", () => {
    const s = memoryStorage();
    rememberCodeSent(s, "t", null);
    clearPendingCode(s, "t");
    expect(readPendingCode(s, "t")).toBeNull();
    s.setItem("sb-gallery-pending:t", "{not json");
    expect(readPendingCode(s, "t")).toBeNull();
    expect(readPendingCode(null, "t")).toBeNull();
  });

  it("reads the one-tap code from the mail button and strips it afterwards", () => {
    expect(codeFromSearch("?code=123456")).toBe("123456");
    expect(codeFromSearch("?x=1&code=654321&y=2")).toBe("654321");
    expect(codeFromSearch("?code=12345")).toBeNull();
    expect(codeFromSearch("")).toBeNull();
    expect(withoutCodeParam("?code=123456")).toBe("");
    expect(withoutCodeParam("?x=1&code=123456")).toBe("?x=1");
  });
});
