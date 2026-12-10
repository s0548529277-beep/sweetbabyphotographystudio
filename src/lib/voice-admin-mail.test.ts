// The two mailboxes as the phone line names them ("מייל אס" / "מייל אם"): choosing, naming and merging results.
import { describe, expect, test } from "bun:test";
import { mailboxName, mailboxOfEmail, mailboxesOf, mergeMailResults, normalizeMailbox, parseMailDate } from "./voice-admin-mail.server";

describe("mailbox choice", () => {
  test("accepts the codes, the spoken names and the addresses", () => {
    expect(normalizeMailbox("s", "both")).toBe("s");
    expect(normalizeMailbox("m", "both")).toBe("m");
    expect(normalizeMailbox("both", "m")).toBe("both");
    expect(normalizeMailbox("מייל אס", "both")).toBe("s");
    expect(normalizeMailbox("אם", "both")).toBe("m");
    expect(normalizeMailbox("שניהם", "m")).toBe("both");
    expect(normalizeMailbox("S0548529277@gmail.com", "both")).toBe("s");
    expect(normalizeMailbox("m0548529277@gmail.com", "both")).toBe("m");
  });
  test("missing or unknown falls back", () => {
    expect(normalizeMailbox(undefined, "both")).toBe("both");
    expect(normalizeMailbox("", "m")).toBe("m");
    expect(normalizeMailbox("hotmail", "m")).toBe("m");
  });
  test("names, addresses and the mailboxes a search covers", () => {
    expect(mailboxName("s")).toBe("מייל אס");
    expect(mailboxName("m")).toBe("מייל אם");
    expect(mailboxOfEmail("S0548529277@gmail.com")).toBe("s");
    expect(mailboxOfEmail("someone@example.com")).toBeNull();
    expect(mailboxesOf("both")).toEqual(["m", "s"]);
    expect(mailboxesOf("s")).toEqual(["s"]);
  });
});

describe("merging results", () => {
  test("newest first across mailboxes, capped", () => {
    const a = [{ date: "Tue, 08 Dec 2026 10:00:00 +0200", id: "a1" }, { date: "Mon, 07 Dec 2026 10:00:00 +0200", id: "a2" }];
    const b = [{ date: "Wed, 09 Dec 2026 10:00:00 +0200", id: "b1" }, { date: "garbage", id: "b2" }];
    expect(mergeMailResults([a, b], 3).map((r) => r.id)).toEqual(["b1", "a1", "a2"]);
    expect(mergeMailResults([a, b], 10).map((r) => r.id).at(-1)).toBe("b2");
    expect(parseMailDate("garbage")).toBe(0);
  });
});
