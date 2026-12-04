import { canvasToBlob } from './images';

export interface NameArtOpts {
  text: string;
  dateLine?: string;
  family: string;
  color: string;
  rtl: boolean;
  ornament: boolean;
}
export interface DetailsArtOpts {
  family: string;
  color: string;
  rtl: boolean;
  items: { icon: 'clock' | 'scale' | 'hospital'; label: string; value: string }[];
}

async function ensureFont(family: string, px = 120, sample = 'אבגabc') {
  try { await document.fonts.load(`${px}px "${family}"`, sample); } catch { /* ignore */ }
}

function branch(ctx: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, len: number, color: string, lw: number) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round';
  const ex = x + dir * len, ey = y - len * 0.07;
  const cx = x + dir * len * 0.5, cy = y + len * 0.08;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();
  const n = 7;
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    const px = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * cx + t * t * ex;
    const py = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * cy + t * t * ey;
    const tx = 2 * (1 - t) * (cx - x) + 2 * t * (ex - cx);
    const ty = 2 * (1 - t) * (cy - y) + 2 * t * (ey - cy);
    const ang = Math.atan2(ty, tx);
    const L = len * 0.15 * (1 - 0.5 * t);
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(px, py); ctx.rotate(ang + side * 0.8);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(L * 0.5, -L * 0.3, L, 0); ctx.quadraticCurveTo(L * 0.5, L * 0.3, 0, 0); ctx.fill();
      ctx.restore();
    }
  }
  // עלה בקצה
  const ang = Math.atan2(ey - cy, ex - cx);
  const L = len * 0.12;
  ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(L * 0.5, -L * 0.3, L, 0); ctx.quadraticCurveTo(L * 0.5, L * 0.3, 0, 0); ctx.fill();
  ctx.restore();
  ctx.restore();
}

/** PNG שקוף: שם בכתב יד ובצדדיו ענפים, ומתחתיו שורת התאריך */
export async function renderNamePng(o: NameArtOpts): Promise<Blob> {
  const W = 2400, H = 900;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  await ensureFont(o.family, 300, o.text);
  const maxW = o.ornament ? 1250 : 1900;
  let size = 360;
  ctx.direction = o.rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const font = (s: number) => `${s}px "${o.family}", "Heebo", sans-serif`;
  ctx.font = font(size);
  while (ctx.measureText(o.text).width > maxW && size > 90) { size -= 8; ctx.font = font(size); }
  const baseY = o.dateLine ? 470 : 540;
  ctx.fillStyle = o.color;
  ctx.fillText(o.text, W / 2, baseY);
  const tw = ctx.measureText(o.text).width;
  if (o.ornament) {
    const gap = 70;
    const len = Math.min(560, (W - tw) / 2 - gap - 90);
    const y = baseY - size * 0.3;
    branch(ctx, W / 2 - tw / 2 - gap, y, -1, len, o.color, 7);
    branch(ctx, W / 2 + tw / 2 + gap, y, 1, len, o.color, 7);
  }
  if (o.dateLine) {
    await ensureFont('Heebo', 90, o.dateLine);
    ctx.font = `400 96px "Heebo", sans-serif`;
    ctx.fillStyle = o.color;
    const y = baseY + 190;
    ctx.fillText(o.dateLine, W / 2, y);
    const dw = ctx.measureText(o.dateLine).width;
    ctx.strokeStyle = o.color; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(W / 2 + s * (dw / 2 + 60), y - 34); ctx.lineTo(W / 2 + s * (dw / 2 + 260), y - 34); ctx.stroke(); }
  }
  return canvasToBlob(c, 'image/png');
}

type Icon = DetailsArtOpts['items'][number]['icon'];
function drawIcon(ctx: CanvasRenderingContext2D, icon: Icon, cx: number, cy: number, r: number) {
  ctx.beginPath();
  if (icon === 'clock') {
    ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.55); ctx.lineTo(cx, cy); ctx.lineTo(cx + r * 0.42, cy + r * 0.26); ctx.stroke();
  } else if (icon === 'scale') {
    ctx.roundRect(cx - r, cy - r * 0.85, r * 2, r * 1.7, r * 0.32); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy - r * 0.15, r * 0.5, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.15); ctx.lineTo(cx + r * 0.22, cy - r * 0.45); ctx.stroke();
  } else {
    ctx.rect(cx - r * 0.9, cy - r * 0.8, r * 1.8, r * 1.75); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.55); ctx.lineTo(cx, cy - r * 0.05); ctx.moveTo(cx - r * 0.25, cy - r * 0.3); ctx.lineTo(cx + r * 0.25, cy - r * 0.3); ctx.stroke();
    ctx.beginPath(); ctx.rect(cx - r * 0.24, cy + r * 0.38, r * 0.48, r * 0.57); ctx.stroke();
  }
}

/** PNG שקוף: קו עליון ושלוש עמודות עם אייקונים (שעה, משקל, בית חולים) */
export async function renderDetailsPng(o: DetailsArtOpts): Promise<Blob> {
  const W = 2400, H = 620;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const items = o.items.filter((i) => i.value.trim());
  await ensureFont(o.family, 90, items.map((i) => i.value).join(''));
  await ensureFont('Heebo', 50, items.map((i) => i.label).join(''));
  ctx.strokeStyle = o.color; ctx.fillStyle = o.color; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(260, 70); ctx.lineTo(W - 260, 70); ctx.stroke();
  if (!items.length) return canvasToBlob(c, 'image/png');
  const colW = (W - 520) / 3;
  const n = items.length;
  items.forEach((it, i) => {
    const cx = o.rtl ? W / 2 + ((n - 1) / 2 - i) * colW : W / 2 + (i - (n - 1) / 2) * colW;
    ctx.lineWidth = 6;
    drawIcon(ctx, it.icon, cx, 215, 62);
    ctx.textAlign = 'center'; ctx.direction = o.rtl ? 'rtl' : 'ltr';
    let s = 96; ctx.font = `${s}px "${o.family}", "Heebo", sans-serif`;
    while (ctx.measureText(it.value).width > colW - 60 && s > 40) { s -= 4; ctx.font = `${s}px "${o.family}", "Heebo", sans-serif`; }
    ctx.fillText(it.value, cx, 410);
    ctx.font = `400 48px "Heebo", sans-serif`;
    ctx.globalAlpha = 0.8; ctx.fillText(it.label, cx, 490); ctx.globalAlpha = 1;
  });
  return canvasToBlob(c, 'image/png');
}
