import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_DESIGN,
  DEFAULT_PHOTO_SRC,
  STATUS_FORMATS,
  STATUS_PALETTES,
  STATUS_TEMPLATES,
  chipColumns,
  chipsForDesign,
  coverRect,
  dateChip,
  fitFontSize,
  freeSundayToThursday,
  hebrewDayMonth,
  maxChips,
  monthDays,
  statusCaption,
  toggleDate,
  weekdayLetter,
  withAlpha,
  wrapLines,
} from "./status-designer";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

describe("Hebrew-letter dates", () => {
  test("the day and month are written in letters", () => {
    assert.equal(hebrewDayMonth("2026-09-12"), "א׳ בתשרי");
    assert.equal(hebrewDayMonth("2026-09-21"), "י׳ בתשרי");
    assert.equal(hebrewDayMonth("2026-11-26"), "ט״ז בכסלו");
    assert.equal(hebrewDayMonth("2027-03-10"), "א׳ באדר ב׳");
  });
  test("an unreadable date gives an empty string, not an exception", () => {
    assert.equal(hebrewDayMonth(""), "");
    assert.equal(hebrewDayMonth("tomorrow"), "");
    assert.equal(hebrewDayMonth("2026-13-45"), "");
  });
  test("a chip carries a weekday letter and never a numeral", () => {
    assert.equal(weekdayLetter("2026-11-29"), "א׳"); // Sunday
    assert.equal(weekdayLetter("2026-12-03"), "ה׳"); // Thursday
    const c = dateChip("2026-11-26");
    assert.equal(c.weekday, "יום ה׳");
    assert.equal(c.label, "יום ה׳ · ט״ז בכסלו");
    // every day of a whole year reads without digits
    for (let i = 0; i < 366; i++) {
      const iso = new Date(Date.UTC(2026, 0, 1 + i, 12)).toISOString().slice(0, 10);
      const chip = dateChip(iso);
      assert.ok(chip.dayMonth && !/\d/.test(chip.label), `${iso}: ${chip.label}`);
    }
  });
});

describe("free dates", () => {
  test("the rest of this month, after today, without Shabbat", () => {
    assert.deepEqual(monthDays("2026-11-20", 0), ["2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-29", "2026-11-30"]);
  });
  test("on the last day of the month nothing is left", () => {
    assert.deepEqual(monthDays("2026-11-30", 0), []);
  });
  test("next month is whole, keeps Fridays, skips Shabbat and crosses the year", () => {
    const dec = monthDays("2026-11-20", 1);
    assert.equal(dec.length, 27);
    assert.equal(dec[0], "2026-12-01");
    assert.ok(dec.includes("2026-12-04")); // Friday
    assert.ok(!dec.includes("2026-12-05")); // Shabbat
    assert.equal(monthDays("2026-12-15", 1)[0], "2027-01-01");
    assert.deepEqual(monthDays("garbage", 0), []);
  });
  test("pre-selected dates are Sunday to Thursday and not booked", () => {
    const days = monthDays("2026-11-20", 0);
    const free = freeSundayToThursday(days, ["2026-11-24"]);
    assert.ok(!free.includes("2026-11-24")); // booked
    assert.ok(!free.includes("2026-11-27")); // Friday
    assert.ok(free.includes("2026-11-26")); // Thursday
    assert.ok(free.includes("2026-11-29")); // Sunday
  });
  test("toggling adds sorted and removes", () => {
    assert.deepEqual(toggleDate(["2026-11-24"], "2026-11-22"), ["2026-11-22", "2026-11-24"]);
    assert.deepEqual(toggleDate(["2026-11-22", "2026-11-24"], "2026-11-22"), ["2026-11-24"]);
  });
  test("the chips on the image are unique, sorted, without Shabbat or junk, and capped by the format", () => {
    const chips = chipsForDesign(["2026-11-26", "2026-11-22", "2026-11-26", "2026-11-28", "nope"], "status");
    assert.deepEqual(chips.map((c) => c.iso), ["2026-11-22", "2026-11-26"]);
    const many = monthDays("2026-11-01", 1);
    assert.equal(chipsForDesign(many, "status").length, maxChips("status"));
    assert.equal(chipsForDesign(many, "square").length, maxChips("square"));
  });
  test("few dates are drawn big, many in three columns", () => {
    assert.equal(chipColumns(1, "status"), 1);
    assert.equal(chipColumns(6, "status"), 2);
    assert.equal(chipColumns(9, "status"), 3);
    assert.equal(chipColumns(4, "square"), 2);
    assert.equal(chipColumns(7, "square"), 3);
  });
  test("the caption lists the dates in letters and keeps the text lines", () => {
    const d = { ...DEFAULT_DESIGN, footer: "", dates: ["2026-11-22", "2026-11-26"] };
    const caption = statusCaption(d);
    assert.ok(caption.includes(d.title));
    assert.ok(caption.includes("יום א׳ · י״ב בכסלו"));
    assert.ok(caption.includes("יום ה׳ · ט״ז בכסלו"));
    assert.ok(!/\d/.test(caption), "no numerals when the footer is empty");
    assert.equal(statusCaption({ ...DEFAULT_DESIGN, title: "", subtitle: "", footer: "", dates: [] }), "");
  });
});

describe("text and geometry helpers", () => {
  const w = (s: string) => s.length * 10;
  test("wrapLines breaks on width, keeps explicit line breaks and long words", () => {
    assert.deepEqual(wrapLines("aaa bbb ccc", 70, w), ["aaa bbb", "ccc"]);
    assert.deepEqual(wrapLines("aaa\nbbb", 1000, w), ["aaa", "bbb"]);
    assert.deepEqual(wrapLines("abcdefghijkl x", 50, w), ["abcdefghijkl", "x"]);
    assert.deepEqual(wrapLines("   ", 50, w), []);
  });
  test("fitFontSize shrinks until the text fits, never below the minimum", () => {
    assert.equal(fitFontSize((s) => s * 5, 200, 60, 20), 40);
    assert.equal(fitFontSize((s) => s * 5, 10, 60, 20), 20);
    assert.equal(fitFontSize((s) => s * 5, 1000, 60, 20), 60);
  });
  test("coverRect crops like object-fit: cover, with zoom and focus", () => {
    assert.deepEqual(coverRect(200, 100, 100, 100), { sx: 50, sy: 0, sw: 100, sh: 100 });
    assert.deepEqual(coverRect(200, 100, 100, 100, 2), { sx: 75, sy: 25, sw: 50, sh: 50 });
    assert.equal(coverRect(200, 100, 100, 100, 1, 0, 0).sx, 0);
    assert.equal(coverRect(200, 100, 100, 100, 1, 100, 0).sx, 100);
    assert.deepEqual(coverRect(0, 0, 100, 100), { sx: 0, sy: 0, sw: 0, sh: 0 });
  });
  test("withAlpha understands hex and rgb, anything else becomes a neutral dark", () => {
    assert.equal(withAlpha("#f8ede4", 0.5), "rgba(248, 237, 228, 0.5)");
    assert.equal(withAlpha("#fff", 1), "rgba(255, 255, 255, 1)");
    assert.equal(withAlpha("rgb(10, 20, 30)", 0.2), "rgba(10, 20, 30, 0.2)");
    assert.equal(withAlpha("oklch(0.5 0.1 20)", 0.3), "rgba(0, 0, 0, 0.3)");
    assert.equal(withAlpha("#000", 5), "rgba(0, 0, 0, 1)");
  });
});

describe("catalog of layouts", () => {
  test("both sizes exist with the WhatsApp status ratio", () => {
    assert.deepEqual([STATUS_FORMATS.status.w, STATUS_FORMATS.status.h], [1080, 1920]);
    assert.deepEqual([STATUS_FORMATS.square.w, STATUS_FORMATS.square.h], [1080, 1080]);
  });
  test("every template is described and the date layout is the first", () => {
    assert.equal(STATUS_TEMPLATES[0].key, "dates");
    assert.ok(STATUS_TEMPLATES.every((t) => t.label && t.hint));
    assert.ok(STATUS_TEMPLATES.find((t) => t.key === "text" && !t.usesPhoto));
  });
  test("palettes use only theme tokens that styles.css really defines (no hard-coded colours)", () => {
    const css = read("../styles.css");
    for (const [key, p] of Object.entries(STATUS_PALETTES)) {
      for (const token of Object.values(p.tokens)) {
        assert.ok(token.startsWith("--"), `${key}: ${token}`);
        assert.ok(new RegExp(`${token}\\s*:`).test(css), `${key}: ${token} missing in styles.css`);
      }
    }
  });
  test("the sample photo is a rental prop (never a photo of a person) and the file exists", () => {
    assert.equal(DEFAULT_DESIGN.photo.src, DEFAULT_PHOTO_SRC);
    assert.ok(DEFAULT_PHOTO_SRC.startsWith("/catalog-images/"));
    const sku = DEFAULT_PHOTO_SRC.replace("/catalog-images/", "").replace(".jpg", "");
    const catalog = JSON.parse(read("../data/studio-catalog.json")) as { items: { sku: string; name: string; hasHand?: boolean }[] }[];
    const item = catalog.flatMap((c) => c.items).find((i) => i.sku === sku);
    assert.ok(item, "sample item is in the catalog");
    assert.ok(!item!.hasHand, "not a lifestyle photo");
    assert.ok(readFileSync(new URL(`../../public${DEFAULT_PHOTO_SRC}`, import.meta.url)).length > 1000);
  });
});
