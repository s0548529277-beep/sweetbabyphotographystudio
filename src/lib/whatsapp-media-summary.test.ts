import { describe, expect, test } from "bun:test";
import { cleanSummary, needsMediaSummary, summaryKindOf, summaryLabel } from "./whatsapp-media-summary";

describe("summaryKindOf", () => {
  test("voice note, photo, video, documents", () => {
    expect(summaryKindOf("audio", "audio/ogg; codecs=opus")?.kind).toBe("audio");
    expect(summaryKindOf("image", "image/jpeg")?.kind).toBe("image");
    expect(summaryKindOf("video", "video/mp4")?.kind).toBe("video");
    expect(summaryKindOf("document", "application/pdf", "a.pdf")?.kind).toBe("document");
    expect(summaryKindOf("document", "application/octet-stream", "a.docx")?.kind).toBe("document");
  });
  test("unreadable or missing types give null", () => {
    expect(summaryKindOf(null, null)).toBeNull();
    expect(summaryKindOf("document", "application/zip", "a.zip")).toBeNull();
  });
});

describe("cleanSummary", () => {
  test("keeps the text, strips markdown and squeezes spaces", () => {
    expect(cleanSummary("  **היי**   מתי\nאפשר?  ", "audio")).toBe("היי מתי אפשר?");
  });
  test("the not-understood marker and empty text give null, only for a voice note", () => {
    expect(cleanSummary("לא_ברור", "audio")).toBeNull();
    expect(cleanSummary("", "image")).toBeNull();
    expect(cleanSummary(null, "image")).toBeNull();
  });
  test("long text is cut at a word", () => {
    const long = Array.from({ length: 400 }, () => "מילה").join(" ");
    const out = cleanSummary(long, "audio", 100) ?? "";
    expect(out.length).toBeLessThan(110);
    expect(out.endsWith("...")).toBe(true);
  });
});

describe("needsMediaSummary / summaryLabel", () => {
  const base = { direction: "in", media_type: "audio", media_url: "https://x/y.ogg", media_mime: "audio/ogg", media_summary: null };
  test("an incoming file with a link and no text needs it", () => {
    expect(needsMediaSummary(base)).toBe(true);
  });
  test("already saved, outgoing, no link, or a text message do not", () => {
    expect(needsMediaSummary({ ...base, media_summary: "כבר" })).toBe(false);
    expect(needsMediaSummary({ ...base, direction: "out" })).toBe(false);
    expect(needsMediaSummary({ ...base, media_url: null })).toBe(false);
    expect(needsMediaSummary({ direction: "in", media_type: null, media_url: null })).toBe(false);
  });
  test("labels", () => {
    expect(summaryLabel("audio")).toBe("תמלול");
    expect(summaryLabel("image")).toBe("תיאור");
  });
});
