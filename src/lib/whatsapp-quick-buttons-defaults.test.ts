// The STUDIO site's default ready-made WhatsApp buttons (whatsapp-quick-buttons-defaults.ts): the price-list pictures, the photo
// categories, the videos and the links. The pure rules are tested in whatsapp-quick-buttons.test.ts.
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { BIRTH_BASKET_CALC_URL } from "./birth-basket-calculator";
import { BIRTH_BASKET_FORM_URL } from "./email-draft-design";
import { PRICE_LIST_IMAGE_IDS, priceListImageLabel, priceListImagePath } from "./price-list-images";
import { PHOTO_TOPICS } from "./price-list-photos";
import {
  INSPIRATION_SOURCE_TOPICS,
  INSPIRATION_TOPIC,
  QUICK_BUTTON_DEFAULTS,
  QUICK_IMAGE_PRESETS,
  QUICK_TOPICS,
  QUICK_TOPIC_IDS,
  QUICK_VALIDATE_OPTIONS,
  TOPIC_PAGE_SOURCES,
  TOPIC_STATIC_PHOTOS,
  priceListCaption,
} from "./whatsapp-quick-buttons-defaults";
import {
  QUICK_LIMITS,
  addButton,
  compactForSave,
  groupsWithButtons,
  mergeWithDefaults,
  planQuickSend,
  validateButton,
  validateSavedList,
  type QuickButton,
} from "./whatsapp-quick-buttons";

const HEB = /[א-ת]/;

describe("the studio defaults", () => {
  const byId = new Map(QUICK_BUTTON_DEFAULTS.map((b) => [b.id, b]));

  test("every default is a valid button and a built-in", () => {
    for (const b of QUICK_BUTTON_DEFAULTS) {
      const r = validateButton(b, QUICK_VALIDATE_OPTIONS);
      expect(r.ok).toBe(true);
      expect(b.builtin).toBe(true);
      expect(b.label).toMatch(HEB);
    }
    expect(new Set(QUICK_BUTTON_DEFAULTS.map((b) => b.id)).size).toBe(QUICK_BUTTON_DEFAULTS.length);
  });
  test("one price-list picture per price list, from the price-list images module (no ids written here)", () => {
    const prices = QUICK_BUTTON_DEFAULTS.filter((b) => b.group === "prices");
    expect(prices).toHaveLength(PRICE_LIST_IMAGE_IDS.length);
    for (const id of PRICE_LIST_IMAGE_IDS) {
      const b = byId.get(`price-${id}`)!;
      expect(b.kind).toBe("image");
      expect(b.label).toBe(priceListImageLabel(id));
      expect(b.media).toEqual({ type: "site", path: priceListImagePath(id) });
      if (id !== "newborn_basket") expect(b.caption).toBeUndefined(); // the picture alone: no personal text with it
    }
    expect(QUICK_IMAGE_PRESETS.map((p) => p.id)).toEqual(PRICE_LIST_IMAGE_IDS);
  });
  test("the birth-basket picture carries only the registration form link and the calculator link", () => {
    const caption = byId.get("price-newborn_basket")!.caption!;
    expect(caption).toBe(priceListCaption("newborn_basket")!);
    expect(caption).toContain(BIRTH_BASKET_FORM_URL);
    expect(caption).toContain(BIRTH_BASKET_CALC_URL);
    // nothing else: no greeting, no amount, no other address
    const urls = caption.match(/https?:\/\/\S+/g) ?? [];
    expect(urls).toEqual([BIRTH_BASKET_FORM_URL, BIRTH_BASKET_CALC_URL]);
    expect(caption.replace(/https?:\/\/\S+/g, "")).not.toMatch(/\d|₪|שלום|היי|תודה|זיכוי|החזר/);
    expect(caption.length).toBeLessThanOrEqual(QUICK_LIMITS.caption);
    expect(priceListCaption("newborn")).toBeUndefined();
    // it is sent on the single image step
    const plan = planQuickSend(byId.get("price-newborn_basket")!);
    expect("steps" in plan && plan.steps).toEqual([{ type: "image", media: { type: "site", path: priceListImagePath("newborn_basket") }, caption }]);
    // the other six are sent with no caption at all
    for (const id of PRICE_LIST_IMAGE_IDS.filter((x) => x !== "newborn_basket")) {
      const p = planQuickSend(byId.get(`price-${id}`)!);
      expect("steps" in p && p.steps[0].caption).toBeUndefined();
    }
  });
  test("a photos button for each of the six categories, each ready to send ten", () => {
    for (const topic of ["newborn", "lifestyle", "halaka", "smash", "outdoor", "studio"]) {
      const b = byId.get(`photos-${topic}`)!;
      expect(b.kind).toBe("photos");
      expect(b.topic).toBe(topic);
      expect(QUICK_TOPIC_IDS).toContain(topic);
    }
    expect(QUICK_TOPICS.map((t) => t.id).slice(0, 6)).toEqual(["newborn", "lifestyle", "halaka", "smash", "outdoor", "studio"]);
    for (const p of PHOTO_TOPICS) expect(QUICK_TOPIC_IDS).toContain(p.id);
  });
  test("every category has a public source: a gallery page or files shipped with the site; shipped files exist", () => {
    // the inspiration mix has no source of its own: it is built from the six categories, each of which has one
    for (const t of QUICK_TOPIC_IDS.filter((x) => x !== INSPIRATION_TOPIC)) expect((TOPIC_PAGE_SOURCES[t]?.length ?? 0) + (TOPIC_STATIC_PHOTOS[t]?.length ?? 0)).toBeGreaterThan(0);
    for (const [topic, files] of Object.entries(TOPIC_STATIC_PHOTOS)) {
      for (const f of files) expect([topic, f, existsSync(new URL(`../../public${f}`, import.meta.url))]).toEqual([topic, f, true]);
      expect(new Set(files).size).toBe(files.length);
    }
    expect(TOPIC_STATIC_PHOTOS.lifestyle).toHaveLength(10);
    for (const pages of Object.values(TOPIC_PAGE_SOURCES)) for (const p of pages) expect(p).not.toMatch(/order|client|gallery-/i);
  });
  test("the three videos point at files that ship with the site, by full https address", () => {
    const videos = QUICK_BUTTON_DEFAULTS.filter((b) => b.kind === "video");
    expect(videos.map((b) => b.id).sort()).toEqual(["video-lifestyle", "video-lifestyle-rental", "video-studio"]);
    expect(byId.get("video-studio")!.media).toEqual({ type: "url", url: "https://sweetbabyphoto.shop/whatsapp-videos/studio.mp4" });
    expect(byId.get("video-lifestyle")!.media).toEqual({ type: "url", url: "https://sweetbabyphoto.shop/whatsapp-videos/lifestyle.mp4" });
    expect(byId.get("video-lifestyle-rental")!.media).toEqual({ type: "url", url: "https://sweetbabyphoto.shop/whatsapp-videos/lifestyle-rental.mp4" });
    for (const b of videos) {
      const file = (b.media as { url: string }).url.replace("https://sweetbabyphoto.shop", "");
      expect([file, existsSync(new URL(`../../public${file}`, import.meta.url))]).toEqual([file, true]);
    }
  });
  test("the inspiration button is always there: a mix of the public photos of the six categories, with no files of its own", () => {
    expect(byId.get("photos-inspiration")).toMatchObject({ kind: "photos", group: "photos", label: "תמונות השראה", topic: INSPIRATION_TOPIC, enabled: true, builtin: true, order: 70 });
    expect(QUICK_TOPIC_IDS).toContain(INSPIRATION_TOPIC);
    expect(TOPIC_STATIC_PHOTOS[INSPIRATION_TOPIC]).toBeUndefined();
    expect([...INSPIRATION_SOURCE_TOPICS]).toEqual(["newborn", "lifestyle", "halaka", "smash", "outdoor", "studio"]);
    for (const t of INSPIRATION_SOURCE_TOPICS) expect(QUICK_TOPIC_IDS).toContain(t);
  });
  test("the two site links are https with one short neutral sentence", () => {
    expect(byId.get("link-studio")).toMatchObject({ kind: "link", url: "https://sweetbabyphoto.shop" });
    expect(byId.get("link-photographer")).toMatchObject({ kind: "link", url: "https://michalsiboni.co.il" });
    for (const id of ["link-studio", "link-photographer"]) {
      const t = byId.get(id)!.text!;
      expect(t.length).toBeLessThan(80);
      expect(t).not.toMatch(/\d/); // no price, no code, no number
    }
  });
  test("nothing in the defaults quotes a price, a coupon code or a birth-basket amount", () => {
    for (const b of QUICK_BUTTON_DEFAULTS) {
      expect(`${b.text ?? ""} ${b.caption ?? ""}`).not.toMatch(/₪|\d{3,}|קופון|קוד/);
    }
  });
  test("defaults merge to themselves and survive a save and a read", () => {
    const merged = mergeWithDefaults([], QUICK_BUTTON_DEFAULTS, QUICK_VALIDATE_OPTIONS);
    expect(merged).toHaveLength(QUICK_BUTTON_DEFAULTS.length);
    const check = validateSavedList(compactForSave(merged, QUICK_BUTTON_DEFAULTS), QUICK_BUTTON_DEFAULTS, QUICK_VALIDATE_OPTIONS);
    expect(check.ok).toBe(true);
    if (check.ok) expect(check.buttons).toEqual(merged);
    // the groups of the default list, in order
    expect(groupsWithButtons(merged).map((g) => g.id)).toEqual(["prices", "photos", "videos", "links"]);
  });
  test("a button she added with her own upload keeps working next to the defaults", () => {
    const merged = mergeWithDefaults([], QUICK_BUTTON_DEFAULTS, QUICK_VALIDATE_OPTIONS);
    const mine: QuickButton = { id: "custom-vid1", label: "סרטון סטודיו", kind: "video", group: "videos", enabled: true, order: 0, media: { type: "storage", path: "whatsapp-quick/abc.mp4", name: "studio.mp4", size: 5_000_000 } };
    const list = addButton(merged, mine);
    const check = validateSavedList(compactForSave(list, QUICK_BUTTON_DEFAULTS), QUICK_BUTTON_DEFAULTS, QUICK_VALIDATE_OPTIONS);
    expect(check.ok).toBe(true);
    if (check.ok) expect(check.buttons.find((b) => b.id === "custom-vid1")?.builtin).toBe(false);
  });
});
