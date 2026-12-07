import { describe, expect, test } from "bun:test";
import { sendWhatsAppMedia } from "./whatsapp.server";

async function lastBody(call: () => Promise<unknown>): Promise<any> {
  process.env.LOVABLE_API_KEY = "k1";
  process.env.WHATSAPP_API_KEY = "k2";
  const realFetch = globalThis.fetch;
  let body: any = null;
  globalThis.fetch = (async (_url: string, init: any) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 });
  }) as any;
  try {
    await call();
  } finally {
    globalThis.fetch = realFetch;
  }
  return body;
}

describe("sendWhatsAppMedia", () => {
  test("a document carries its original file name and caption", async () => {
    const b = await lastBody(() => sendWhatsAppMedia("972501234567", "document", "https://x.co/a.docx", "הצעה", "הצעת מחיר.docx"));
    expect(b.type).toBe("document");
    expect(b.document).toEqual({ link: "https://x.co/a.docx", caption: "הצעה", filename: "הצעת מחיר.docx" });
  });
  test("audio and stickers never get a caption or file name", async () => {
    const a = await lastBody(() => sendWhatsAppMedia("972501234567", "audio", "https://x.co/a.mp3", "x", "a.mp3"));
    expect(a.audio).toEqual({ link: "https://x.co/a.mp3" });
    const s = await lastBody(() => sendWhatsAppMedia("972501234567", "sticker", "https://x.co/a.webp", "x"));
    expect(s.sticker).toEqual({ link: "https://x.co/a.webp" });
  });
  test("an image keeps only link and caption", async () => {
    const i = await lastBody(() => sendWhatsAppMedia("972501234567", "image", "https://x.co/a.jpg", "היי", "a.jpg"));
    expect(i.image).toEqual({ link: "https://x.co/a.jpg", caption: "היי" });
  });
});
