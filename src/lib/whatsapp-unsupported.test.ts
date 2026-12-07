import { describe, expect, test } from "bun:test";
import { planUnsupported, readUnsupported, UNSUPPORTED_NOTE } from "./whatsapp-unsupported";

// Shapes copied from real deliveries stored in whatsapp_webhook_events.
const albumMsg = {
  type: "unsupported",
  errors: [
    { code: 131051, title: "Message type unknown", error_data: { details: "Message type is currently not supported." } },
  ],
  unsupported: { type: "album", raw_type: "album" },
};
const unknownMsg = {
  type: "unsupported",
  errors: [
    { code: 131051, title: "Message type unknown", error_data: { details: "Message type is currently not supported." } },
  ],
  unsupported: { type: "unknown", raw_type: "unknown" },
};

describe("readUnsupported", () => {
  test("reads Meta's type, code and explanation", () => {
    expect(readUnsupported(unknownMsg)).toEqual({
      rawType: "unknown",
      code: 131051,
      details: "Message type is currently not supported.",
    });
  });

  test("a payload with no details still gives a usable result", () => {
    expect(readUnsupported({})).toEqual({ rawType: "unknown", code: null, details: null });
    expect(readUnsupported({ errors: [{ code: 131051, title: "Message type unknown" }] }).details).toBe(
      "Message type unknown",
    );
  });
});

describe("planUnsupported", () => {
  test("an album marker is dropped: the photos arrive as separate image messages", () => {
    expect(planUnsupported(albumMsg)).toEqual({ kind: "album" });
  });

  test("an unknown message keeps a clear Hebrew note, never the old placeholder", () => {
    const p = planUnsupported(unknownMsg);
    expect(p.kind).toBe("unknown");
    if (p.kind === "unknown") {
      expect(p.body).toBe(UNSUPPORTED_NOTE);
      expect(p.body).not.toContain("unsupported");
      expect(p.body).not.toContain("עדיין לא נתמך בתצוגה");
      expect(p.info.code).toBe(131051);
    }
  });

  test("a missing marker is treated as unknown, not as an album", () => {
    expect(planUnsupported({}).kind).toBe("unknown");
  });
});
