import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDraftHtml } from "./email-draft-design";
import { DEFAULT_EMAIL_DESIGN, applyEmailDesignToHtml } from "./email-design";

// Owner 2026-11-28: prepared drafts have NO background and NO padding around the card (not even white), are compact
// for a phone, and the three signature buttons stay in one table row.

const outerTag = (html: string) => /^<div[^>]*data-mail="[^"]+"[^>]*>/.exec(html.trim())?.[0] ?? "";

for (const brand of ["photographer", "general", "studio"] as const) {
  test(`draft (${brand}): outer wrapper has no background and no padding`, () => {
    const html = buildDraftHtml({ brand, body: "שלום,\n\nתודה על הפנייה." });
    const tag = outerTag(html);
    assert.ok(tag, "outer wrapper found");
    assert.ok(!/background/i.test(tag), tag);
    assert.ok(!/padding/i.test(tag), tag);
  });

  test(`draft (${brand}): the saved design (thick or thin frame) never puts a frame back around it`, () => {
    const html = buildDraftHtml({ brand, body: "שלום" });
    for (const frame of ["thick", "thin"] as const) {
      const d = { ...DEFAULT_EMAIL_DESIGN, studio: { ...DEFAULT_EMAIL_DESIGN.studio, frame }, photographer: { ...DEFAULT_EMAIL_DESIGN.photographer, frame } };
      const out = applyEmailDesignToHtml(html, d);
      const tag = outerTag(out);
      assert.ok(!/padding/i.test(tag), `${frame}: ${tag}`);
      assert.ok(!/background/i.test(tag), `${frame}: ${tag}`);
    }
  });

  test(`draft (${brand}): three buttons in one row, compact heights`, () => {
    const html = buildDraftHtml({ brand, body: "שלום" });
    const rows = html.match(/<table[^>]*table-layout:fixed[^>]*><tr>[\s\S]*?<\/tr><\/table>/g) ?? [];
    assert.equal(rows.length, 1, "one button row");
    assert.equal((rows[0].match(/<td /g) ?? []).length, 3, "three cells in the row");
    assert.ok(rows[0].includes('height="36"'));
  });
}
