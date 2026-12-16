// The WhatsApp price-list IMAGES: one designed picture per price list (the same seven ids as the one-click replies), sent with
// no personal text. Owner request 2026-12-16: "תמונה אחת מעוצבת של המחירון, באותו עיצוב כמו המייל המעוצב … רק המחירון והפרטים".
//
// Pure module (no I/O, no node imports: the admin page imports it too). The pictures are DRAWN by
// scripts/render-price-list-images.ts (Chrome headless, from price-list-image-html.ts) and COMMITTED under
// public/whatsapp-price-lists/<id>.png together with manifest.json. The manifest holds the fingerprint of everything that went
// into each picture (prices, package lines, texts, photos, template version); price-list-images.test.ts fails when a price, a
// text or a photo changed and the pictures were not drawn again, so a customer never gets an old price.
import { LIFESTYLE, NEWBORN, OUTDOOR } from "./email-draft-design";
import { buildPriceListImageHtml } from "./price-list-image-html";
import { priceListImagePhotos } from "./price-list-image-photos";
import { OUTDOOR_LIKE_HEADINGS, PRICE_LIST_LABELS, PRICE_LIST_TEMPLATE_IDS, type PriceListTemplateId } from "./price-list-templates";

export type PriceListImageId = PriceListTemplateId;

/** The ids that have an image: exactly the ids of the price-list replies. */
export const PRICE_LIST_IMAGE_IDS: PriceListImageId[] = [...PRICE_LIST_TEMPLATE_IDS];

/** File extension of the drawn pictures (one place: png; switch to "jpg" here if a picture ever gets too big for WhatsApp). */
export const PRICE_LIST_IMAGE_EXT = "png";
export const PRICE_LIST_IMAGE_DIR = "/whatsapp-price-lists";
/** Bump when the drawing code changes in a way that the inputs below do not show (a new layout, font or colour). */
export const PRICE_LIST_IMAGE_TEMPLATE_VERSION = 1;

const SITE = "https://sweetbabyphoto.shop";

/** `/whatsapp-price-lists/<id>.png` (a file under public/). */
export const priceListImagePath = (id: PriceListImageId): string => `${PRICE_LIST_IMAGE_DIR}/${id}.${PRICE_LIST_IMAGE_EXT}`;
/** The public address of the picture (what the WhatsApp send uses). */
export const priceListImageUrl = (id: PriceListImageId): string => `${SITE}${priceListImagePath(id)}`;
/** Short Hebrew label (button text). */
export const priceListImageLabel = (id: PriceListImageId): string => PRICE_LIST_LABELS[id];

/** 53-bit string hash (cyrb53), 14 hex digits. Stable across runtimes, no node:crypto. */
export function hashText(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/**
 * Everything that goes into the picture of `id`: the price list (names, prices, lines, add-ons), the headings, the photos AND the
 * complete HTML the picture is drawn from (so any change of the layout, a text, a colour or a font also changes the fingerprint).
 */
export function priceListImageInputs(id: PriceListImageId): unknown {
  const list = id === "newborn" ? NEWBORN : id === "lifestyle" ? LIFESTYLE : id === "newborn_basket" ? null : OUTDOOR;
  const headings = id === "halaka" || id === "smash" || id === "studio" ? OUTDOOR_LIKE_HEADINGS[id] : null;
  return {
    version: PRICE_LIST_IMAGE_TEMPLATE_VERSION,
    id,
    label: PRICE_LIST_LABELS[id],
    list,
    headings,
    photos: priceListImagePhotos(id),
    html: buildPriceListImageHtml(id),
  };
}

/** Stable fingerprint of everything that is drawn into the picture of `id`; changes when a price, a text or a photo changes. */
export function priceListFingerprint(id: PriceListImageId): string {
  return hashText(JSON.stringify(priceListImageInputs(id)));
}

export type PriceListImageManifest = {
  template: number;
  images: Record<string, { file: string; fingerprint: string }>;
};
