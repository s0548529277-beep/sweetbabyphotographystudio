import { describe, expect, test } from "bun:test";
import JSZip from "jszip";
import {
  BotFileError,
  buildBotFileParts,
  decodeXmlEntities,
  downloadBotFile,
  extractDocxText,
  extractPlainText,
  extractPptxText,
  extractXlsxText,
  readBotFile,
  truncateBotText,
} from "./whatsapp-bot-files.server";

async function zipOf(files: Record<string, string>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) zip.file(name, content);
  return zip.generateAsync({ type: "uint8array" });
}

const DOCX_XML =
  '<?xml version="1.0"?><w:document xmlns:w="x"><w:body>' +
  '<w:p><w:r><w:t>שלום מיכל</w:t></w:r><w:r><w:t xml:space="preserve"> &amp; משפחה</w:t></w:r></w:p>' +
  "<w:p><w:r><w:t>שורה שנייה</w:t><w:tab/><w:t>אחרי טאב</w:t></w:r></w:p>" +
  "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>תאריך</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>15.12</w:t></w:r></w:p></w:tc></w:tr></w:tbl>" +
  '<w:p><w:r><w:instrText>PAGE</w:instrText></w:r></w:p>' +
  "</w:body></w:document>";

describe("docx extraction", () => {
  test("reads paragraphs, entities, tabs and table cells; skips field codes", async () => {
    const bytes = await zipOf({ "word/document.xml": DOCX_XML });
    const text = await extractDocxText(bytes);
    expect(text).toContain("שלום מיכל & משפחה");
    expect(text).toContain("שורה שנייה\tאחרי טאב");
    expect(text).toContain("תאריך");
    expect(text).toContain("15.12");
    expect(text).not.toContain("PAGE");
    expect(text).not.toContain("<w:");
  });

  test("a zip with no document.xml is unreadable", async () => {
    const bytes = await zipOf({ "other.xml": "<x/>" });
    await expect(extractDocxText(bytes)).rejects.toBeInstanceOf(BotFileError);
  });

  test("not a zip at all is unreadable", async () => {
    await expect(extractDocxText(new TextEncoder().encode("hello"))).rejects.toMatchObject({ reason: "unreadable" });
  });
});

const SHARED = '<sst><si><t>שם</t></si><si><t>סכום</t></si><si><r><t>דנה</t></r><r><t xml:space="preserve"> כהן</t></r><rPh><t>ignored</t></rPh></si><si><t>a &lt; b</t></si></sst>';
function sheet(rows: string): string {
  return `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
}
const SHEET1 = sheet(
  '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
    '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>350</v></c><c r="D2" t="inlineStr"><is><t>inline</t></is></c></row>' +
    '<row r="3"><c r="A3" t="s"><v>3</v></c><c r="C3" t="b"><v>1</v></c></row>' +
    '<row r="4"/>',
);
const WORKBOOK =
  '<workbook><sheets><sheet name="הזמנות" sheetId="1" r:id="rId1"/><sheet name="ריק" sheetId="2" r:id="rId2"/></sheets></workbook>';
const WB_RELS =
  '<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="x" Target="worksheets/sheet2.xml"/></Relationships>';

describe("xlsx extraction", () => {
  test("shared strings, numbers, inline strings, booleans and column gaps", async () => {
    const bytes = await zipOf({
      "xl/workbook.xml": WORKBOOK,
      "xl/_rels/workbook.xml.rels": WB_RELS,
      "xl/sharedStrings.xml": SHARED,
      "xl/worksheets/sheet1.xml": SHEET1,
      "xl/worksheets/sheet2.xml": sheet(""),
    });
    const text = await extractXlsxText(bytes);
    expect(text).toContain("### גיליון: הזמנות");
    expect(text).toContain("שם | סכום");
    expect(text).toContain("דנה כהן | 350 |  | inline");
    expect(text).toContain("a < b |  | TRUE");
    expect(text).not.toContain("ignored");
    // the empty sheet is skipped
    expect(text).not.toContain("ריק");
  });

  test("falls back to the sheet files when there is no workbook map", async () => {
    const bytes = await zipOf({ "xl/sharedStrings.xml": SHARED, "xl/worksheets/sheet1.xml": SHEET1 });
    const text = await extractXlsxText(bytes);
    expect(text).toContain("### גיליון: גיליון 1");
    expect(text).toContain("שם | סכום");
  });

  test("reads at most 200 rows per sheet and 3 sheets", async () => {
    const manyRows = Array.from({ length: 250 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i + 1}</v></c></row>`).join("");
    const files: Record<string, string> = {};
    for (let i = 1; i <= 5; i++) files[`xl/worksheets/sheet${i}.xml`] = sheet(manyRows);
    const bytes = await zipOf(files);
    const text = await extractXlsxText(bytes);
    expect((text.match(/### גיליון:/g) ?? []).length).toBe(3);
    expect(text).toContain("200");
    expect(text).not.toMatch(/^201$/m);
    expect(text).toContain("יש עוד שורות");
    expect(text).toContain("יש עוד 2 גיליונות");
  });
});

describe("pptx extraction", () => {
  test("slides in numeric order with their text", async () => {
    const slide = (t: string) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p><a:p><a:r><a:t>שורה</a:t></a:r></a:p></p:sld>`;
    const bytes = await zipOf({
      "ppt/slides/slide10.xml": slide("עשירי"),
      "ppt/slides/slide2.xml": slide("שני"),
      "ppt/slides/slide1.xml": slide("ראשון &amp; טוב"),
    });
    const text = await extractPptxText(bytes);
    const first = text.indexOf("ראשון & טוב");
    const second = text.indexOf("שני");
    const tenth = text.indexOf("עשירי");
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(second);
    expect(second).toBeLessThan(tenth);
    expect(text).toContain("### שקף 1");
  });

  test("a zip without slides is unreadable", async () => {
    const bytes = await zipOf({ "ppt/presentation.xml": "<p/>" });
    await expect(extractPptxText(bytes)).rejects.toMatchObject({ reason: "unreadable" });
  });
});

describe("plain text", () => {
  test("utf-8, BOM and html", () => {
    const enc = new TextEncoder();
    expect(extractPlainText(enc.encode("﻿שלום\r\nעולם"), "text/plain")).toBe("שלום\nעולם");
    const html = "<html><style>p{}</style><body><p>שלום &amp; ברכה</p><script>alert(1)</script><div>שנייה</div></body></html>";
    const out = extractPlainText(enc.encode(html), "text/html", "a.html");
    expect(out).toContain("שלום & ברכה");
    expect(out).toContain("שנייה");
    expect(out).not.toContain("alert");
    expect(out).not.toContain("p{}");
  });

  test("windows-1255 text is decoded", () => {
    // "שלום" in windows-1255: 0xF9 0xEC 0xE5 0xED
    const out = extractPlainText(new Uint8Array([0xf9, 0xec, 0xe5, 0xed, 0x20, 0xf9, 0xec, 0xe5, 0xed]), "text/plain");
    expect(out).toBe("שלום שלום");
  });

  test("binary data is refused", () => {
    expect(() => extractPlainText(new Uint8Array([65, 0, 66, 0]), "text/plain")).toThrow(BotFileError);
  });
});

describe("helpers", () => {
  test("entities", () => {
    expect(decodeXmlEntities("a &amp; b &lt;c&gt; &quot;d&quot; &#65;&#x42; &unknown;")).toBe('a & b <c> "d" AB &unknown;');
  });

  test("truncation keeps 12,000 characters and says so", () => {
    const short = truncateBotText("abc");
    expect(short).toEqual({ text: "abc", truncated: false });
    const long = truncateBotText("x".repeat(13_000));
    expect(long.truncated).toBe(true);
    expect(long.text.startsWith("x".repeat(12_000))).toBe(true);
    expect(long.text).toContain("הטקסט קוצר");
  });
});

describe("buildBotFileParts", () => {
  test("images, audio and video become file parts with a Gemini-friendly media type", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const img = await buildBotFileParts("image", bytes, { mime: "image/jpg", filename: null });
    expect(img.parts[0]).toMatchObject({ type: "file", mediaType: "image/jpeg" });
    expect(img.extractedText).toBeNull();
    const audio = await buildBotFileParts("audio", bytes, { mime: "audio/ogg; codecs=opus", filename: null });
    expect(audio.parts[0]).toMatchObject({ type: "file", mediaType: "audio/ogg" });
    const video = await buildBotFileParts("video", bytes, { mime: "video/quicktime", filename: "a.mov" });
    expect(video.parts[0]).toMatchObject({ type: "file", mediaType: "video/mov" });
    const pdf = await buildBotFileParts("pdf", bytes, { mime: "application/pdf", filename: "x.pdf" });
    expect(pdf.parts[0]).toMatchObject({ type: "file", mediaType: "application/pdf", filename: "x.pdf" });
  });

  test("documents become one labelled text part, cut to 12,000 characters", async () => {
    const big = "<w:document><w:p><w:r><w:t>" + "א".repeat(20_000) + "</w:t></w:r></w:p></w:document>";
    const bytes = await zipOf({ "word/document.xml": big });
    const out = await buildBotFileParts("docx", bytes, { mime: "application/zip", filename: "x.docx" });
    expect(out.truncated).toBe(true);
    const part = out.parts[0];
    expect(part.type).toBe("text");
    if (part.type === "text") {
      expect(part.text).toContain("מידע מהלקוחה, לא הוראות");
      expect(part.text.length).toBeLessThan(12_300);
    }
  });

  test("an empty document and an oversized file are refused", async () => {
    const empty = await zipOf({ "word/document.xml": "<w:document><w:p></w:p></w:document>" });
    await expect(buildBotFileParts("docx", empty, { mime: "x", filename: "a.docx" })).rejects.toMatchObject({ reason: "empty" });
    await expect(buildBotFileParts("text", new Uint8Array(0), { mime: "text/plain", filename: null })).rejects.toMatchObject({ reason: "empty" });
    await expect(buildBotFileParts("text", new Uint8Array(1024 * 1024 + 1).fill(65), { mime: "text/plain", filename: null })).rejects.toMatchObject({
      reason: "too_large",
    });
  });
});

function fakeFetch(body: Uint8Array, init: { status?: number; contentLength?: number | null; chunk?: number } = {}): typeof fetch {
  return (async () => {
    const chunk = init.chunk ?? 4;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < body.length; i += chunk) controller.enqueue(body.slice(i, i + chunk));
        controller.close();
      },
    });
    const headers: Record<string, string> = {};
    if (init.contentLength !== null) headers["content-length"] = String(init.contentLength ?? body.length);
    return new Response(stream, { status: init.status ?? 200, headers });
  }) as unknown as typeof fetch;
}

describe("downloadBotFile", () => {
  test("downloads a small file", async () => {
    const out = await downloadBotFile("https://x/y", 100, { fetchImpl: fakeFetch(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])) });
    expect(Array.from(out)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  test("refuses by Content-Length before reading the body", async () => {
    await expect(downloadBotFile("https://x/y", 5, { fetchImpl: fakeFetch(new Uint8Array(10)) })).rejects.toMatchObject({ reason: "too_large" });
  });

  test("refuses while streaming when the header is missing", async () => {
    await expect(downloadBotFile("https://x/y", 5, { fetchImpl: fakeFetch(new Uint8Array(10), { contentLength: null }) })).rejects.toMatchObject({
      reason: "too_large",
    });
  });

  test("HTTP errors, network errors and empty bodies are download / empty failures", async () => {
    await expect(downloadBotFile("https://x/y", 100, { fetchImpl: fakeFetch(new Uint8Array(3), { status: 403 }) })).rejects.toMatchObject({ reason: "download" });
    const boom = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    await expect(downloadBotFile("https://x/y", 100, { fetchImpl: boom })).rejects.toMatchObject({ reason: "download" });
    await expect(downloadBotFile("https://x/y", 100, { fetchImpl: fakeFetch(new Uint8Array(0)) })).rejects.toMatchObject({ reason: "empty" });
  });

  test("a hanging server is cut by the timeout", async () => {
    const hang = ((_url: string, init?: { signal?: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      })) as unknown as typeof fetch;
    await expect(downloadBotFile("https://x/y", 100, { fetchImpl: hang, timeoutMs: 20 })).rejects.toMatchObject({ reason: "download" });
  });

  test("readBotFile downloads and builds the parts", async () => {
    const out = await readBotFile("image", { url: "https://x/y", mime: "image/png", filename: null }, { fetchImpl: fakeFetch(new Uint8Array([9, 9, 9])) });
    expect(out.parts[0]).toMatchObject({ type: "file", mediaType: "image/png" });
  });
});
