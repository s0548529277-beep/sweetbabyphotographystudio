import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { drawStatus, resolvePalette, type ResolvedPalette } from "./status-canvas";
import { DEFAULT_DESIGN, STATUS_FORMATS, STATUS_TEMPLATES, type StatusDesign, type StatusFormat, type StatusTemplate } from "./status-designer";

// A recording stand-in for CanvasRenderingContext2D: every drawing call is a no-op, texts and images are counted.
function fakeCtx() {
  const texts: string[] = [];
  const stats = { images: 0 };
  const state: Record<string, unknown> = {};
  const own: Record<string, unknown> = {
    measureText: (s: string) => ({ width: s.length * 18 }),
    fillText: (s: string) => {
      texts.push(s);
    },
    drawImage: () => {
      stats.images++;
    },
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(own, {
    get: (t, p: string) => (p in t ? t[p] : p in state ? state[p] : () => {}),
    set: (_t, p: string, v) => {
      state[p] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts, stats };
}

const pal: ResolvedPalette = { bg: "#f8ede4", fg: "#2d3d2b", accent: "#6b8a63", chip: "#ffffff", ink: "#2d3d2b", paper: "#f8ede4", card: "#ffffff" };
const photo = { img: {} as CanvasImageSource, w: 800, h: 600 };
const design = (over: Partial<StatusDesign>): StatusDesign => ({ ...DEFAULT_DESIGN, dates: ["2026-11-22", "2026-11-24", "2026-11-26"], ...over });
const FORMATS = Object.keys(STATUS_FORMATS) as StatusFormat[];

describe("status canvas", () => {
  test("every layout draws in both sizes without throwing, with and without a photo", () => {
    for (const t of STATUS_TEMPLATES) {
      for (const format of FORMATS) {
        for (const ph of [photo, null]) {
          const { ctx, texts } = fakeCtx();
          drawStatus(ctx, design({ template: t.key, format }), pal, ph);
          assert.ok(texts.length > 0, `${t.key}/${format}`);
        }
      }
    }
  });

  test("the date layouts write the dates in Hebrew letters", () => {
    for (const template of ["dates", "photo", "text"] as StatusTemplate[]) {
      const { ctx, texts } = fakeCtx();
      drawStatus(ctx, design({ template }), pal, photo);
      assert.ok(texts.includes("י״ב בכסלו"), `${template}: ${texts.join("|")}`);
      assert.ok(texts.includes("ט״ז בכסלו"), template);
      assert.ok(!texts.some((s) => /^\d+ ב/.test(s)), "no numeral dates");
    }
  });

  test("layouts without dates leave them out", () => {
    for (const template of ["frame", "arch"] as StatusTemplate[]) {
      const { ctx, texts } = fakeCtx();
      drawStatus(ctx, design({ template }), pal, photo);
      assert.ok(!texts.some((s) => s.includes("בכסלו")), template);
    }
  });

  test("the photo is drawn once for photo layouts and never for the text layout", () => {
    const a = fakeCtx();
    drawStatus(a.ctx, design({ template: "photo" }), pal, photo);
    assert.equal(a.stats.images, 1);
    const b = fakeCtx();
    drawStatus(b.ctx, design({ template: "text" }), pal, photo);
    assert.equal(b.stats.images, 0);
    const c = fakeCtx();
    drawStatus(c.ctx, design({ template: "dates", format: "square" }), pal, photo);
    assert.equal(c.stats.images, 0, "the square date layout has no room for the photo");
  });

  test("the studio name and the badge follow their switches", () => {
    const on = fakeCtx();
    drawStatus(on.ctx, design({ showLogo: true, badge: "התפנה" }), pal, photo);
    assert.ok(on.texts.includes("SWEET BABY"));
    assert.ok(on.texts.includes("התפנה"));
    const off = fakeCtx();
    drawStatus(off.ctx, design({ showLogo: false, badge: "" }), pal, photo);
    assert.ok(!off.texts.includes("SWEET BABY"));
    assert.ok(!off.texts.includes("התפנה"));
  });

  test("a long title wraps into several lines instead of one overflowing line", () => {
    const { ctx, texts } = fakeCtx();
    const title = "מילה ".repeat(30).trim();
    drawStatus(ctx, design({ title }), pal, photo);
    const titleLines = texts.filter((s) => s.startsWith("מילה"));
    assert.ok(titleLines.length > 1);
    assert.ok(titleLines.every((l) => l.length * 18 <= STATUS_FORMATS.status.w - 200), "each line fits the text area");
  });

  test("palette: theme tokens resolve through the reader, with neutral fallbacks", () => {
    const tokens: Record<string, string> = { "--cream": "#f8ede4", "--ink": "#2d3d2b", "--sand-deep": "#6b8a63", "--card": "#ffffff" };
    const p = resolvePalette("cream", (t) => tokens[t] ?? "");
    assert.equal(p.bg, "#f8ede4");
    assert.equal(p.fg, "#2d3d2b");
    assert.equal(p.accent, "#6b8a63");
    const empty = resolvePalette("forest", () => "");
    assert.ok(empty.bg && empty.fg && empty.accent && empty.chip);
  });
});
