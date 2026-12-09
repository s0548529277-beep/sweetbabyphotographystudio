import { describe, expect, test } from "bun:test";
import {
  BOT_FILE_MAX_BYTES,
  BOT_MARK,
  botFileLabel,
  botFileMaxBytes,
  botFileMediaType,
  buildFileHistoryNote,
  buildFileReadContext,
  classifyBotFile,
  decideBotFileRead,
  extractReadSummary,
  FILE_READ_SYSTEM_NOTE,
  normalizeBotMime,
  shouldSkipFileBurst,
  withBotMark,
} from "./whatsapp-bot-files";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

describe("classifyBotFile", () => {
  test("images by mime", () => {
    expect(classifyBotFile("image/jpeg")).toBe("image");
    expect(classifyBotFile("image/png")).toBe("image");
    expect(classifyBotFile("image/webp")).toBe("image");
    expect(classifyBotFile("image/gif")).toBe("image");
    expect(classifyBotFile("IMAGE/JPEG")).toBe("image");
  });

  test("heic is not readable, even with a jpg-looking name", () => {
    expect(classifyBotFile("image/heic")).toBe("unsupported");
    expect(classifyBotFile("image/heif", "photo.jpg")).toBe("unsupported");
  });

  test("pdf", () => {
    expect(classifyBotFile("application/pdf")).toBe("pdf");
    expect(classifyBotFile("application/octet-stream", "הצעה.PDF")).toBe("pdf");
  });

  test("voice notes and the other audio flavours", () => {
    expect(classifyBotFile("audio/ogg; codecs=opus")).toBe("audio");
    expect(classifyBotFile("audio/opus")).toBe("audio");
    expect(classifyBotFile("audio/mp4")).toBe("audio");
    expect(classifyBotFile("audio/mpeg")).toBe("audio");
    expect(classifyBotFile("audio/aac")).toBe("audio");
    expect(classifyBotFile("audio/amr")).toBe("audio");
    expect(classifyBotFile("audio/wav")).toBe("audio");
    expect(classifyBotFile("application/octet-stream", "note.m4a")).toBe("audio");
  });

  test("video", () => {
    expect(classifyBotFile("video/mp4")).toBe("video");
    expect(classifyBotFile("video/3gpp")).toBe("video");
    expect(classifyBotFile("video/quicktime")).toBe("video");
    expect(classifyBotFile("video/webm")).toBe("video");
    expect(classifyBotFile("", "clip.mov")).toBe("video");
  });

  test("plain text family", () => {
    expect(classifyBotFile("text/plain")).toBe("text");
    expect(classifyBotFile("text/csv")).toBe("text");
    expect(classifyBotFile("application/json")).toBe("text");
    expect(classifyBotFile("application/xml")).toBe("text");
    expect(classifyBotFile("text/html")).toBe("text");
    expect(classifyBotFile("text/vcard")).toBe("text");
    expect(classifyBotFile("application/octet-stream", "contact.vcf")).toBe("text");
    // an unknown text/* mime falls back to the extension
    expect(classifyBotFile("text/x-something", "notes.txt")).toBe("text");
    expect(classifyBotFile("text/x-something", "notes.bin")).toBe("unsupported");
  });

  test("office documents by mime and by extension", () => {
    expect(classifyBotFile(DOCX)).toBe("docx");
    expect(classifyBotFile(XLSX)).toBe("xlsx");
    expect(classifyBotFile(PPTX)).toBe("pptx");
    // WhatsApp sometimes sends them as zip / octet-stream
    expect(classifyBotFile("application/zip", "חוזה.docx")).toBe("docx");
    expect(classifyBotFile("application/octet-stream", "מחירון.xlsx")).toBe("xlsx");
    expect(classifyBotFile("", "deck.pptx")).toBe("pptx");
  });

  test("zip, rar, old office and everything else are unsupported", () => {
    expect(classifyBotFile("application/zip", "photos.zip")).toBe("unsupported");
    expect(classifyBotFile("application/x-rar-compressed", "a.rar")).toBe("unsupported");
    expect(classifyBotFile("application/msword", "old.doc")).toBe("unsupported");
    expect(classifyBotFile("application/vnd.ms-excel", "old.xls")).toBe("unsupported");
    expect(classifyBotFile("application/octet-stream", "setup.exe")).toBe("unsupported");
    expect(classifyBotFile(null, null)).toBe("unsupported");
  });

  test("a misleading extension does not override a specific foreign mime", () => {
    expect(classifyBotFile("application/x-rar-compressed", "x.docx")).toBe("unsupported");
  });
});

describe("caps and the read decision", () => {
  test("every readable kind has a cap and unsupported has none", () => {
    expect(BOT_FILE_MAX_BYTES.image).toBe(8 * 1024 * 1024);
    expect(BOT_FILE_MAX_BYTES.pdf).toBe(10 * 1024 * 1024);
    expect(BOT_FILE_MAX_BYTES.audio).toBe(10 * 1024 * 1024);
    expect(BOT_FILE_MAX_BYTES.video).toBe(12 * 1024 * 1024);
    expect(BOT_FILE_MAX_BYTES.text).toBe(1 * 1024 * 1024);
    expect(BOT_FILE_MAX_BYTES.docx).toBe(8 * 1024 * 1024);
    expect(BOT_FILE_MAX_BYTES.xlsx).toBe(8 * 1024 * 1024);
    expect(BOT_FILE_MAX_BYTES.pptx).toBe(8 * 1024 * 1024);
    expect(botFileMaxBytes("video")).toBe(12 * 1024 * 1024);
    expect(botFileMaxBytes("unsupported")).toBeNull();
  });

  test("small readable files are read", () => {
    expect(decideBotFileRead({ mime: "image/jpeg", size: 200_000 })).toEqual({ read: true, kind: "image" });
    expect(decideBotFileRead({ mime: "application/pdf", size: 10 * 1024 * 1024 })).toEqual({ read: true, kind: "pdf" });
    expect(decideBotFileRead({ mime: "audio/ogg", filename: null })).toEqual({ read: true, kind: "audio" });
  });

  test("a file one byte over the cap is not read", () => {
    expect(decideBotFileRead({ mime: "image/png", size: 8 * 1024 * 1024 + 1 })).toEqual({ read: false, reason: "too_large" });
    expect(decideBotFileRead({ mime: "text/plain", size: 1024 * 1024 + 1 })).toEqual({ read: false, reason: "too_large" });
    expect(decideBotFileRead({ mime: "video/mp4", size: 13 * 1024 * 1024 })).toEqual({ read: false, reason: "too_large" });
  });

  test("unsupported files are not read whatever their size", () => {
    expect(decideBotFileRead({ mime: "application/zip", filename: "a.zip", size: 10 })).toEqual({ read: false, reason: "unsupported" });
    expect(decideBotFileRead({ mime: "image/heic", size: 10 })).toEqual({ read: false, reason: "unsupported" });
  });

  test("an unknown size is allowed through (the download checks it again)", () => {
    expect(decideBotFileRead({ mime: "video/mp4", size: null })).toEqual({ read: true, kind: "video" });
  });
});

describe("labels and media types", () => {
  test("Hebrew labels", () => {
    expect(botFileLabel("image")).toBe("תמונה");
    expect(botFileLabel("pdf")).toBe("קובץ PDF");
    expect(botFileLabel("audio")).toBe("הקלטה קולית");
    expect(botFileLabel("video")).toBe("סרטון");
    expect(botFileLabel("docx")).toBe("מסמך Word");
    expect(botFileLabel("xlsx")).toBe("גיליון Excel");
    expect(botFileLabel("pptx")).toBe("מצגת PowerPoint");
    expect(botFileLabel("text")).toBe("קובץ טקסט");
    expect(botFileLabel("unsupported")).toBe("קובץ");
  });

  test("media types are mapped to what Gemini accepts", () => {
    expect(normalizeBotMime("Audio/OGG; codecs=opus")).toBe("audio/ogg");
    expect(botFileMediaType("audio", "audio/ogg; codecs=opus")).toBe("audio/ogg");
    expect(botFileMediaType("audio", "audio/opus")).toBe("audio/ogg");
    expect(botFileMediaType("audio", "audio/x-m4a")).toBe("audio/mp4");
    expect(botFileMediaType("audio", "audio/mpeg")).toBe("audio/mp3");
    expect(botFileMediaType("audio", "application/octet-stream", "x.amr")).toBe("audio/amr");
    expect(botFileMediaType("video", "video/quicktime")).toBe("video/mov");
    expect(botFileMediaType("video", "application/octet-stream", "x.3gp")).toBe("video/3gpp");
    expect(botFileMediaType("image", "image/jpg")).toBe("image/jpeg");
    expect(botFileMediaType("image", "", "x.png")).toBe("image/png");
    expect(botFileMediaType("pdf", "anything")).toBe("application/pdf");
  });
});

describe("what the model is told", () => {
  test("the context line names the kind and tells the model what to do", () => {
    expect(buildFileReadContext("audio", null, null)).toBe("[הלקוחה שלחה הקלטה קולית — הקשיבי לה והשיבי לה למה שנאמר בה]");
    expect(buildFileReadContext("image", null, "אפשר לשכור את זה?")).toBe(
      "[הלקוחה שלחה תמונה — הסתכלי עליה והשיבי לה לפי מה שרואים בה]\nהכיתוב שלה: אפשר לשכור את זה?",
    );
    expect(buildFileReadContext("pdf", "הצעה.pdf", null)).toContain('בשם "הצעה.pdf"');
    expect(buildFileReadContext("video", "IMG_1.mp4", null)).not.toContain("IMG_1");
  });

  test("a long caption is cut, a blank one is ignored", () => {
    const long = buildFileReadContext("docx", "a.docx", "א".repeat(2000));
    expect(long.length).toBeLessThan(700);
    expect(buildFileReadContext("docx", "a.docx", "   ")).not.toContain("הכיתוב");
  });

  test("the system note only adds rules and never promises anything", () => {
    expect(FILE_READ_SYSTEM_NOTE).toContain("[[סיכום:");
    expect(FILE_READ_SYSTEM_NOTE).toContain("רק מכלי");
    expect(FILE_READ_SYSTEM_NOTE).not.toMatch(/₪|\d{2}:\d{2}/);
  });
});

describe("extractReadSummary", () => {
  test("splits the reply from the summary line", () => {
    const out = extractReadSummary("אשמח לעזור! כתבי לי את התאריך.\n[[סיכום: שואלת על שכירת הסטודיו ביום שישי]]");
    expect(out.reply).toBe("אשמח לעזור! כתבי לי את התאריך.");
    expect(out.summary).toBe("שואלת על שכירת הסטודיו ביום שישי");
  });

  test("works with no marker at all", () => {
    expect(extractReadSummary("שלום")).toEqual({ reply: "שלום", summary: null });
  });

  test("an unclosed marker never reaches the customer", () => {
    const out = extractReadSummary("תשובה\n[[סיכום: משהו שנחתך באמצע");
    expect(out.reply).toBe("תשובה");
    expect(out.reply).not.toContain("[[");
  });

  test("the marker in the middle is removed too, and an empty summary is null", () => {
    const out = extractReadSummary("א [[סיכום:  ]] ב");
    expect(out.summary).toBeNull();
    expect(out.reply).not.toContain("סיכום");
  });
});

describe("history note", () => {
  test("text only, with the file name for documents", () => {
    expect(buildFileHistoryNote("pdf", "חוזה.pdf", "הצעת מחיר לצילום משפחה")).toBe('[הלקוחה שלחה קובץ PDF בשם "חוזה.pdf": הצעת מחיר לצילום משפחה]');
    expect(buildFileHistoryNote("audio", null, "שואלת על שעה פנויה")).toBe("[הלקוחה שלחה הקלטה קולית: שואלת על שעה פנויה]");
    expect(buildFileHistoryNote("image", null, null)).toBe("[הלקוחה שלחה תמונה]");
    expect(buildFileHistoryNote("image", null, "יש משהו כזה?", "כמה עולה?")).toContain("כיתוב: כמה עולה?");
  });
});

describe("bot mark", () => {
  test("adds the robot once, only when on", () => {
    expect(withBotMark("שלום", true)).toBe(`${BOT_MARK}שלום`);
    expect(withBotMark("שלום", false)).toBe("שלום");
    expect(withBotMark("🤖 שלום", true)).toBe("🤖 שלום");
  });
});

describe("shouldSkipFileBurst", () => {
  test("the first file of a burst is always answered", () => {
    expect(shouldSkipFileBurst(0, false)).toBe(false);
    expect(shouldSkipFileBurst(0, true)).toBe(false);
  });

  test("later files are answered only when they carry a caption, and only up to three replies", () => {
    expect(shouldSkipFileBurst(1, false)).toBe(true);
    expect(shouldSkipFileBurst(1, true)).toBe(false);
    expect(shouldSkipFileBurst(2, true)).toBe(false);
    expect(shouldSkipFileBurst(3, true)).toBe(true);
    expect(shouldSkipFileBurst(9, true)).toBe(true);
  });
});
