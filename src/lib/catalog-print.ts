// Pure logic of the printable props catalog (/admin/catalog): which items go on the page, grouped by category,
// the totals shown above the page, and the price text. No DOM, so it is unit-tested (catalog-print.test.ts).
import type { CatalogCategory, CatalogItem } from "./catalog";
import { makeHebrewMatcher } from "./hebrew-search";

export const ALL_CATEGORIES = "all";

export type CatalogFilter = {
  /** a category title, or ALL_CATEGORIES */
  category: string;
  /** free text, matched like the site's own search (name, description, category, tags, SKU) */
  query: string;
};

export type CatalogSection = { title: string; items: CatalogItem[] };

/**
 * Items that belong in a rental catalog: a name is required, and the "hasHand" inspiration photos are never rentable items
 * (the public catalog hides them too).
 */
export function isPrintableItem(it: CatalogItem): boolean {
  return !it.hasHand && !!it.name?.trim();
}

/** Categories with the number of printable items in each, in the catalog's own order. Empty categories are left out. */
export function categoryCounts(categories: CatalogCategory[]): { title: string; count: number }[] {
  return categories
    .map((c) => ({ title: c.title, count: c.items.filter(isPrintableItem).length }))
    .filter((c) => c.count > 0);
}

/** Sections for the page: the chosen category (or all), narrowed by the search text. Order inside a category is kept. */
export function buildCatalogSections(categories: CatalogCategory[], filter: CatalogFilter): CatalogSection[] {
  const q = filter.query.trim();
  const matches = makeHebrewMatcher(q);
  const out: CatalogSection[] = [];
  for (const c of categories) {
    if (filter.category !== ALL_CATEGORIES && c.title !== filter.category) continue;
    const items = c.items.filter((it) => {
      if (!isPrintableItem(it)) return false;
      if (!q) return true;
      if (String(it.sku).toLowerCase().includes(q.toLowerCase())) return true;
      return matches(`${it.name} ${it.description ?? ""} ${c.title} ${(it.tags ?? []).join(" ")}`);
    });
    if (items.length) out.push({ title: c.title, items });
  }
  return out;
}

export type CatalogStats = { items: number; categories: number; minPrice: number | null; maxPrice: number | null };

export function catalogStats(sections: CatalogSection[]): CatalogStats {
  const prices = sections.flatMap((s) => s.items.map((i) => Number(i.price))).filter((p) => Number.isFinite(p) && p > 0);
  return {
    items: sections.reduce((n, s) => n + s.items.length, 0),
    categories: sections.length,
    minPrice: prices.length ? Math.min(...prices) : null,
    maxPrice: prices.length ? Math.max(...prices) : null,
  };
}

/** "₪15", "₪12.5". A missing or zero price prints as a dash, never as ₪0. */
export function formatPrice(price: number | string | null | undefined): string {
  const n = Number(price);
  if (!Number.isFinite(n) || n <= 0) return "—";
  const text = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return `₪${text}`;
}

/** "מחירים מ־₪5 עד ₪45", or the single price when there is only one. Empty when no item has a price. */
export function priceRangeText(stats: CatalogStats): string {
  if (stats.minPrice == null || stats.maxPrice == null) return "";
  return stats.minPrice === stats.maxPrice ? `מחיר ${formatPrice(stats.minPrice)}` : `מחירים מ־${formatPrice(stats.minPrice)} עד ${formatPrice(stats.maxPrice)}`;
}

export type CatalogLayout = {
  title: string;
  subtitle: string;
  footer: string;
  columns: 2 | 3 | 4;
  showPhotos: boolean;
  showSku: boolean;
  showDescription: boolean;
  showMinOrder: boolean;
};

export const DEFAULT_CATALOG_LAYOUT: CatalogLayout = {
  title: "קטלוג אביזרים להשכרה",
  subtitle: "אביזרים לצילומי ניו בורן, משפחה וסמאש קייק",
  footer: "תלמוד ירושלמי 24, בית שמש · 054-8529277",
  columns: 3,
  showPhotos: true,
  showSku: true,
  showDescription: false,
  showMinOrder: true,
};
