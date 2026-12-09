import { describe, expect, test } from "bun:test";
import { planNonTextReply, shouldAlertOwner } from "./whatsapp-nontext";

describe("planNonTextReply", () => {
  test("voice note gets a fixed reply that never promises anything", () => {
    const p = planNonTextReply("audio", null);
    expect(p.kind).toBe("fixed");
    if (p.kind === "fixed") {
      expect(p.reply).toContain("הקלטה");
      expect(p.reply).not.toMatch(/₪|פנוי|תפוס|מחיר/);
    }
  });

  test("photo with a caption goes to the AI with the caption", () => {
    const p = planNonTextReply("image", "כמה עולה לשכור את זה?");
    expect(p).toEqual({ kind: "ai", text: "[הלקוחה צירפה תמונה] כמה עולה לשכור את זה?" });
  });

  test("photo / video / file without a caption gets a fixed reply", () => {
    for (const t of ["image", "video", "document"]) {
      expect(planNonTextReply(t, null).kind).toBe("fixed");
      expect(planNonTextReply(t, "   ").kind).toBe("fixed");
    }
  });

  test("a document whose caption is just its file name is not a question", () => {
    expect(planNonTextReply("document", "חוזה.pdf").kind).toBe("fixed");
    expect(planNonTextReply("document", "IMG_2041.JPG").kind).toBe("fixed");
    expect(planNonTextReply("document", "אפשר לשנות את התאריך?").kind).toBe("ai");
  });

  test("location gets the studio address and a Waze link", () => {
    const p = planNonTextReply("location", null);
    expect(p.kind).toBe("fixed");
    if (p.kind === "fixed") expect(p.reply).toContain("waze");
  });

  test("contact card gets a fixed reply", () => {
    expect(planNonTextReply("contacts", null).kind).toBe("fixed");
  });

  test("reactions, stickers and unknown types get nothing", () => {
    for (const t of ["reaction", "sticker", "unsupported", "button"]) {
      expect(planNonTextReply(t, null)).toEqual({ kind: "none" });
    }
  });
});

describe("shouldAlertOwner", () => {
  test("only real content alerts the owner", () => {
    expect(shouldAlertOwner("audio")).toBe(true);
    expect(shouldAlertOwner("image")).toBe(true);
    expect(shouldAlertOwner("location")).toBe(true);
    expect(shouldAlertOwner("reaction")).toBe(false);
    expect(shouldAlertOwner("sticker")).toBe(false);
    expect(shouldAlertOwner("text")).toBe(false);
  });

  test("Meta's \"unsupported\" has its own mail, not the generic non-text one", () => {
    expect(shouldAlertOwner("unsupported")).toBe(false);
  });
});

describe("planNonTextReply with the read-files option", () => {
  const on = { readFiles: true } as const;
  const jpg = { mime: "image/jpeg", filename: null, size: 300_000 };

  test("option off, missing or without file details: exactly the old plans", () => {
    expect(planNonTextReply("audio", null, { readFiles: false, file: { mime: "audio/ogg" } })).toEqual(planNonTextReply("audio", null));
    expect(planNonTextReply("image", "כמה זה עולה?", { file: jpg })).toEqual(planNonTextReply("image", "כמה זה עולה?"));
    expect(planNonTextReply("image", null, { readFiles: true })).toEqual(planNonTextReply("image", null));
    expect(planNonTextReply("image", null, { readFiles: true, file: null })).toEqual(planNonTextReply("image", null));
  });

  test("a voice note is read, with the old fixed reply as the fallback", () => {
    const p = planNonTextReply("audio", null, { ...on, file: { mime: "audio/ogg; codecs=opus", size: 40_000 } });
    expect(p.kind).toBe("read");
    if (p.kind === "read") {
      expect(p.fileKind).toBe("audio");
      expect(p.caption).toBeNull();
      expect(p.fallback).toEqual(planNonTextReply("audio", null));
      expect(p.fallback.kind).toBe("fixed");
    }
  });

  test("a photo without a caption is read; with a caption the caption travels along and the AI plan is the fallback", () => {
    const bare = planNonTextReply("image", null, { ...on, file: jpg });
    expect(bare.kind).toBe("read");
    const withCap = planNonTextReply("image", "אפשר לשכור כזה?", { ...on, file: jpg });
    expect(withCap.kind).toBe("read");
    if (withCap.kind === "read") {
      expect(withCap.caption).toBe("אפשר לשכור כזה?");
      expect(withCap.fallback).toEqual({ kind: "ai", text: "[הלקוחה צירפה תמונה] אפשר לשכור כזה?" });
    }
  });

  test("documents: each readable kind is read, the file name is not taken as a caption", () => {
    const pdf = planNonTextReply("document", "הצעה.pdf", { ...on, file: { mime: "application/pdf", filename: "הצעה.pdf", size: 1000 } });
    expect(pdf.kind).toBe("read");
    if (pdf.kind === "read") {
      expect(pdf.fileKind).toBe("pdf");
      expect(pdf.caption).toBeNull();
      expect(pdf.fallback.kind).toBe("fixed");
    }
    const docx = planNonTextReply("document", null, { ...on, file: { mime: "application/zip", filename: "חוזה.docx", size: 5000 } });
    expect(docx.kind === "read" && docx.fileKind).toBe("docx");
    const xlsx = planNonTextReply("document", "מה דעתך?", { ...on, file: { mime: "application/octet-stream", filename: "a.xlsx", size: 5000 } });
    expect(xlsx.kind === "read" && xlsx.fileKind).toBe("xlsx");
    if (xlsx.kind === "read") expect(xlsx.caption).toBe("מה דעתך?");
    // a photo sent "as a file" is still read as an image
    const asFile = planNonTextReply("document", null, { ...on, file: { mime: "image/png", filename: "IMG_1.png", size: 5000 } });
    expect(asFile.kind === "read" && asFile.fileKind).toBe("image");
  });

  test("a short video is read", () => {
    const p = planNonTextReply("video", null, { ...on, file: { mime: "video/mp4", size: 3_000_000 } });
    expect(p.kind === "read" && p.fileKind).toBe("video");
  });

  test("unreadable files keep the fixed reply (zip, HEIC, too large)", () => {
    const zip = planNonTextReply("document", null, { ...on, file: { mime: "application/zip", filename: "a.zip", size: 100 } });
    expect(zip).toEqual(planNonTextReply("document", null));
    expect(zip.kind).toBe("fixed");
    const heic = planNonTextReply("image", null, { ...on, file: { mime: "image/heic", size: 100 } });
    expect(heic.kind).toBe("fixed");
    const big = planNonTextReply("image", null, { ...on, file: { mime: "image/jpeg", size: 9 * 1024 * 1024 } });
    expect(big.kind).toBe("fixed");
    // an unreadable file WITH a caption still sends the caption to the AI, like before
    const bigWithCap = planNonTextReply("image", "כמה זה עולה?", { ...on, file: { mime: "image/jpeg", size: 9 * 1024 * 1024 } });
    expect(bigWithCap).toEqual({ kind: "ai", text: "[הלקוחה צירפה תמונה] כמה זה עולה?" });
  });

  test("location, contacts, reactions and stickers are not affected by the option", () => {
    for (const type of ["location", "contacts", "reaction", "sticker", "unsupported"]) {
      expect(planNonTextReply(type, null, { ...on, file: jpg })).toEqual(planNonTextReply(type, null));
    }
    expect(planNonTextReply("reaction", null, { ...on, file: jpg })).toEqual({ kind: "none" });
    expect(planNonTextReply("sticker", null, { ...on, file: { mime: "image/webp", size: 1000 } })).toEqual({ kind: "none" });
  });
});
