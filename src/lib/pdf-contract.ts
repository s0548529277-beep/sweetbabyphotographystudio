import { hebrewDateInLetters } from "@/lib/hebrew-date";

/**
 * Quick-fill helpers of the PDF contract editor (`PdfContractEditor`, page /admin/outdoor-contract-text).
 * Copied from the photographer site (michalsiboni.co.il, `src/lib/contract-template.ts`), minus the
 * newborn wording, so both sites fill the same document the same way.
 */

/**
 * Quick-fill values. All strings (so they persist as one small JSON object).
 *   date      — "yyyy-mm-dd" from the date picker ("" = not chosen yet)
 *   travel    — "1" when the shoot is outside Beit Shemesh (adds travelFee)
 *   returning — "1" for a returning client (takes discountPct off the package price)
 */
export const PDF_CONTRACT_DEFAULT_FIELDS = {
  name: "",
  date: "",
  day: "",
  time: "10:00",
  pkg: "מיני",
  sets: "2",
  photos: "8 + קולאז׳",
  price: "970",
  extra: "40",
  deposit: "300",
  location: "", // outdoor shoots only
  duration: "", // outdoor shoots only
  travel: "",
  travelFee: "150",
  returning: "",
  discountPct: "10",
};

export type PdfContractFields = typeof PDF_CONTRACT_DEFAULT_FIELDS;

const WEEKDAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];

function parseIso(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Weekday name for the "ביום ___" line ("ראשון"), "" when the date is not valid. */
export function weekdayFromIso(iso: string): string {
  const d = parseIso(iso);
  return d ? WEEKDAYS[d.getDay()] : "";
}

function num(s: string): number {
  const n = parseFloat(String(s).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : NaN;
}

function money(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** Money part of the quick-fill: discount, travel and the total to pay. */
export function contractTotals(f: PdfContractFields) {
  const price = num(f.price);
  const pct = f.returning === "1" ? num(f.discountPct) : 0;
  const discount = Number.isFinite(price) && Number.isFinite(pct) ? Math.round((price * pct) / 100) : 0;
  const travel = f.travel === "1" && Number.isFinite(num(f.travelFee)) ? num(f.travelFee) : 0;
  const total = Number.isFinite(price) ? price - discount + travel : NaN;
  return { price, discount, travel, total };
}

/** Text shown in each data-f place of the document. */
export function contractDisplay(f: PdfContractFields): Record<string, string> {
  const t = contractTotals(f);
  const d = parseIso(f.date);
  const dd = d
    ? `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`
    : "";
  return {
    name: f.name,
    day: f.day || weekdayFromIso(f.date),
    date: dd,
    hdate: hebrewDateInLetters(f.date),
    time: f.time,
    pkg: f.pkg,
    sets: f.sets,
    photos: f.photos,
    price: f.price,
    extra: f.extra,
    deposit: f.deposit,
    location: f.location,
    duration: f.duration,
    travelFee: f.travelFee,
    discountPct: f.discountPct,
    discountAmt: Number.isFinite(t.price) ? money(t.discount) : "",
    total: Number.isFinite(t.total) ? money(t.total) : f.price,
  };
}

/** Which data-show parts are visible. */
export function contractShow(f: PdfContractFields): Record<string, boolean> {
  return {
    returning: f.returning === "1",
    travel: f.travel === "1",
    hasdate: !!parseIso(f.date),
  };
}
