// The HTML the WhatsApp price-list pictures are drawn from: right-to-left, 1080 px, prices from the shared constants, no personal
// text, no buttons, no remote files, and never an amount for the birth basket.
import { describe, expect, test } from "bun:test";
import { LIFESTYLE, NEWBORN, OUTDOOR } from "./email-draft-design";
import { PRICE_LIST_IMAGE_WIDTH, buildPriceListImageHtml } from "./price-list-image-html";
import { priceListImagePhotos } from "./price-list-image-photos";
import { OUTDOOR_LIKE_HEADINGS, PRICE_LIST_TEMPLATE_IDS } from "./price-list-templates";

const textOf = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&#8362;/g, "₪").replace(/&amp;/g, "&");
const PRICE_RE = /\d[\d,]*\s?₪|₪\s?\d/;

describe("price-list picture html", () => {
  test("every picture is a right-to-left page of the fixed width with the wordmark, the phone and the site", () => {
    for (const id of PRICE_LIST_TEMPLATE_IDS) {
      const html = buildPriceListImageHtml(id);
      expect(html).toContain('dir="rtl"');
      expect(html).toContain(`width:${PRICE_LIST_IMAGE_WIDTH}px`);
      expect(html).toContain("/email/michal-wordmark.png");
      expect(html).toContain("053-418-1051");
      expect(html).toContain("michalsiboni.co.il");
      expect(html).toContain("צילומי ניו בורן ומשפחה");
    }
  });

  test("four photos on top; the price lists have three arched cards with a photo each", () => {
    for (const id of PRICE_LIST_TEMPLATE_IDS) {
      const html = buildPriceListImageHtml(id);
      const { strip, cards } = priceListImagePhotos(id);
      expect(strip.length).toBe(4);
      for (const p of strip) expect(html).toContain(`src="${p}"`);
      for (const p of cards) expect(html).toContain(`src="${p}"`);
      if (id !== "newborn_basket") expect((html.match(/class="pc[ "]/g) ?? []).length).toBe(3);
    }
  });

  test("prices, names and lines come from the shared constants; the featured card is marked", () => {
    const lists = { newborn: NEWBORN, outdoor: OUTDOOR, halaka: OUTDOOR, smash: OUTDOOR, studio: OUTDOOR, lifestyle: LIFESTYLE } as const;
    for (const [id, list] of Object.entries(lists)) {
      const text = textOf(buildPriceListImageHtml(id as keyof typeof lists));
      for (const p of list.pkgs) {
        expect(text).toContain(p.name);
        expect(text).toContain(p.price.replace(/[₪\s]/g, ""));
        for (const l of p.lines) expect(text).toContain(l);
      }
      expect((buildPriceListImageHtml(id as keyof typeof lists).match(/class="pc f"/g) ?? []).length).toBe(1);
    }
    expect(textOf(buildPriceListImageHtml("newborn"))).toContain("1,300");
  });

  test("halaka / smash / studio carry their own heading and the outdoor price list", () => {
    for (const id of ["halaka", "smash", "studio"] as const) {
      const html = buildPriceListImageHtml(id);
      expect(html).toContain(OUTDOOR_LIKE_HEADINGS[id].title);
      expect(html).not.toContain(OUTDOOR.title);
      expect(textOf(html)).toContain("1,750");
    }
    expect(buildPriceListImageHtml("outdoor")).toContain(OUTDOOR.title);
  });

  test("no personal text, no buttons, no links and no remote file", () => {
    for (const id of PRICE_LIST_TEMPLATE_IDS) {
      const html = buildPriceListImageHtml(id);
      const t = textOf(html);
      expect(t).not.toMatch(/היי|תודה שפנית|מזל טוב|כיף לשמוע|אבדוק לך|ספרי לי|\?/);
      expect(html).not.toMatch(/<a[\s>]|<button/);
      expect(html).not.toMatch(/https?:\/\//);
      expect(html).not.toContain("[[");
    }
  });

  test("the birth-basket picture explains the process and the package and never shows an amount", () => {
    const html = buildPriceListImageHtml("newborn_basket");
    const t = textOf(html);
    expect(t).not.toMatch(PRICE_RE);
    expect(t).toContain("איך זה עובד");
    expect(t).toContain("שולמית בן נאים");
    expect(t).toContain("סטים");
    expect(t).toContain("12");
    expect(t).toContain("תמונות מעובדות");
    expect(t).toContain("קולאז׳ מעוצב");
    expect(t).toContain("20/40");
    expect(t).toContain("קודם כול ממלאים את טופס ההרשמה");
    expect(t).not.toContain("4 סטים");
    expect(t).not.toContain("052-712-6888");
    expect(html).not.toContain('class="price"');
  });

  test("the photos and fonts are root-relative files, or prefixed with the given base", () => {
    const plain = buildPriceListImageHtml("newborn");
    expect(plain).toContain('src="/email/newborn-strip-1.jpg"');
    expect(plain).toContain('url("/fonts/TelAviv-BrutalistRegular.woff2")');
    const based = buildPriceListImageHtml("newborn", { base: "http://127.0.0.1:1234" });
    expect(based).toContain('src="http://127.0.0.1:1234/email/newborn-strip-1.jpg"');
    expect(based).toContain('url("http://127.0.0.1:1234/fonts/TelAviv-BrutalistRegular.woff2")');
  });
});
