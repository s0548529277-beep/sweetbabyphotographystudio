import { describe, test } from "node:test";
import { deepStrictEqual } from "node:assert";
import { publicChatPhotos } from "./chat-gallery";

describe("public chatbot gallery", () => {
  const row = (url: string, hidden = false, source = "upload") => ({ url, hidden, source, caption: null });
  test("never exposes hidden photos or configuration rows", () => {
    deepStrictEqual(publicChatPhotos([row("/hidden.jpg", true), row("/settings.jpg", false, "config"), row("/visible.jpg")]),
      [{ url: "/visible.jpg", caption: "" }]);
  });
  test("deduplicates photos and keeps the first four in gallery order", () => {
    deepStrictEqual(publicChatPhotos([row("/1.jpg"), row("/1.jpg"), row("/2.jpg"), row("/3.jpg"), row("/4.jpg"), row("/5.jpg")]).map((photo) => photo.url),
      ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg"]);
  });
  test("a larger limit keeps the same filtering and the gallery order (the ready-made photo buttons use ten)", () => {
    const rows = Array.from({ length: 14 }, (_, i) => row(`/p${i}.jpg`));
    rows.splice(3, 0, row("/hidden.jpg", true), row("/cfg.jpg", false, "config"), row("/p0.jpg"));
    const ten = publicChatPhotos(rows, 10).map((photo) => photo.url);
    deepStrictEqual(ten, Array.from({ length: 10 }, (_, i) => `/p${i}.jpg`));
    deepStrictEqual(publicChatPhotos(rows).length, 4);
  });
});
