import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_CATEGORIES,
  DEFAULT_CATALOG_LAYOUT,
  buildCatalogSections,
  catalogStats,
  categoryCounts,
  formatPrice,
  isPrintableItem,
  priceRangeText,
} from "./catalog-print";

const item = (sku: string, name: string, price: number, extra: Record<string, unknown> = {}) => ({ sku, name, price, img: `/catalog-images/${sku}.jpg`, alt: name, ...extra });
const cats = [
  { title: "Vintage", items: [item("140", "פנס ירוק וינטג׳", 15), item("141", "רדיו אדום", 20)] },
  { title: "כובעים - Hats", items: [item("162", "כובע קש", 5, { tags: ["חלאקה"] }), item("163", "תמונת השראה", 0, { hasHand: true })] },
  { title: "ריק", items: [item("1", "", 3), item("2", "   ", 3)] },
];

describe("printable catalog", () => {
  test("lifestyle (hasHand) photos and nameless items are not catalog items", () => {
    assert.equal(isPrintableItem(item("1", "כובע", 5)), true);
    assert.equal(isPrintableItem(item("2", "כובע", 5, { hasHand: true })), false);
    assert.equal(isPrintableItem(item("3", "  ", 5)), false);
  });

  test("category counts follow the catalog order and leave out empty categories", () => {
    assert.deepEqual(categoryCounts(cats), [
      { title: "Vintage", count: 2 },
      { title: "כובעים - Hats", count: 1 },
    ]);
  });

  test("all categories: sections keep the category and item order", () => {
    const s = buildCatalogSections(cats, { category: ALL_CATEGORIES, query: "" });
    assert.deepEqual(s.map((x) => x.title), ["Vintage", "כובעים - Hats"]);
    assert.deepEqual(s[0].items.map((i) => i.sku), ["140", "141"]);
    assert.deepEqual(s[1].items.map((i) => i.sku), ["162"]);
  });

  test("one category only", () => {
    const s = buildCatalogSections(cats, { category: "Vintage", query: "" });
    assert.equal(s.length, 1);
    assert.equal(s[0].title, "Vintage");
    assert.deepEqual(buildCatalogSections(cats, { category: "לא קיימת", query: "" }), []);
  });

  test("search by name, by SKU and by tag, narrowed by the chosen category", () => {
    assert.deepEqual(buildCatalogSections(cats, { category: ALL_CATEGORIES, query: "פנס" }).map((s) => s.items.map((i) => i.sku)), [["140"]]);
    assert.deepEqual(buildCatalogSections(cats, { category: ALL_CATEGORIES, query: "162" }).map((s) => s.items.map((i) => i.sku)), [["162"]]);
    assert.deepEqual(buildCatalogSections(cats, { category: ALL_CATEGORIES, query: "חלאקה" }).map((s) => s.items.map((i) => i.sku)), [["162"]]);
    assert.deepEqual(buildCatalogSections(cats, { category: "Vintage", query: "כובע" }), []);
    assert.deepEqual(buildCatalogSections(cats, { category: ALL_CATEGORIES, query: "zzzz" }), []);
  });

  test("stats: items, categories and the price range (a missing price is ignored)", () => {
    const stats = catalogStats(buildCatalogSections(cats, { category: ALL_CATEGORIES, query: "" }));
    assert.deepEqual(stats, { items: 3, categories: 2, minPrice: 5, maxPrice: 20 });
    assert.equal(priceRangeText(stats), "מחירים מ־₪5 עד ₪20");
    assert.equal(priceRangeText({ items: 1, categories: 1, minPrice: 7, maxPrice: 7 }), "מחיר ₪7");
    assert.equal(priceRangeText(catalogStats([])), "");
    assert.deepEqual(catalogStats([]), { items: 0, categories: 0, minPrice: null, maxPrice: null });
  });

  test("prices print as shekels, a missing price as a dash", () => {
    assert.equal(formatPrice(15), "₪15");
    assert.equal(formatPrice("30"), "₪30");
    assert.equal(formatPrice(12.5), "₪12.5");
    assert.equal(formatPrice(12.25), "₪12.25");
    assert.equal(formatPrice(0), "—");
    assert.equal(formatPrice(null), "—");
    assert.equal(formatPrice("abc"), "—");
  });

  test("the default layout is a clean A4 page with photos and prices", () => {
    assert.equal(DEFAULT_CATALOG_LAYOUT.showPhotos, true);
    assert.ok([2, 3, 4].includes(DEFAULT_CATALOG_LAYOUT.columns));
    assert.ok(DEFAULT_CATALOG_LAYOUT.title.length > 0);
  });
});
