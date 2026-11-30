import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCESSIBILITY_INTRO,
  ACCESSIBILITY_SECTIONS,
  INFO_PAGES,
  INFO_PAGE_OPTION_KEYS,
  REGULATIONS_INTRO,
  REGULATIONS_SECTIONS,
  infoPageLinks,
  infoPageSitemapEntries,
  openItems,
  splitTodoMarks,
  studioContactRows,
} from "./info-pages";
import { ALL_OPTION_ITEMS, isOptionOn } from "./site-options";
import { TESTIMONIALS } from "./testimonials";
import { STUDIO_EMAIL, STUDIO_PHONE_DISPLAY, todo } from "./studio-legal-info";

test("the three information options exist, ship OFF and carry the draft warning", () => {
  for (const key of Object.values(INFO_PAGE_OPTION_KEYS)) {
    const item = ALL_OPTION_ITEMS.find((i) => i.key === key);
    assert.ok(item, `${key} is in the catalog`);
    assert.equal(item!.defaultOn, false, `${key} must default to OFF`);
    assert.equal(isOptionOn({}, key), false, key);
    assert.ok(
      item!.explain?.some((l) => l.includes("טיוטת טקסט - לעבור עליה ולאשר לפני הפעלה")),
      `${key} explain text must say it is a draft`,
    );
  }
  assert.equal(INFO_PAGES.length, 3);
});

test("footer links follow the switches: none by default, only the switched-on pages", () => {
  assert.deepEqual(infoPageLinks((k) => isOptionOn({}, k)), []);
  const links = infoPageLinks((k) => isOptionOn({ site_regulations: true, site_testimonials: true }, k));
  assert.deepEqual(
    links.map((l) => l.to),
    ["/website-regulations", "/testimonials"],
  );
});

test("sitemap lists a page only while its switch is on", () => {
  assert.deepEqual(infoPageSitemapEntries({}), []);
  assert.deepEqual(infoPageSitemapEntries(null), []);
  const on = infoPageSitemapEntries({ site_accessibility_statement: true });
  assert.deepEqual(
    on.map((e) => e.path),
    ["/accessibility-statement"],
  );
  assert.equal(infoPageSitemapEntries({ site_accessibility_statement: true, site_regulations: true, site_testimonials: true }).length, 3);
});

test("todo markers are found and split out of a text", () => {
  const parts = splitTodoMarks(`שם: ${todo("שם רכזת")} ועוד`);
  assert.deepEqual(
    parts.map((p) => p.todo),
    [false, true, false],
  );
  assert.equal(parts[1].text, "[להשלים: שם רכזת]");
  assert.deepEqual(splitTodoMarks("בלי סימון"), [{ text: "בלי סימון", todo: false }]);
});

test("the accessibility statement lists its open items and uses the studio's real contact details", () => {
  const open = openItems(ACCESSIBILITY_SECTIONS, ACCESSIBILITY_INTRO);
  assert.ok(open.length >= 4, "unknown details must be marked, not invented");
  assert.ok(open.every((m) => m.startsWith("[להשלים")));
  const rows = studioContactRows();
  assert.ok(rows.some((r) => r.value === STUDIO_PHONE_DISPLAY && r.href === "tel:0548529277"));
  assert.ok(rows.some((r) => r.value === STUDIO_EMAIL && r.href === `mailto:${STUDIO_EMAIL}`));
  assert.ok(ACCESSIBILITY_SECTIONS.some((s) => s.contact), "a contact section is shown");
  const text = JSON.stringify(ACCESSIBILITY_SECTIONS);
  assert.ok(text.includes("5568") && text.includes("WCAG 2.1"));
});

test("the regulations cover the site only and point to /terms instead of repeating it", () => {
  const sections = REGULATIONS_SECTIONS;
  assert.ok(sections.some((s) => s.link?.to === "/terms"));
  const text = JSON.stringify(sections) + REGULATIONS_INTRO;
  // nothing of the price list, deposit or damage rules of /terms is copied here
  for (const copied of ["180 ₪", "מקדמה 90", "דמי ניקיון", "פייבוקס", "20% דמי טיפול"]) assert.ok(!text.includes(copied), copied);
  assert.ok(openItems(sections).length >= 1, "the jurisdiction city is not known and must be marked");
  for (const s of sections) assert.ok(s.title.trim().length > 0 && (s.paragraphs?.length || s.items?.length), s.title);
});

test("testimonials: one shared list, each entry complete", () => {
  assert.ok(TESTIMONIALS.length >= 3);
  for (const t of TESTIMONIALS) {
    assert.ok(t.name.trim() && t.text.trim() && t.initial.trim(), t.name);
    assert.ok(t.name.startsWith(t.initial) || t.name.includes(t.initial), t.name);
  }
  assert.equal(new Set(TESTIMONIALS.map((t) => t.name)).size, TESTIMONIALS.length);
});
