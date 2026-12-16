// The photos of the WhatsApp price-list IMAGES (public/whatsapp-price-lists/<id>.png), one set per template.
// Pure module (no I/O). Every photo is a file that ships with the site (public/email/…), so the image can be drawn without a
// network and without the saved photo settings of the admin pages (those are signed storage links that expire / are blocked).
//
// Where the mails already use a shipped photo set (halaka / smash / lifestyle / studio strips, the arched cards) the image
// reuses exactly the same files (DEFAULT_STRIPS, NEWBORN_CARD_PHOTOS, OUTDOOR_CARD_PHOTOS). Newborn and outdoor strips of the
// mails come from the admin's saved sample photos (remote links), so the image has its own local strips:
//  - newborn: four crops of the newborn card photos + one baby photo of the lifestyle gallery (public/email/newborn-strip-N.jpg),
//  - outdoor: the stream and wheelbarrow photos of the outdoor mails + two outdoor shots of the halaka set.
import { DEFAULT_STRIPS, type PhotoTopic } from "./price-list-photos";
import { NEWBORN_CARD_PHOTOS, OUTDOOR_CARD_PHOTOS, photoTopicOf, type PriceListTemplateId } from "./price-list-templates";

const SITE = "https://sweetbabyphoto.shop";

/** `https://sweetbabyphoto.shop/email/x.jpg` -> `/email/x.jpg` (a file under public/). */
export const localPhotoPath = (u: string): string => (u.startsWith(SITE) ? u.slice(SITE.length) : u);

export const PRICE_LIST_IMAGE_STRIPS: Record<PhotoTopic, string[]> = {
  newborn: [1, 2, 3, 4].map((n) => `/email/newborn-strip-${n}.jpg`),
  outdoor: ["/email/family-fish-water.jpg", "/email/outdoor-photo-1.jpg", "/email/halaka-photo-1.jpg", "/email/halaka-photo-4.jpg"],
  halaka: DEFAULT_STRIPS.halaka.map(localPhotoPath),
  smash: DEFAULT_STRIPS.smash.map(localPhotoPath),
  lifestyle: DEFAULT_STRIPS.lifestyle.map(localPhotoPath),
  studio: DEFAULT_STRIPS.studio.map(localPhotoPath),
};

/** Photos of one image: `strip` = the four at the top, `cards` = the arched photos of the three cards (same order as the mail cards). */
export function priceListImagePhotos(id: PriceListTemplateId): { strip: string[]; cards: string[] } {
  const strip = PRICE_LIST_IMAGE_STRIPS[photoTopicOf(id)].slice(0, 4);
  const cards =
    id === "newborn" || id === "newborn_basket"
      ? NEWBORN_CARD_PHOTOS.map(localPhotoPath)
      : id === "lifestyle"
        ? DEFAULT_STRIPS.lifestyle.slice(0, 3).map(localPhotoPath)
        : OUTDOOR_CARD_PHOTOS.map(localPhotoPath);
  return { strip, cards };
}
