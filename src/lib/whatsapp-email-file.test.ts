import test from "node:test";
import assert from "node:assert/strict";
import {
  attachmentName,
  baseMime,
  canEmailFile,
  contentTypeFor,
  extFor,
  fileMailInnerHtml,
  fileMailSubject,
  sizeTextHe,
} from "./whatsapp-email-file";

const AT = "2026-12-13T13:31:00Z"; // 15:31 Israel

test("the button shows for photos, videos, voice notes and documents, not for stickers", () => {
  assert.equal(canEmailFile("image", "image/jpeg", "https://x/a.jpg"), true);
  assert.equal(canEmailFile("video", "video/mp4", "https://x/a.mp4"), true);
  assert.equal(canEmailFile("audio", "audio/ogg; codecs=opus", "https://x/a.ogg"), true);
  assert.equal(canEmailFile("document", null, "https://x/a.pdf"), true);
  assert.equal(canEmailFile("sticker", "image/webp", "https://x/s.webp"), false);
  assert.equal(canEmailFile("image", "image/webp", "https://x/s.webp"), false);
  assert.equal(canEmailFile("image", "image/jpeg", null), false);
  assert.equal(canEmailFile(null, null, "https://x/a.jpg"), false);
});

test("extension: file name first, then the link, then the mime type, then a default", () => {
  assert.equal(extFor({ filename: "Report.PDF", type: "document" }), "pdf");
  assert.equal(extFor({ url: "https://h/storage/v1/object/sign/items/a/b.mp4?token=1", type: "video" }), "mp4");
  assert.equal(extFor({ mime: "audio/ogg; codecs=opus", type: "audio" }), "ogg");
  assert.equal(extFor({ type: "audio" }), "ogg");
  assert.equal(extFor({ type: "image" }), "jpg");
  assert.equal(extFor({ type: "document" }), "bin");
});

test("the attachment name is always plain ASCII", () => {
  // a Hebrew file name would be written raw into the mail header, so it is replaced by kind + Israel time
  const n = attachmentName({ filename: "חוזה חתום.pdf", mime: "application/pdf", type: "document", createdAt: AT });
  assert.equal(n, "whatsapp-file-20261213-1531.pdf");
  assert.match(attachmentName({ type: "audio", mime: "audio/ogg", createdAt: AT }), /^whatsapp-voice-20261213-1531\.ogg$/);
  assert.equal(attachmentName({ filename: "my photo (1).jpg", type: "image", createdAt: AT }), "my_photo_(1).jpg");
  for (const name of [
    attachmentName({ filename: 'a"b.png', type: "image", createdAt: AT }),
    attachmentName({ filename: "שלום.jpg", type: "image", createdAt: AT }),
  ]) {
    assert.match(name, /^[A-Za-z0-9._()-]+$/);
  }
});

test("content type: WhatsApp's value without parameters, else the response, else the extension", () => {
  assert.equal(baseMime("audio/ogg; codecs=opus"), "audio/ogg");
  assert.equal(contentTypeFor({ mime: "audio/ogg; codecs=opus", ext: "ogg" }), "audio/ogg");
  assert.equal(contentTypeFor({ mime: null, responseType: "image/png", ext: "png" }), "image/png");
  assert.equal(contentTypeFor({ mime: "application/octet-stream", responseType: null, ext: "pdf" }), "application/pdf");
  assert.equal(contentTypeFor({ ext: "zzz" }), "application/octet-stream");
});

test("subject, size text and the mail body", () => {
  assert.equal(fileMailSubject("audio", "רוגע לך (054-610-5249)"), "קובץ מוואטסאפ — הקלטה (רוגע לך (054-610-5249))");
  assert.equal(sizeTextHe(2 * 1024 * 1024), "2.0 MB");
  assert.equal(sizeTextHe(100), "1 KB");
  const html = fileMailInnerHtml({
    type: "audio",
    who: 'רוגע <לך>',
    whenText: "יום ראשון · 15:31",
    outgoing: false,
    fileName: "whatsapp-voice.ogg",
    sizeText: "1 KB",
    caption: "<b>היי</b>",
    summary: "מה אפשר להכין לשבת?",
  });
  assert.match(html, /dir="rtl"/);
  assert.match(html, /הקלטה שהתקבלה/);
  assert.match(html, /תמלול:/);
  assert.ok(!html.includes("<b>היי</b>"), "the caption is escaped");
  assert.ok(html.includes("&lt;לך&gt;"), "the name is escaped");
});
