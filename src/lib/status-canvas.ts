// Draws a status image on a plain 2D canvas (no library). Used by /admin/status-designer for both the preview and the PNG export.
// The layout is a small "flow": each template lists blocks (logo, photo, badge, title, date chips ...) and `flow` stacks them,
// letting the photo take whatever height is left. Colours come from the site's theme tokens (see resolvePalette).
import {
  BRAND_WORDMARK,
  STATUS_FORMATS,
  STATUS_PALETTES,
  chipColumns,
  chipsForDesign,
  coverRect,
  fitFontSize,
  templateInfo,
  withAlpha,
  wrapLines,
  type DateChip,
  type StatusDesign,
  type StatusPaletteKey,
} from "./status-designer";

export type ResolvedPalette = { bg: string; fg: string; accent: string; chip: string; ink: string; paper: string; card: string };
export type PhotoSource = { img: CanvasImageSource; w: number; h: number } | null;

/** "DM Serif Display" is the site's name for the Tel Aviv font (see styles.css). */
export const FONT_DISPLAY = '"DM Serif Display", "Assistant", serif';
export const FONT_CLEAN = '"Assistant", "Fira Sans", sans-serif';

/** Reads a theme token (a CSS variable) from the page. Empty string when it is not defined. */
export function readCssToken(name: string): string {
  if (typeof document === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function resolvePalette(key: StatusPaletteKey, read: (token: string) => string = readCssToken): ResolvedPalette {
  const t = STATUS_PALETTES[key].tokens;
  return {
    bg: read(t.bg) || "white",
    fg: read(t.fg) || "black",
    accent: read(t.accent) || "gray",
    chip: read(t.chip) || "white",
    ink: read("--ink") || "black",
    paper: read("--cream") || "white",
    card: read("--card") || "white",
  };
}

/** Makes sure the two families are loaded before the first draw, otherwise the first image would use a fallback font. */
export async function loadStatusFonts(): Promise<void> {
  const fonts = typeof document !== "undefined" ? (document as Document & { fonts?: FontFaceSet }).fonts : undefined;
  if (!fonts?.load) return;
  const sample = "אבגדה 0123";
  await Promise.all(
    ['700 64px "DM Serif Display"', '400 64px "DM Serif Display"', '400 40px "Assistant"', '600 40px "Assistant"', '700 40px "Assistant"'].map((f) =>
      fonts.load(f, sample).catch(() => null),
    ),
  );
}

// ───────────────────────── small drawing helpers ─────────────────────────
type Ctx = CanvasRenderingContext2D;
type FontSpec = { weight: number; size: number; family: string };

function setFont(ctx: Ctx, f: FontSpec) {
  ctx.font = `${f.weight} ${f.size}px ${f.family}`;
}

function widthOf(ctx: Ctx, text: string, f: FontSpec): number {
  setFont(ctx, f);
  return ctx.measureText(text).width;
}

/** Rounded rectangle path; radii may differ per corner: [top-left, top-right, bottom-right, bottom-left]. */
function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number | [number, number, number, number]) {
  const max = Math.min(w, h) / 2;
  const [tl, tr, br, bl] = (typeof r === "number" ? [r, r, r, r] : r).map((v) => Math.max(0, Math.min(v, max)));
  ctx.beginPath();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  ctx.arcTo(x + w, y, x + w, y + tr, tr);
  ctx.lineTo(x + w, y + h - br);
  ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
  ctx.lineTo(x + bl, y + h);
  ctx.arcTo(x, y + h, x, y + h - bl, bl);
  ctx.lineTo(x, y + tl);
  ctx.arcTo(x, y, x + tl, y, tl);
  ctx.closePath();
}

function drawPhoto(ctx: Ctx, photo: PhotoSource, d: StatusDesign, pal: ResolvedPalette, x: number, y: number, w: number, h: number, r: number | [number, number, number, number]) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  if (photo) {
    const c = coverRect(photo.w, photo.h, w, h, d.photo.zoom, d.photo.x, d.photo.y);
    ctx.drawImage(photo.img, c.sx, c.sy, c.sw, c.sh, x, y, w, h);
  } else {
    ctx.fillStyle = withAlpha(pal.accent, 0.25);
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

function softShadow(ctx: Ctx, fill: string, x: number, y: number, w: number, h: number, r: number | [number, number, number, number]) {
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.22)";
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 26;
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();
}

function softCircles(ctx: Ctx, w: number, h: number, pal: ResolvedPalette) {
  ctx.save();
  ctx.fillStyle = withAlpha(pal.accent, 0.12);
  ctx.beginPath();
  ctx.arc(-40, -20, 280, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = withAlpha(pal.accent, 0.1);
  ctx.beginPath();
  ctx.arc(w + 30, h + 40, 330, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ───────────────────────── the block flow ─────────────────────────
type Block = {
  h: number;
  /** space above this block (ignored for the first one) */
  gap?: number;
  /** a block whose height is whatever is left (between min and max); dropped when even `min` does not fit */
  flex?: { min: number; max: number };
  draw: (y: number, h: number) => void;
};

function flow(blocks: (Block | null)[], top: number, bottom: number, align: "top" | "center" | "bottom" = "top") {
  let list = blocks.filter((b): b is Block => !!b);
  const avail = Math.max(0, bottom - top);
  const fixedOf = (l: Block[]) => l.reduce((s, b, i) => s + (b.flex ? 0 : b.h) + (i > 0 ? (b.gap ?? 0) : 0), 0);
  let flexH = 0;
  const idx = list.findIndex((b) => b.flex);
  if (idx >= 0) {
    const f = list[idx].flex!;
    flexH = Math.min(f.max, avail - fixedOf(list));
    if (flexH < f.min) {
      list = list.filter((_, i) => i !== idx);
      flexH = 0;
    }
  }
  const total = fixedOf(list) + flexH;
  let y = align === "top" ? top : align === "center" ? top + Math.max(0, avail - total) / 2 : bottom - total;
  list.forEach((b, i) => {
    if (i > 0) y += b.gap ?? 0;
    const h = b.flex ? flexH : b.h;
    b.draw(y, h);
    y += h;
  });
}

function textBlock(ctx: Ctx, text: string, cx: number, maxW: number, f: FontSpec, color: string, gap = 0, lineHeight = 1.2): Block | null {
  const lines = wrapLines(text.trim(), maxW, (s) => widthOf(ctx, s, f));
  if (!lines.length) return null;
  const lh = f.size * lineHeight;
  return {
    h: lines.length * lh,
    gap,
    draw: (y) => {
      setFont(ctx, f);
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.direction = "rtl";
      lines.forEach((line, i) => ctx.fillText(line, cx, y + i * lh));
    },
  };
}

function wordmarkBlock(ctx: Ctx, cx: number, color: string, size: number, gap = 0): Block {
  return {
    h: size * 1.2,
    gap,
    draw: (y) => {
      ctx.save();
      setFont(ctx, { weight: 600, size, family: FONT_CLEAN });
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.direction = "ltr";
      (ctx as Ctx & { letterSpacing?: string }).letterSpacing = `${Math.round(size * 0.3)}px`;
      ctx.fillText(BRAND_WORDMARK, cx, y);
      ctx.restore();
    },
  };
}

function badgeBlock(ctx: Ctx, text: string, cx: number, color: string, size: number, gap = 0): Block | null {
  const t = text.trim();
  if (!t) return null;
  const f: FontSpec = { weight: 600, size, family: FONT_CLEAN };
  const padX = size, padY = size * 0.4;
  const w = widthOf(ctx, t, f) + padX * 2;
  const h = size + padY * 2;
  return {
    h,
    gap,
    draw: (y) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      roundRect(ctx, cx - w / 2, y, w, h, h / 2);
      ctx.stroke();
      setFont(ctx, f);
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "rtl";
      ctx.fillText(t, cx, y + h / 2 + size * 0.04);
      ctx.restore();
    },
  };
}

function chipsBlock(ctx: Ctx, chips: DateChip[], d: StatusDesign, x0: number, areaW: number, colors: { fill: string; stroke: string; weekday: string; date: string }, gap = 0): Block | null {
  const n = chips.length;
  if (!n) return null;
  const square = d.format === "square";
  const cols = chipColumns(n, d.format);
  const big = n <= 6;
  const g = 22;
  const chipW = (areaW - g * (cols - 1)) / cols;
  const chipH = square ? (big ? 120 : 100) : big ? 150 : 118;
  const rows = Math.ceil(n / cols);
  const wdSize = big ? 34 : 28;
  const dateStart = big ? 54 : 42;
  return {
    h: rows * chipH + (rows - 1) * g,
    gap,
    draw: (y) => {
      chips.forEach((c, i) => {
        const row = Math.floor(i / cols);
        const col = i % cols;
        const inRow = Math.min(cols, n - row * cols);
        const rowW = inRow * chipW + (inRow - 1) * g;
        const right = x0 + (areaW + rowW) / 2; // Hebrew: the first date sits on the right
        const left = right - (col + 1) * chipW - col * g;
        const top = y + row * (chipH + g);
        ctx.save();
        ctx.fillStyle = colors.fill;
        roundRect(ctx, left, top, chipW, chipH, 28);
        ctx.fill();
        ctx.strokeStyle = colors.stroke;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.direction = "rtl";
        setFont(ctx, { weight: 500, size: wdSize, family: FONT_CLEAN });
        ctx.fillStyle = colors.weekday;
        ctx.fillText(c.weekday, left + chipW / 2, top + chipH * 0.3);
        const size = fitFontSize((s) => widthOf(ctx, c.dayMonth, { weight: 700, size: s, family: FONT_CLEAN }), chipW - 28, dateStart, 22);
        setFont(ctx, { weight: 700, size, family: FONT_CLEAN });
        ctx.fillStyle = colors.date;
        ctx.fillText(c.dayMonth, left + chipW / 2, top + chipH * 0.67);
        ctx.restore();
      });
    },
  };
}

// ───────────────────────── the templates ─────────────────────────
export function drawStatus(ctx: Ctx, d: StatusDesign, pal: ResolvedPalette, photo: PhotoSource): void {
  const { w, h } = STATUS_FORMATS[d.format];
  const square = d.format === "square";
  const pad = square ? 76 : 100;
  const innerW = w - pad * 2;
  const cx = w / 2;
  const family = d.font === "tlv" ? FONT_DISPLAY : FONT_CLEAN;
  const base = (square ? 78 : 100) * (d.titleSize / 100);
  const subSize = square ? 40 : 48;
  const footSize = square ? 40 : 46;
  const info = templateInfo(d.template);
  const chips = info.usesDates ? chipsForDesign(d.dates, d.format) : [];

  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  const title = (scale: number, color: string, gap: number) => textBlock(ctx, d.title, cx, innerW, { weight: 700, size: Math.round(base * scale), family }, color, gap, 1.15);
  const subtitle = (color: string, gap: number) => textBlock(ctx, d.subtitle, cx, innerW, { weight: 400, size: subSize, family: FONT_CLEAN }, color, gap, 1.3);
  const footer = (color: string, gap: number) => textBlock(ctx, d.footer, cx, innerW, { weight: 700, size: footSize, family: FONT_CLEAN }, color, gap, 1.2);
  const logo = (color: string, gap = 0) => (d.showLogo ? wordmarkBlock(ctx, cx, color, square ? 30 : 36, gap) : null);
  const badge = (color: string, gap: number) => badgeBlock(ctx, d.badge, cx, color, square ? 34 : 40, gap);
  const solidChips = (gap: number) => chipsBlock(ctx, chips, d, pad, innerW, { fill: pal.chip, stroke: withAlpha(pal.accent, 0.4), weekday: pal.accent, date: pal.fg }, gap);

  if (d.template === "photo") {
    drawPhoto(ctx, photo, d, pal, 0, 0, w, h, 0);
    const top = ctx.createLinearGradient(0, 0, 0, h);
    top.addColorStop(0, withAlpha(pal.ink, 0.5));
    top.addColorStop(0.3, withAlpha(pal.ink, 0));
    top.addColorStop(0.42, withAlpha(pal.ink, 0));
    top.addColorStop(1, withAlpha(pal.ink, 0.9));
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, w, h);
    flow([logo(pal.paper)], pad, pad + 60);
    flow(
      [
        badge(pal.paper, 0),
        title(1, pal.paper, 24),
        subtitle(pal.paper, 14),
        chipsBlock(ctx, chips, d, pad, innerW, { fill: "rgba(255, 255, 255, 0.2)", stroke: "rgba(255, 255, 255, 0.5)", weekday: pal.paper, date: pal.paper }, 36),
        footer(pal.paper, 40),
      ],
      h * 0.3,
      h - pad,
      "bottom",
    );
  } else if (d.template === "frame") {
    softCircles(ctx, w, h, pal);
    ctx.save();
    ctx.strokeStyle = withAlpha(pal.accent, 0.6);
    ctx.lineWidth = 3;
    ctx.strokeRect(34, 34, w - 68, h - 68);
    ctx.restore();
    flow(
      [
        title(0.82, pal.fg, 0),
        subtitle(pal.fg, 16),
        {
          h: 0,
          gap: 44,
          flex: { min: 300, max: 1150 },
          draw: (y, hh) => {
            const cw = innerW - 70;
            const ch = hh - 30;
            ctx.save();
            ctx.translate(cx, y + hh / 2);
            ctx.rotate(-0.03);
            softShadow(ctx, pal.card, -cw / 2, -ch / 2, cw, ch, 6);
            drawPhoto(ctx, photo, d, pal, -cw / 2 + 18, -ch / 2 + 18, cw - 36, ch - 36, 2);
            ctx.restore();
          },
        },
        footer(pal.fg, 40),
        logo(pal.accent, 22),
      ],
      pad + 10,
      h - pad,
      "top",
    );
  } else if (d.template === "arch") {
    const pw = square ? 600 : 780;
    flow(
      [
        logo(pal.accent),
        {
          h: 0,
          gap: 44,
          flex: { min: 300, max: 1200 },
          draw: (y, hh) => {
            const x = cx - pw / 2;
            softShadow(ctx, pal.chip, x, y, pw, hh, [pw / 2, pw / 2, 30, 30]);
            drawPhoto(ctx, photo, d, pal, x, y, pw, hh, [pw / 2, pw / 2, 30, 30]);
          },
        },
        badge(pal.accent, 40),
        title(0.85, pal.fg, 22),
        subtitle(pal.fg, 14),
        footer(pal.fg, 34),
      ],
      pad,
      h - pad,
      "top",
    );
  } else if (d.template === "text") {
    softCircles(ctx, w, h, pal);
    ctx.save();
    ctx.strokeStyle = withAlpha(pal.accent, 0.5);
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 44, w - 88, h - 88);
    ctx.restore();
    flow([logo(pal.accent), badge(pal.accent, 50), title(1.2, pal.fg, 30), subtitle(pal.fg, 20), solidChips(54), footer(pal.fg, 60)], pad + 20, h - pad - 20, "center");
  } else {
    // dates
    softCircles(ctx, w, h, pal);
    const showPhoto = d.showPhoto && !square;
    flow(
      [
        logo(pal.accent),
        showPhoto
          ? {
              h: 0,
              gap: 44,
              flex: { min: 260, max: 600 },
              draw: (y, hh) => {
                const pw = 640;
                const x = cx - pw / 2;
                softShadow(ctx, pal.chip, x, y, pw, hh, [pw / 2, pw / 2, 24, 24]);
                drawPhoto(ctx, photo, d, pal, x, y, pw, hh, [pw / 2, pw / 2, 24, 24]);
              },
            }
          : null,
        badge(pal.accent, square ? 30 : 40),
        title(0.88, pal.fg, 26),
        subtitle(pal.fg, 16),
        solidChips(square ? 36 : 46),
        footer(pal.fg, square ? 36 : 50),
      ],
      pad,
      h - pad,
      "center",
    );
  }
  ctx.restore();
}
