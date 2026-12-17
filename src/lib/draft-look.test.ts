import { describe, expect, test } from "bun:test";
import { buildDraftLook, photoTopicForDraft, CTA_URLS, type DraftLookSets } from "./draft-look";
import { BIRTH_BASKET_FORM_URL, OUTDOOR_HERO_PHOTO, buildDraftHtml, buildDraftText } from "./email-draft-design";

const u = (n: string) => `https://x.test/${n}.jpg`;
const sets: DraftLookSets = {
  strips: {
    newborn: ["n1", "n2", "n3", "n4"].map(u),
    outdoor: [u("o1"), u("o2"), u("o3"), OUTDOOR_HERO_PHOTO],
    halaka: ["h1", "h2", "h3", "h4"].map(u),
    smash: ["s1", "s2", "s3", "s4"].map(u),
    lifestyle: ["l1", "l2", "l3", "l4"].map(u),
    studio: ["t1", "t2", "t3", "t4"].map(u),
  },
  cardPhotos: { newborn: ["cn1", "cn2", "cn3"].map(u), outdoor: ["co1", "co2", "co3"].map(u), lifestyle: ["cl1", "cl2", "cl3"].map(u) },
};

describe("photoTopicForDraft", () => {
  test("every topic picks its own set", () => {
    expect(photoTopicForDraft("newborn", "family")).toBe("newborn"); // a baby topic never gets the older-children set
    expect(photoTopicForDraft("birth_basket", null)).toBe("newborn");
    expect(photoTopicForDraft("upsherin", "family")).toBe("halaka");
    expect(photoTopicForDraft("smash", "family")).toBe("smash");
    expect(photoTopicForDraft("lifestyle", "family")).toBe("lifestyle");
    expect(photoTopicForDraft("family", "family")).toBe("outdoor");
    expect(photoTopicForDraft("outdoor", null)).toBe("outdoor");
    expect(photoTopicForDraft("smash", "none")).toBeNull();
    expect(photoTopicForDraft("other", null)).toBeNull();
  });
});

describe("buildDraftLook (reply and nudge drafts)", () => {
  test("a newborn price-list reply gets baby photos, cards with photos and the works button", () => {
    const l = buildDraftLook({ brand: "photographer", topic: "newborn", priceList: "newborn", photos: "family" }, sets);
    expect(l.priceList).toBe("newborn");
    expect(l.photos).toEqual(sets.strips.newborn);
    expect(l.cardPhotos.newborn).toHaveLength(3);
    expect(l.heroPhoto).toBeNull();
    expect(l.cta?.url).toBe(CTA_URLS.gallery); // a price list always gets the works button
  });

  test("halaka, smash cake and lifestyle drafts open with their own four photos", () => {
    expect(buildDraftLook({ brand: "photographer", topic: "upsherin", priceList: "outdoor", photos: "family" }, sets).photos).toEqual(sets.strips.halaka);
    expect(buildDraftLook({ brand: "photographer", topic: "smash", priceList: "outdoor", photos: "family" }, sets).photos).toEqual(sets.strips.smash);
    const life = buildDraftLook({ brand: "photographer", topic: "lifestyle", priceList: "outdoor", photos: "family" }, sets);
    expect(life.photos).toEqual(sets.strips.lifestyle);
    expect(life.priceList).toBe("lifestyle"); // a lifestyle inquiry gets the lifestyle list even if the model said "outdoor"
    expect(life.cardPhotos.lifestyle).toHaveLength(3);
  });

  test("a price list the model gave no photos for still opens with a strip", () => {
    const l = buildDraftLook({ brand: "photographer", topic: "outdoor", priceList: "outdoor", photos: "none" }, sets);
    expect(l.photos).toEqual(sets.strips.outdoor);
    expect(l.heroPhoto).toBeNull();
    // no outdoor photo known at all: the single wide hero photo stands in
    const empty = buildDraftLook({ brand: "photographer", topic: "outdoor", priceList: "outdoor", photos: "none" }, { ...sets, strips: { ...sets.strips, outdoor: [] } });
    expect(empty.photos).toEqual([]);
    expect(empty.heroPhoto).toBe(OUTDOOR_HERO_PHOTO);
  });

  test("a birth-basket reply gets the registration form first, then the calculator, then the works, and no price list", () => {
    const l = buildDraftLook({ brand: "photographer", topic: "birth_basket", priceList: "none", photos: "newborn", cta: "gallery" }, sets);
    expect(l.cta?.url).toBe(BIRTH_BASKET_FORM_URL);
    expect(l.extraCtas.map((c) => c.url)).toEqual([CTA_URLS.basket_calc, CTA_URLS.gallery]);
    expect(CTA_URLS.basket_calc).toBe("https://sweetbabyphoto.shop/birth-basket-calculator");
    expect(l.priceList).toBe("none");
    expect(l.photos).toEqual(sets.strips.newborn);
  });

  test("the nudge shows at most 3 photos and the model's button wins", () => {
    const l = buildDraftLook({ brand: "photographer", topic: "newborn", priceList: "newborn", photos: "newborn", maxPhotos: 3, cta: "photography" }, sets);
    expect(l.photos).toHaveLength(3);
    expect(l.cta?.url).toBe(CTA_URLS.photography);
  });

  test("studio and personal drafts never get a price list, photos or a hero", () => {
    for (const brand of ["studio", "general"] as const) {
      const l = buildDraftLook({ brand, topic: "studio", priceList: "outdoor", photos: "newborn" }, sets);
      expect(l.priceList).toBe("none");
      expect(l.photos).toEqual([]);
      expect(l.heroPhoto).toBeNull();
      expect(l.cta).toBeNull();
    }
  });

  test("the collage button is dropped while the collage option is off", () => {
    expect(buildDraftLook({ brand: "studio", cta: "collage", collagesOn: false }, sets).cta).toBeNull();
    expect(buildDraftLook({ brand: "studio", cta: "collage", collagesOn: true }, sets).cta?.url).toBe(CTA_URLS.collage);
  });

  test("the rendered draft carries the strip, a photo in every package and the buttons (reply and nudge alike)", () => {
    for (const topic of ["newborn", "lifestyle"] as const) {
      const l = buildDraftLook({ brand: "photographer", topic, priceList: topic === "newborn" ? "newborn" : "lifestyle", photos: "family" }, sets);
      const html = buildDraftHtml({
        brand: "photographer",
        body: "היי, מצרפת שוב את המחירון",
        priceList: l.priceList,
        photos: l.photos,
        cardPhotos: l.cardPhotos,
        cta: l.cta,
        extraCtas: l.extraCtas,
      });
      for (const p of l.photos) expect(html).toContain(p);
      const cards = topic === "newborn" ? sets.cardPhotos.newborn : sets.cardPhotos.lifestyle;
      for (const p of cards) expect(html).toContain(p);
      expect(html).toContain("לגלריה של מיכל");
      expect(html).not.toContain("&gt;");
    }
  });
});

describe("birth-basket drafts close with the phone numbers of Shulamit and Michal (owner, 2026-12-17)", () => {
  const basket = buildDraftLook({ brand: "photographer", topic: "birth_basket", priceList: "none", photos: "newborn" }, sets);

  test("only a photographer's birth-basket draft gets the contact box", () => {
    expect(basket.contactBox).toBe(true);
    expect(buildDraftLook({ brand: "photographer", topic: "newborn", priceList: "newborn", photos: "newborn" }, sets).contactBox).toBe(false);
    expect(buildDraftLook({ brand: "studio", topic: "birth_basket", priceList: "none" }, sets).contactBox).toBe(false);
  });

  test("the box is RTL, sits below the buttons, above the signature, and the text twin has the numbers too", () => {
    const html = buildDraftHtml({ brand: "photographer", body: "היי, מזל טוב!", cta: basket.cta, extraCtas: basket.extraCtas, contactBox: basket.contactBox });
    expect(html).toContain("לשאלות ולתיאום");
    expect(html).toContain("052-712-6888");
    expect(html).toContain("tel:0527126888");
    expect(html).toContain("053-418-1051");
    const box = html.indexOf("לשאלות ולתיאום");
    expect(box).toBeGreaterThan(html.indexOf("לטופס הרשמה לסל לידה"));
    expect(box).toBeLessThan(html.indexOf("michal-signature.gif"));
    expect(html).toContain('<div dir="rtl" style="margin:18px 0 4px');
    expect(html.indexOf('<div dir="rtl" style="margin:18px 0 4px')).toBeLessThan(box);
    const text = buildDraftText({ brand: "photographer", body: "היי", cta: basket.cta, extraCtas: basket.extraCtas, contactBox: true });
    expect(text).toContain("שולמית בן נאים, יועצת שינה: 052-712-6888");
    expect(text.indexOf("052-712-6888")).toBeLessThan(text.indexOf("--"));
  });

  test("without the flag no number of Shulamit appears", () => {
    expect(buildDraftHtml({ brand: "photographer", body: "היי" })).not.toContain("052-712-6888");
    expect(buildDraftText({ brand: "photographer", body: "היי" })).not.toContain("052-712-6888");
  });
});
