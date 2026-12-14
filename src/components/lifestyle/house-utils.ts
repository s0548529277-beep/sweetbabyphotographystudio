// Small pure helpers of the public lifestyle-house page (/lifestyle-home).
import type { LifestyleCorner, LifestyleHomeConfig, LifestylePricing } from "@/lib/lifestyle-home";
import { studioCost, houseCost } from "@/lib/lifestyle-home";

export const SITE_URL = "https://sweetbabyphoto.shop";

/** Colour scope of the page (the photographer site's tokens + the studio's forest green), set inline on the page wrapper. */
export const HOUSE_VARS = {
  "--h-cream": "#f5efe8",
  "--h-sand": "#ede0d6",
  "--h-ink": "#3e3029",
  "--h-clay": "#9c6f5e",
  "--h-forest": "#2d3d2b",
  "--h-sage": "#a8c4a2",
  "--h-line": "#dccdbf",
  "--h-wash": "#e9dfd3",
} as const;

/** "/lifestyle/photos/x.jpg" has a 640px twin in "/lifestyle/thumbs/"; any other address (an upload) is used as is. */
export function thumbOf(url: string): string {
  return url.startsWith("/lifestyle/photos/") ? url.replace("/lifestyle/photos/", "/lifestyle/thumbs/") : url;
}

export function absoluteUrl(url: string): string {
  return url.startsWith("/") ? `${SITE_URL}${url}` : url;
}

export function visibleCorners(config: LifestyleHomeConfig): LifestyleCorner[] {
  return config.corners.filter((c) => c.visible);
}

/** The two photos of the hero: the cover of the first corner that has photos, and the cover of the next one (else the gallery). */
export function heroPhotos(config: LifestyleHomeConfig): string[] {
  const covers = visibleCorners(config)
    .map((c) => c.photos[0])
    .filter((p): p is string => !!p);
  const pool = [...covers, ...config.gallery];
  return pool.slice(0, 2);
}

export function fmtShekel(n: number): string {
  return `₪${Math.round(n).toLocaleString("he-IL")}`;
}

/** 1 -> "½", 2 -> "1", 3 -> "1½", 4 -> "2" : the time label printed inside a ruler block. */
export function rulerLabel(halfHours: number): string {
  const whole = Math.floor(halfHours / 2);
  const half = halfHours % 2 === 1;
  if (half) return whole === 0 ? "½" : `${whole}½`;
  return String(whole);
}

/** The price each ruler block adds (house: first block, then each extra; studio: pro rata of the studio rates). */
export function houseBlockPrice(index: number, p: LifestylePricing): number {
  return houseCost(index + 1, p) - houseCost(index, p);
}
export function studioBlockPrice(index: number, p: LifestylePricing): number {
  // with a combo price every half hour of the stay costs half of the hourly combo price
  if (p.comboHour > 0) return Math.round(p.comboHour / 2);
  return studioCost(index + 1, p) - studioCost(index, p);
}

export function cornerAnchor(id: string): string {
  return `corner-${id}`;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** Shortens text for a meta description. */
export function snippet(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}
