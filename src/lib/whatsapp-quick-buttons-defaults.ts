// The STUDIO site's ready-made WhatsApp buttons (the defaults of src/lib/whatsapp-quick-buttons.ts). This is the only file with
// site-specific content: when the module is copied to the photographer site, THIS file is the one to adapt (its own price-list
// pictures, its own photo categories, its own videos, its own links).
//
// The defaults can be hidden, renamed and reset but never deleted (the module marks them builtin); a button she adds herself is
// saved on top. Nothing here is a price, a coupon code or a birth-basket amount: the price-list buttons send the designed
// pictures drawn by scripts/render-price-list-images.ts (src/lib/price-list-images.ts) with no text (the birth-basket picture
// carries only the two links of its process), and every other button sends photos, videos, a link or a sentence that carries
// no number.
import { BIRTH_BASKET_CALC_URL } from "./birth-basket-calculator";
import { BIRTH_BASKET_FORM_URL } from "./email-draft-design";
import { PRICE_LIST_IMAGE_IDS, priceListImageLabel, priceListImagePath, type PriceListImageId } from "./price-list-images";
import type { PhotoTopic } from "./price-list-photos";
import type { QuickButton } from "./whatsapp-quick-buttons";

export const QUICK_SITE_ORIGIN = "https://sweetbabyphoto.shop";
export const STUDIO_SITE_URL = "https://sweetbabyphoto.shop";
export const PHOTOGRAPHER_SITE_URL = "https://michalsiboni.co.il";

// ---- the photo categories ----------------------------------------------------------------------------------------------

/**
 * Files shipped with the site that belong to a category (site-relative paths, made absolute at send time). They come AFTER the
 * photos she chose for the category in /admin/email-photos and the photos of the site's public galleries, and fill up to the
 * ten of a send. Only photos that are already public on the site: never a client's private gallery.
 *
 * lifestyle: ten children-only photos of the lifestyle studio (public/lifestyle/photos/), the same ones the lifestyle page shows.
 * smash: the four sample photos of the price list (public/email/) are all the site has for this category so far; more come
 *   automatically once photos are uploaded to the "portfolio-cake-smash" gallery in /admin/gallery.
 */
export const TOPIC_STATIC_PHOTOS: Record<string, string[]> = {
  lifestyle: [
    "piano-02-kids-newborn-white-wall",
    "piano-09-baby-on-rug",
    "piano-08-baby-curtain-blue",
    "piano-12-toddler-keys-curtain",
    "boho-02-toddler-binoculars",
    "boho-05-toddler-cars",
    "boho-06-baby-rattan-chair",
    "boho-10-three-kids-woven-chair",
    "duvet-03-sleeping-overhead",
    "duvet-04-face-to-face",
  ].map((n) => `/lifestyle/photos/${n}.jpg`),
  smash: [1, 2, 3, 4].map((n) => `/email/smash-photo-${n}.jpg`),
};

/**
 * "תמונות השראה" is not a gallery of its own: it is the public photos of the categories below, mixed by turns (the first photo of
 * every category, then the second of every category, and so on, up to ten), so one press shows the range of the work. The server
 * builds it from the category lists (whatsapp-quick-buttons.server.ts), so it follows the galleries and the sets she chose in
 * /admin/email-photos by itself and never reads a client's private gallery.
 */
export const INSPIRATION_TOPIC = "inspiration";
export const INSPIRATION_SOURCE_TOPICS = ["newborn", "lifestyle", "halaka", "smash", "outdoor", "studio"] as const;

/** The public galleries (page_images pages) that feed a category, in order. Hidden and configuration rows are never used. */
export const TOPIC_PAGE_SOURCES: Record<string, string[]> = {
  newborn: ["portfolio-newborn", "newborn"],
  halaka: ["portfolio-upsherin"],
  outdoor: ["photography-outdoor"],
  studio: ["photography-studio"],
  smash: ["portfolio-cake-smash"],
};

const SHORT: Record<PhotoTopic, string> = {
  newborn: "ניו בורן",
  lifestyle: "לייף סטייל",
  halaka: "חלאקה",
  smash: "סמאש קייק",
  outdoor: "חוץ",
  studio: "סטודיו",
};

/** The categories a photos button can use, in the order of the default buttons. */
export const QUICK_TOPICS: Array<{ id: string; label: string }> = [
  ...(["newborn", "lifestyle", "halaka", "smash", "outdoor", "studio"] as PhotoTopic[]).map((id) => ({ id, label: SHORT[id] })),
  { id: INSPIRATION_TOPIC, label: "השראה" },
];

export const QUICK_TOPIC_IDS: string[] = QUICK_TOPICS.map((t) => t.id);

export function quickTopicLabel(id: string): string {
  return QUICK_TOPICS.find((t) => t.id === id)?.label ?? id;
}

// ---- videos ------------------------------------------------------------------------------------------------------------

/** The studio video (a copy of the site's studio-reel, public/whatsapp-videos/studio.mp4, 3.9 MB, under WhatsApp's 16 MB); set to null to drop its default button. */
export const STUDIO_VIDEO_FILE: string | null = "studio.mp4";

const video = (id: string, label: string, file: string, order: number): QuickButton => ({
  id,
  label,
  kind: "video",
  group: "videos",
  enabled: true,
  order,
  builtin: true,
  media: { type: "url", url: `${QUICK_SITE_ORIGIN}/whatsapp-videos/${file}` },
});

// ---- the default buttons -----------------------------------------------------------------------------------------------

/**
 * The caption of a price-list picture. Every price list goes out as the picture ALONE, except the birth-basket one: a picture
 * cannot be tapped, so it carries the two links of the process (the registration form, then the calculator) and nothing else:
 * no greeting, no amount of any refund (owner rule 2026-12-16).
 */
export function priceListCaption(id: PriceListImageId): string | undefined {
  if (id !== "newborn_basket") return undefined;
  return `טופס הרשמה לסל לידה:\n${BIRTH_BASKET_FORM_URL}\n\nמחשבון סל לידה:\n${BIRTH_BASKET_CALC_URL}`;
}

function buildDefaults(): QuickButton[] {
  const out: QuickButton[] = [];

  // Price lists as one designed picture each: the ids come from the price-list images module (seven today).
  PRICE_LIST_IMAGE_IDS.forEach((id, i) =>
    out.push({
      id: `price-${id}`,
      label: priceListImageLabel(id),
      kind: "image",
      group: "prices",
      enabled: true,
      order: (i + 1) * 10,
      builtin: true,
      media: { type: "site", path: priceListImagePath(id) },
      ...(priceListCaption(id) ? { caption: priceListCaption(id) } : {}),
    }),
  );

  // Photos: up to ten of the category per press.
  (["newborn", "lifestyle", "halaka", "smash", "outdoor", "studio"] as PhotoTopic[]).forEach((topic, i) =>
    out.push({ id: `photos-${topic}`, label: `תמונות ${SHORT[topic]}`, kind: "photos", group: "photos", enabled: true, order: (i + 1) * 10, builtin: true, topic }),
  );
  // Inspiration: a mix of every category (always there, it needs no files of its own).
  out.push({ id: "photos-inspiration", label: "תמונות השראה", kind: "photos", group: "photos", enabled: true, order: 70, builtin: true, topic: INSPIRATION_TOPIC });

  // Videos (the files are shipped with the site in public/whatsapp-videos/).
  out.push(video("video-lifestyle", "סרטון לייף סטייל", "lifestyle.mp4", 10));
  out.push(video("video-lifestyle-rental", "סרטון לייף סטייל השכרה", "lifestyle-rental.mp4", 20));
  if (STUDIO_VIDEO_FILE) out.push(video("video-studio", "סרטון סטודיו", STUDIO_VIDEO_FILE, 30));

  // Links to the two sites, with one short neutral sentence.
  out.push({
    id: "link-studio",
    label: "אתר הסטודיו",
    kind: "link",
    group: "links",
    enabled: true,
    order: 10,
    builtin: true,
    url: STUDIO_SITE_URL,
    text: "הנה האתר של הסטודיו:",
  });
  out.push({
    id: "link-photographer",
    label: "אתר הצלמת",
    kind: "link",
    group: "links",
    enabled: true,
    order: 20,
    builtin: true,
    url: PHOTOGRAPHER_SITE_URL,
    text: "הנה האתר של מיכל סיבוני, עם הגלריות והעבודות:",
  });

  return out;
}

export const QUICK_BUTTON_DEFAULTS: QuickButton[] = buildDefaults();

/** What the validation of a saved button needs to know about this site. */
export const QUICK_VALIDATE_OPTIONS = { topics: QUICK_TOPIC_IDS } as const;

// ---- ready-made pictures to pick from in the editor --------------------------------------------------------------------

/** The designed price-list pictures, so a button of one picture can be pointed at another price list in one tap. */
export const QUICK_IMAGE_PRESETS: Array<{ id: string; label: string; path: string }> = PRICE_LIST_IMAGE_IDS.map((id) => ({
  id,
  label: priceListImageLabel(id),
  path: priceListImagePath(id),
}));
