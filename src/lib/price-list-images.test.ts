// The WhatsApp price-list images: ids, paths, and the guard that keeps the drawn pictures in step with the prices / texts / photos.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { PRICE_LIST_LABELS, PRICE_LIST_TEMPLATE_IDS } from "./price-list-templates";
import {
  PRICE_LIST_IMAGE_EXT,
  PRICE_LIST_IMAGE_IDS,
  PRICE_LIST_IMAGE_TEMPLATE_VERSION,
  hashText,
  priceListFingerprint,
  priceListImageInputs,
  priceListImageLabel,
  priceListImagePath,
  priceListImageUrl,
  type PriceListImageManifest,
} from "./price-list-images";
import { priceListImagePhotos } from "./price-list-image-photos";

const manifest = JSON.parse(readFileSync(new URL("../../public/whatsapp-price-lists/manifest.json", import.meta.url), "utf8")) as PriceListImageManifest;

describe("ids and addresses", () => {
  test("one image per price-list reply", () => {
    expect(PRICE_LIST_IMAGE_IDS).toEqual(PRICE_LIST_TEMPLATE_IDS);
  });
  test("path, public address and Hebrew label", () => {
    for (const id of PRICE_LIST_IMAGE_IDS) {
      expect(priceListImagePath(id)).toBe(`/whatsapp-price-lists/${id}.${PRICE_LIST_IMAGE_EXT}`);
      expect(priceListImageUrl(id)).toBe(`https://sweetbabyphoto.shop/whatsapp-price-lists/${id}.${PRICE_LIST_IMAGE_EXT}`);
      expect(priceListImageLabel(id)).toBe(PRICE_LIST_LABELS[id]);
      expect(priceListImageLabel(id)).toMatch(/[א-ת]/);
    }
  });
});

describe("fingerprint", () => {
  test("is stable and differs between price lists", () => {
    const prints = PRICE_LIST_IMAGE_IDS.map((id) => priceListFingerprint(id));
    for (const p of prints) expect(p).toMatch(/^[0-9a-f]{14}$/);
    expect(new Set(prints).size).toBe(prints.length);
    expect(PRICE_LIST_IMAGE_IDS.map((id) => priceListFingerprint(id))).toEqual(prints);
  });
  test("changes with a price, a photo or the template version", () => {
    const base = JSON.stringify(priceListImageInputs("newborn"));
    expect(hashText(base)).toBe(priceListFingerprint("newborn"));
    expect(hashText(base.replace("970", "980"))).not.toBe(priceListFingerprint("newborn"));
    expect(hashText(base.replace("newborn-strip-1", "newborn-strip-9"))).not.toBe(priceListFingerprint("newborn"));
    expect(hashText(base.replace(`"version":${PRICE_LIST_IMAGE_TEMPLATE_VERSION}`, `"version":${PRICE_LIST_IMAGE_TEMPLATE_VERSION + 1}`))).not.toBe(priceListFingerprint("newborn"));
  });
  test("the price-list photos are shipped files of the site", () => {
    for (const id of PRICE_LIST_IMAGE_IDS) {
      const { strip, cards } = priceListImagePhotos(id);
      expect(strip.length).toBe(4);
      expect(cards.length).toBe(3);
      for (const p of [...strip, ...cards]) {
        expect(p.startsWith("/email/")).toBe(true);
        expect(() => readFileSync(new URL(`../../public${p}`, import.meta.url))).not.toThrow();
      }
    }
  });
});

describe("the drawn pictures are up to date", () => {
  test("the manifest lists every price list", () => {
    expect(manifest.template).toBe(PRICE_LIST_IMAGE_TEMPLATE_VERSION);
    expect(Object.keys(manifest.images).sort()).toEqual([...PRICE_LIST_IMAGE_IDS].sort());
  });
  for (const id of PRICE_LIST_IMAGE_IDS) {
    test(`${id}: fingerprint in manifest.json = current`, () => {
      const saved = manifest.images[id]?.fingerprint;
      if (saved !== priceListFingerprint(id)) {
        throw new Error(`שונה מחיר, טקסט או תמונה של "${id}" (או גרסת התבנית): הריצי את scripts/render-price-list-images.ts כדי לצייר את המחירון מחדש (bun scripts/render-price-list-images.ts)`);
      }
      expect(saved).toBe(priceListFingerprint(id));
    });
  }
});
