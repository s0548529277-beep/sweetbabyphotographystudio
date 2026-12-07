// סטודיו קולאז'ים: תבניות מוזאיקה (חלוקה לאורך ולרוחב) שמציירות תמונות על קנבס.

type Leaf = 'L' | 'T'; // L = תמונה, T = אריח טקסט
export type Node = Leaf | { s: 'h' | 'v'; r: number; a: Node; b: Node };
// v: חלוקה לשני עמודים (r = חלק הרוחב של a). h: חלוקה לשתי שורות (r = חלק הגובה של a)
const v = (r: number, a: Node, b: Node): Node => ({ s: 'v', r, a, b });
const h = (r: number, a: Node, b: Node): Node => ({ s: 'h', r, a, b });
const rowOf = (n: number): Node => (n === 1 ? 'L' : v(1 / n, 'L', rowOf(n - 1)));
const colOf = (n: number): Node => (n === 1 ? 'L' : h(1 / n, 'L', colOf(n - 1)));
const grid = (rows: number, cols: number): Node => {
  const mk = (k: number): Node => (k === 1 ? rowOf(cols) : h(1 / k, rowOf(cols), mk(k - 1)));
  return mk(rows);
};

export type Orient = 'portrait' | 'landscape' | 'square';
export interface Template { id: string; name: string; orient: Orient[]; tree: Node }

export const TEMPLATES: Template[] = [
  { id: 'mosaic6', name: 'מוזאיקה 6', orient: ['portrait'], tree: h(0.68, v(0.45, h(0.45, 'L', 'L'), h(0.56, 'L', 'L')), v(0.52, 'L', 'L')) },
  { id: 'mosaic5', name: 'מוזאיקה 5', orient: ['portrait'], tree: h(0.6, v(0.55, 'L', h(0.5, 'L', 'L')), v(0.45, 'L', 'L')) },
  { id: 'hero4', name: 'גדולה + 4 קטנות', orient: ['portrait', 'square'], tree: h(0.6, 'L', rowOf(4)) },
  { id: 'stack3', name: 'שלוש בעמודה', orient: ['portrait'], tree: colOf(3) },
  { id: 'two', name: 'שתיים', orient: ['portrait', 'landscape', 'square'], tree: v(0.5, 'L', 'L') },
  { id: 'grid4', name: '2×2', orient: ['portrait', 'landscape', 'square'], tree: grid(2, 2) },
  { id: 'grid6', name: '2×3', orient: ['portrait', 'landscape', 'square'], tree: grid(2, 3) },
  { id: 'grid9', name: '3×3', orient: ['portrait', 'landscape', 'square'], tree: grid(3, 3) },
  { id: 'big2', name: 'גדולה + שתיים', orient: ['landscape', 'square'], tree: v(0.62, 'L', h(0.5, 'L', 'L')) },
  { id: 'wide4', name: 'רחבה + 3', orient: ['landscape'], tree: h(0.6, 'L', rowOf(3)) },
  { id: 'mosaic8', name: 'מוזאיקה עם כיתוב', orient: ['landscape'], tree: v(0.21, h(0.5, 'L', 'L'), v(0.73, h(0.4, v(0.5, 'L', 'L'), h(0.4, 'T', 'L')), h(0.5, 'L', 'L'))) },
  { id: 'text6', name: '6 + כיתוב במרכז', orient: ['landscape', 'square'], tree: h(0.5, v(1 / 3, 'L', v(0.5, 'L', 'L')), v(1 / 3, 'L', v(0.5, 'T', 'L'))) },
];

export interface FormatDef { id: string; label: string; w: number; h: number; orient: Orient }
export const FORMATS: FormatDef[] = [
  { id: 'a4p', label: 'A4 לאורך', w: 210, h: 297, orient: 'portrait' },
  { id: 'a4l', label: 'A4 לרוחב', w: 297, h: 210, orient: 'landscape' },
  { id: 'sq', label: 'ריבוע', w: 1, h: 1, orient: 'square' },
  { id: 'ig', label: 'אינסטגרם 4:5', w: 4, h: 5, orient: 'portrait' },
  { id: 'story', label: 'סטורי 9:16', w: 9, h: 16, orient: 'portrait' },
];

export interface Rect { x: number; y: number; w: number; h: number }
export interface SlotView { zoom: number; dx: number; dy: number } // dx,dy: ‏-1..1
export interface Layout { photos: Rect[]; texts: Rect[]; content: Rect }

export function countPhotoSlots(n: Node): number {
  if (n === 'L') return 1;
  if (n === 'T') return 0;
  return countPhotoSlots(n.a) + countPhotoSlots(n.b);
}

export interface Geometry { W: number; H: number; margin: number; gap: number; sigH: number }

export function computeLayout(tree: Node, g: Geometry): Layout {
  const content: Rect = { x: g.margin, y: g.margin, w: g.W - 2 * g.margin, h: g.H - 2 * g.margin - g.sigH };
  const photos: Rect[] = [], texts: Rect[] = [];
  const walk = (n: Node, r: Rect) => {
    if (n === 'L') { photos.push(r); return; }
    if (n === 'T') { texts.push(r); return; }
    if (n.s === 'v') {
      const wa = (r.w - g.gap) * n.r;
      walk(n.a, { x: r.x, y: r.y, w: wa, h: r.h });
      walk(n.b, { x: r.x + wa + g.gap, y: r.y, w: r.w - wa - g.gap, h: r.h });
    } else {
      const ha = (r.h - g.gap) * n.r;
      walk(n.a, { x: r.x, y: r.y, w: r.w, h: ha });
      walk(n.b, { x: r.x, y: r.y + ha + g.gap, w: r.w, h: r.h - ha - g.gap });
    }
  };
  walk(tree, content);
  return { photos, texts, content };
}

export function formatSize(f: FormatDef, longSide: number): { W: number; H: number } {
  const r = longSide / Math.max(f.w, f.h);
  return { W: Math.round(f.w * r), H: Math.round(f.h * r) };
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, r: Rect, view: SlotView, radius: number) {
  ctx.save();
  roundRect(ctx, r.x, r.y, r.w, r.h, radius);
  ctx.clip();
  const base = Math.max(r.w / img.width, r.h / img.height);
  const s = base * Math.max(1, view.zoom);
  const dw = img.width * s, dh = img.height * s;
  const spareX = Math.max(0, dw - r.w), spareY = Math.max(0, dh - r.h);
  const x = r.x - spareX / 2 - (view.dx * spareX) / 2;
  const y = r.y - spareY / 2 - (view.dy * spareY) / 2;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, x, y, dw, dh);
  ctx.restore();
}

export interface DrawOpts {
  bg: string; tileBg: string; radius: number;
  text: string; textColor: string; textFont: string;
  sig: 'none' | 'logo' | 'name'; sigText: string; sigColor: string; sigFont: string; logo?: CanvasImageSource & { width: number; height: number };
}

export function fitText(ctx: CanvasRenderingContext2D, text: string, font: string, maxW: number, maxH: number, startPx: number): number {
  let px = startPx;
  const lines = text.split('\n');
  while (px > 8) {
    ctx.font = `${px}px "${font}"`;
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (w <= maxW && lines.length * px * 1.2 <= maxH) break;
    px -= 2;
  }
  return px;
}

export function drawCollage(
  ctx: CanvasRenderingContext2D, g: Geometry, layout: Layout, o: DrawOpts,
  images: (CanvasImageSource & { width: number; height: number } | null)[], views: SlotView[],
) {
  ctx.fillStyle = o.bg;
  ctx.fillRect(0, 0, g.W, g.H);
  layout.photos.forEach((r, i) => {
    const img = images[i];
    if (img) drawCover(ctx, img, r, views[i] ?? { zoom: 1, dx: 0, dy: 0 }, o.radius);
    else {
      ctx.save();
      roundRect(ctx, r.x, r.y, r.w, r.h, o.radius);
      ctx.fillStyle = o.tileBg; ctx.fill();
      ctx.restore();
    }
  });
  for (const r of layout.texts) {
    ctx.save();
    roundRect(ctx, r.x, r.y, r.w, r.h, o.radius);
    ctx.fillStyle = o.tileBg; ctx.fill();
    ctx.restore();
    if (o.text.trim()) {
      const px = fitText(ctx, o.text, o.textFont, r.w * 0.84, r.h * 0.7, r.h * 0.5);
      ctx.font = `${px}px "${o.textFont}"`;
      ctx.fillStyle = o.textColor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const lines = o.text.split('\n');
      lines.forEach((l, k) => ctx.fillText(l, r.x + r.w / 2, r.y + r.h / 2 + (k - (lines.length - 1) / 2) * px * 1.2));
    }
  }
  if (g.sigH > 0 && o.sig !== 'none') {
    const cy = g.H - g.margin - g.sigH / 2 + g.margin * 0.1, cx = g.W / 2;
    if (o.sig === 'logo' && o.logo) {
      const maxH = g.sigH * 0.8, maxW = g.W * 0.5;
      const s = Math.min(maxW / o.logo.width, maxH / o.logo.height);
      ctx.drawImage(o.logo, cx - (o.logo.width * s) / 2, cy - (o.logo.height * s) / 2, o.logo.width * s, o.logo.height * s);
    } else if (o.sigText.trim()) {
      const px = fitText(ctx, o.sigText, o.sigFont, g.W * 0.6, g.sigH * 0.8, g.sigH * 0.7);
      ctx.font = `${px}px "${o.sigFont}"`;
      ctx.fillStyle = o.sigColor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(o.sigText, cx, cy);
    }
  }
}

export const BG_SWATCHES = ['#D9C6AE', '#F7F3EE', '#FFFFFF', '#E8C9D4', '#CFE0D6', '#5B4636', '#2B1F17'];
