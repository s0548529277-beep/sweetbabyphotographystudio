import { describe, expect, test } from "bun:test";
import { OUTDOOR_EXTRA_PHOTO, OUTDOOR_HERO_PHOTO } from "./email-draft-design";
import { DEFAULT_STRIPS, PHOTO_TOPICS, resolvePhotoSets, sanitizePhotoSets } from "./price-list-photos";

const legacy = { newborn: ["https://x.test/n1.jpg", "https://x.test/n2.jpg", "https://x.test/n3.jpg", "https://x.test/n4.jpg", "https://x.test/n5.jpg"], family: ["https://x.test/f1.jpg", "https://x.test/f2.jpg", "https://x.test/f3.jpg", "https://x.test/f4.jpg"] };

describe("sanitizePhotoSets", () => {
  test("keeps https and site-relative addresses, drops the rest, max 4 per strip and 3 per card row", () => {
    const s = sanitizePhotoSets({
      strips: { smash: ["https://a.test/1.jpg", "javascript:alert(1)", "/email/x.jpg", 5, "http://insecure.test/a.jpg", "https://a.test/2.jpg", "https://a.test/3.jpg", "https://a.test/4.jpg"], bogus: ["https://a.test/z.jpg"] },
      cards: { lifestyle: ["https://c.test/1.jpg", "https://c.test/2.jpg", "https://c.test/3.jpg", "https://c.test/4.jpg"] },
    });
    expect(s.strips.smash).toEqual(["https://a.test/1.jpg", "/email/x.jpg", "https://a.test/2.jpg", "https://a.test/3.jpg"]);
    expect((s.strips as Record<string, unknown>).bogus).toBeUndefined();
    expect(s.cards.lifestyle).toHaveLength(3);
    expect(sanitizePhotoSets(null)).toEqual({ strips: {}, cards: {} });
  });
});

describe("resolvePhotoSets", () => {
  test("without a saved setting: babies from the sample photos, outdoor = family samples + the stream photo, the rest from the site", () => {
    const r = resolvePhotoSets(null, legacy);
    expect(r.strips.newborn).toEqual(legacy.newborn.slice(0, 4));
    expect(r.strips.outdoor).toEqual(legacy.family); // four own photos need no stand-in
    expect(r.strips.halaka).toEqual(DEFAULT_STRIPS.halaka); // halaka has its own photos from the start
    expect(r.strips.smash).toEqual(DEFAULT_STRIPS.smash);
    expect(r.strips.lifestyle).toEqual(DEFAULT_STRIPS.lifestyle);
    expect(r.strips.studio).toEqual(DEFAULT_STRIPS.studio);
    expect(r.lifestyleCards).toEqual(DEFAULT_STRIPS.lifestyle.slice(0, 3));
    expect(r.outdoorHero).toBeNull();
  });

  test("a saved strip beats the default; four saved outdoor photos need no stand-in", () => {
    const saved = sanitizePhotoSets({
      strips: { halaka: ["https://h.test/1.jpg"], outdoor: ["a", "b", "c", "d"].map((n) => `https://o.test/${n}.jpg`) },
      cards: { lifestyle: ["https://c.test/1.jpg", "https://c.test/2.jpg", "https://c.test/3.jpg"] },
    });
    const r = resolvePhotoSets(saved, legacy);
    expect(r.strips.halaka).toEqual(["https://h.test/1.jpg"]);
    expect(r.strips.outdoor).toHaveLength(4);
    expect(r.strips.outdoor).not.toContain(OUTDOOR_HERO_PHOTO);
    expect(r.lifestyleCards).toEqual(["https://c.test/1.jpg", "https://c.test/2.jpg", "https://c.test/3.jpg"]);
  });

  test("one or two own outdoor photos are completed to four; the stream photo is never shown twice", () => {
    const r = resolvePhotoSets(null, { newborn: [], family: ["https://x.test/f1.jpg", OUTDOOR_HERO_PHOTO] });
    expect(r.strips.outdoor).toEqual(["https://x.test/f1.jpg", OUTDOOR_HERO_PHOTO, OUTDOOR_EXTRA_PHOTO]);
    const two = resolvePhotoSets(null, { newborn: [], family: ["https://x.test/f1.jpg", "https://x.test/f2.jpg"] });
    expect(two.strips.outdoor).toEqual(["https://x.test/f1.jpg", "https://x.test/f2.jpg", OUTDOOR_HERO_PHOTO, OUTDOOR_EXTRA_PHOTO]);
  });

  test("no outdoor photo anywhere: an empty strip and the hero photo", () => {
    const r = resolvePhotoSets(null, { newborn: [], family: [] });
    expect(r.strips.outdoor).toEqual([]);
    expect(r.outdoorHero).toBe(OUTDOOR_HERO_PHOTO);
  });

  test("every topic of the admin page has a strip in the result, and the absolutizer is applied to every address", () => {
    const r = resolvePhotoSets(null, legacy, (x) => `${x}?v=1`);
    for (const t of PHOTO_TOPICS) expect(r.strips[t.id].length).toBeGreaterThan(0);
    expect(r.strips.newborn[0]).toBe("https://x.test/n1.jpg?v=1");
  });
});
