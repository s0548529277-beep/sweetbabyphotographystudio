// The design pieces of a prepared draft, decided in ONE place for both kinds of drafts the assistant makes:
//  - the REPLY draft ("מענה") to a new inquiry, and
//  - the NUDGE draft ("נדנוד") to a client who got an answer and went quiet.
// Owner request 2026-12-15: "גם טיוטה מענה וגם טיוטה נדנוד" in the improved designed style (the style of the one-click
// price-list mails): four photos of the topic on top, arched price cards with a photo in EVERY package, and the right buttons
// (works, the birth-basket registration form). Each topic has its own photo set (price-list-photos.ts, edited in /admin/email-photos).
//
// Pure module (no I/O): the caller loads the photo sets and passes them in, so this is easy to test.
import { BIRTH_BASKET_CALC_URL } from "./birth-basket-calculator";
import { BIRTH_BASKET_FORM_URL, OUTDOOR_HERO_PHOTO, type DraftBrand, type PriceList } from "./email-draft-design";
import type { PhotoTopic } from "./price-list-photos";

export const CTA_URLS: Record<string, string> = {
  gallery: "https://michalsiboni.co.il",
  photography: "https://sweetbabyphoto.shop/studio-photography",
  studio: "https://sweetbabyphoto.shop/studio-rental",
  booking: "https://sweetbabyphoto.shop/booking",
  props: "https://sweetbabyphoto.shop/rental-catalog",
  collage: "https://sweetbabyphoto.shop/collage-maker",
  basket_form: BIRTH_BASKET_FORM_URL,
  basket_calc: BIRTH_BASKET_CALC_URL,
};

export const CTA_LABELS: Record<string, string> = {
  gallery: "לגלריה של מיכל",
  photography: "לפרטים על הצילומים",
  studio: "להשכרת הסטודיו",
  booking: "לבחירת מועד",
  props: "לקטלוג האביזרים",
  collage: "ליוצר הקולאז׳ים",
  basket_form: "לטופס הרשמה לסל לידה",
  basket_calc: "למחשבון סל לידה",
};

export type DraftLookInput = {
  brand: DraftBrand;
  topic?: string | null;
  priceList?: PriceList | null;
  /** What the model chose for the photo strip; a known topic (smash, lifestyle, halaka, newborn) picks its own set anyway. */
  photos?: "newborn" | "family" | "none" | null;
  bigPhotos?: boolean;
  /** The button the model chose (a key of CTA_URLS) or null. */
  cta?: string | null;
  /** Collage button only while the collage option is on. */
  collagesOn?: boolean;
  /** Most photos in the strip (the reply draft shows 4, the shorter nudge 3). */
  maxPhotos?: number;
};

export type DraftLookSets = {
  /** The strip of every topic, resolved (saved photos or the defaults), at most four each. */
  strips: Record<PhotoTopic, string[]>;
  /** Photos of the arched price cards, three each, in the order of the packages. */
  cardPhotos: { newborn: string[]; outdoor: string[]; lifestyle: string[] };
};

export type DraftLook = {
  priceList: PriceList;
  photos: string[];
  bigPhotos: boolean;
  cardPhotos: { newborn: string[]; outdoor: string[]; lifestyle: string[] };
  heroPhoto: string | null;
  cta: { label: string; url: string } | null;
  extraCtas: Array<{ label: string; url: string }>;
  /** Birth-basket mails close with a box holding Shulamit's and Michal's phone numbers (owner, 2026-12-17). */
  contactBox: boolean;
};

const button = (key: string) => ({ label: CTA_LABELS[key], url: CTA_URLS[key] });

/** Which photo set goes above a draft: the topic's own set; otherwise what the model chose; "none" = no strip. */
export function photoTopicForDraft(topic: string | null | undefined, photos: DraftLookInput["photos"]): PhotoTopic | null {
  if (topic === "newborn" || topic === "birth_basket") return photos === "none" ? null : "newborn";
  if (photos === "none") return null;
  if (topic === "smash") return "smash";
  if (topic === "lifestyle") return "lifestyle";
  if (topic === "upsherin") return "halaka";
  if (photos === "newborn") return "newborn";
  if (photos === "family" || topic === "family" || topic === "outdoor") return "outdoor";
  return null;
}

export function buildDraftLook(a: DraftLookInput, sets: DraftLookSets): DraftLook {
  const photographer = a.brand === "photographer";
  // A lifestyle inquiry gets the lifestyle list even if the model said "outdoor".
  let priceList: PriceList = photographer && a.priceList ? a.priceList : "none";
  if (photographer && a.topic === "lifestyle" && (priceList === "outdoor" || priceList === "both")) priceList = "lifestyle";
  const hasList = priceList !== "none";
  const baby = a.topic === "newborn" || a.topic === "birth_basket";

  let topic = photographer ? photoTopicForDraft(a.topic, a.photos) : null;
  // A price list always opens with a strip: the family / outdoor photos when nothing else fits.
  if (photographer && !topic && hasList && !baby) topic = priceList === "lifestyle" ? "lifestyle" : priceList === "newborn" ? "newborn" : "outdoor";
  const set = topic ? sets.strips[topic] : [];
  const photos = a.bigPhotos ? set : set.slice(0, a.maxPhotos ?? 4);

  // Only when no outdoor / halaka photo is known at all: one wide photo of a child in a stream stands in for the strip.
  const heroPhoto = photographer && !photos.length && (topic === "outdoor" || topic === "halaka") ? OUTDOOR_HERO_PHOTO : null;

  // Buttons. The model's choice wins; a birth-basket inquiry always gets the registration form; a price list always gets the works.
  const chosen = a.cta && CTA_URLS[a.cta] && (a.cta !== "collage" || a.collagesOn) ? a.cta : null;
  let cta: { label: string; url: string } | null = null;
  const extraCtas: Array<{ label: string; url: string }> = [];
  if (photographer && a.topic === "birth_basket") {
    cta = button("basket_form");
    extraCtas.push(button("basket_calc"));
    if (chosen !== "basket_form") extraCtas.push(button("gallery"));
  } else if (chosen) {
    cta = button(chosen);
  } else if (photographer && hasList) {
    cta = button("gallery");
  }

  return {
    priceList,
    photos,
    bigPhotos: !!a.bigPhotos,
    cardPhotos: sets.cardPhotos,
    heroPhoto,
    cta,
    extraCtas,
    contactBox: photographer && a.topic === "birth_basket",
  };
}
