import { describe, expect, it } from "bun:test";
import { deriveGalleryCodeWith } from "./gallery-code.server";

describe("deriveGalleryCodeWith", () => {
  it("gives the same six digits for the same order and row, so a re-send repeats the code", async () => {
    const a = await deriveGalleryCodeWith("secret", "order-1", "row-1");
    const b = await deriveGalleryCodeWith("secret", "order-1", "row-1");
    expect(a).toBe(b);
    expect(a).toMatch(/^[1-9]\d{5}$/);
  });

  it("differs by row, order and secret", async () => {
    const base = await deriveGalleryCodeWith("secret", "order-1", "row-1");
    const codes = await Promise.all([
      deriveGalleryCodeWith("secret", "order-1", "row-2"),
      deriveGalleryCodeWith("secret", "order-2", "row-1"),
      deriveGalleryCodeWith("other", "order-1", "row-1"),
    ]);
    for (const c of codes) expect(c).not.toBe(base);
  });
});
