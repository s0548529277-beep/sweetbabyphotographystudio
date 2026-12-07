// מנוע עריכה טהור (בלי DOM): מקבל פיקסלים RGBA ומחזיר פיקסלים ערוכים.
// כל הפעולות בגאמה של sRGB, חוץ מחשיפה ומאזן לבן שנעשים באור לינארי.

export interface CurvePoint { x: number; y: number }

export interface EditParams {
  exposure: number; // EV, ‏-3..3
  contrast: number; // ‏-100..100
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  temp: number; // ‏-100 קר .. 100 חם
  tint: number; // ‏-100 ירוק .. 100 מג'נטה
  vibrance: number;
  saturation: number;
  fade: number; // 0..100, הרמת שחורים (מט)
  clarity: number; // ‏-100..100, ניגודיות מקומית רחבה
  texture: number; // ‏-100..100, פרטים עדינים
  dehaze: number; // ‏-100..100
  split: { shHue: number; shSat: number; hiHue: number; hiSat: number; balance: number }; // גוון בצללים ובהיילייטס
  hsl: { h: number[]; s: number[]; l: number[] }; // 8 תחומי צבע
  curve: CurvePoint[]; // עקומה ראשית
  vignette: number; // ‏-100 כהה .. 100 בהיר
  grain: number; // 0..100
  look: string | null; // מזהה לוק (LUT)
  lookAmount: number; // 0..100
}

export const HSL_BANDS = ['אדום', 'כתום', 'צהוב', 'ירוק', 'תכלת', 'כחול', 'סגול', 'ורוד'] as const;
const BAND_CENTERS = [0, 30, 60, 120, 180, 240, 275, 320];

export const identityCurve = (): CurvePoint[] => [{ x: 0, y: 0 }, { x: 1, y: 1 }];

export function defaultParams(): EditParams {
  return {
    exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
    temp: 0, tint: 0, vibrance: 0, saturation: 0, fade: 0, clarity: 0, texture: 0, dehaze: 0,
    split: { shHue: 30, shSat: 0, hiHue: 45, hiSat: 0, balance: 0 },
    hsl: { h: Array(8).fill(0), s: Array(8).fill(0), l: Array(8).fill(0) },
    curve: identityCurve(), vignette: 0, grain: 0, look: null, lookAmount: 100,
  };
}

/** משלים שדות חסרים (הגדרות ישנות או חלקיות) */
export function normalizeParams(p?: Partial<EditParams> | null): EditParams {
  const d = defaultParams();
  if (!p) return d;
  return {
    ...d, ...p,
    split: { ...d.split, ...(p.split ?? {}) },
    hsl: {
      h: [...(p.hsl?.h ?? d.hsl.h)], s: [...(p.hsl?.s ?? d.hsl.s)], l: [...(p.hsl?.l ?? d.hsl.l)],
    },
    curve: p.curve && p.curve.length >= 2 ? p.curve.map((c) => ({ ...c })) : d.curve,
  };
}

export function isNeutral(p: EditParams): boolean {
  const d = defaultParams();
  const sc: (keyof EditParams)[] = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'vibrance', 'saturation', 'fade', 'clarity', 'texture', 'dehaze', 'vignette', 'grain'];
  if (sc.some((k) => p[k] !== d[k])) return false;
  if (p.hsl.h.some(Boolean) || p.hsl.s.some(Boolean) || p.hsl.l.some(Boolean)) return false;
  if (!curveIsIdentity(p.curve)) return false;
  if (p.split.shSat || p.split.hiSat) return false;
  return !(p.look && p.lookAmount > 0);
}

export function curveIsIdentity(c: CurvePoint[]): boolean {
  return c.length === 2 && c[0].x === 0 && c[0].y === 0 && c[1].x === 1 && c[1].y === 1;
}

// ---------- LUT תלת-ממדי (.cube) ----------
export interface Lut { size: number; data: Float32Array; title?: string }

export function parseCube(text: string): Lut {
  let size = 0;
  let title = '';
  const dmin = [0, 0, 0], dmax = [1, 1, 1];
  const nums: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const first = line.charCodeAt(0);
    if ((first >= 65 && first <= 90) || (first >= 97 && first <= 122)) {
      const parts = line.split(/\s+/);
      const key = parts[0].toUpperCase();
      if (key === 'LUT_3D_SIZE') size = parseInt(parts[1], 10);
      else if (key === 'TITLE') title = line.replace(/^TITLE\s+/i, '').replace(/^"|"$/g, '');
      else if (key === 'DOMAIN_MIN') { for (let i = 0; i < 3; i++) dmin[i] = parseFloat(parts[i + 1]); }
      else if (key === 'DOMAIN_MAX') { for (let i = 0; i < 3; i++) dmax[i] = parseFloat(parts[i + 1]); }
      else if (key === 'LUT_1D_SIZE') throw new Error('קובץ LUT חד-ממדי לא נתמך. צריך קובץ תלת-ממדי (LUT_3D_SIZE).');
      continue;
    }
    const parts = line.split(/\s+/);
    if (parts.length >= 3) nums.push(parseFloat(parts[0]), parseFloat(parts[1]), parseFloat(parts[2]));
  }
  if (!size || size < 2) throw new Error('לא נמצא LUT_3D_SIZE בקובץ.');
  if (nums.length < size * size * size * 3) throw new Error('הקובץ קצר מהגודל שהוא מצהיר עליו.');
  const data = new Float32Array(size * size * size * 3);
  for (let i = 0; i < data.length; i++) {
    const c = i % 3;
    const span = dmax[c] - dmin[c] || 1;
    // הדומיין מתייחס לקלט; הפלט נשאר כמו שהוא. מקרה לא סטנדרטי: מנרמלים את הפלט לאותו טווח
    data[i] = Math.min(1, Math.max(0, (nums[i] - (dmin[c] === 0 && dmax[c] === 1 ? 0 : dmin[c])) / (dmin[c] === 0 && dmax[c] === 1 ? 1 : span)));
  }
  return { size, data, title };
}

export function lutToCube(lut: Lut, title: string): string {
  const out: string[] = [`TITLE "${title.replace(/"/g, '')}"`, `LUT_3D_SIZE ${lut.size}`, 'DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MAX 1.0 1.0 1.0', ''];
  for (let i = 0; i < lut.data.length; i += 3) out.push(`${lut.data[i].toFixed(6)} ${lut.data[i + 1].toFixed(6)} ${lut.data[i + 2].toFixed(6)}`);
  return out.join('\n');
}

export function identityLut(size = 17): Lut {
  const data = new Float32Array(size * size * size * 3);
  let k = 0;
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    data[k++] = r / (size - 1); data[k++] = g / (size - 1); data[k++] = b / (size - 1);
  }
  return { size, data };
}

/** דגימה טרילינארית. קלט 0..1, פלט נכתב ל-out */
export function sampleLut(lut: Lut, r: number, g: number, b: number, out: Float32Array | number[]) {
  const n = lut.size, m = n - 1, d = lut.data;
  const fr = Math.min(Math.max(r, 0), 1) * m, fg = Math.min(Math.max(g, 0), 1) * m, fb = Math.min(Math.max(b, 0), 1) * m;
  let r0 = fr | 0, g0 = fg | 0, b0 = fb | 0;
  if (r0 >= m) r0 = m - 1; if (g0 >= m) g0 = m - 1; if (b0 >= m) b0 = m - 1;
  const tr = fr - r0, tg = fg - g0, tb = fb - b0;
  const nn = n * n;
  const i000 = (r0 + g0 * n + b0 * nn) * 3;
  const i100 = i000 + 3, i010 = i000 + n * 3, i110 = i010 + 3;
  const i001 = i000 + nn * 3, i101 = i001 + 3, i011 = i001 + n * 3, i111 = i011 + 3;
  for (let c = 0; c < 3; c++) {
    const c00 = d[i000 + c] * (1 - tr) + d[i100 + c] * tr;
    const c10 = d[i010 + c] * (1 - tr) + d[i110 + c] * tr;
    const c01 = d[i001 + c] * (1 - tr) + d[i101 + c] * tr;
    const c11 = d[i011 + c] * (1 - tr) + d[i111 + c] * tr;
    const c0 = c00 * (1 - tg) + c10 * tg;
    const c1 = c01 * (1 - tg) + c11 * tg;
    out[c] = c0 * (1 - tb) + c1 * tb;
  }
}

/** מקטין LUT (דגימה בכל צומת שני) לגודל קטן יותר, לשמירה קלה */
export function resampleLut(lut: Lut, size: number): Lut {
  if (lut.size === size) return lut;
  const out = new Float32Array(size * size * size * 3);
  const tmp = new Float32Array(3);
  let k = 0;
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    sampleLut(lut, r / (size - 1), g / (size - 1), b / (size - 1), tmp);
    out[k++] = tmp[0]; out[k++] = tmp[1]; out[k++] = tmp[2];
  }
  return { size, data: out, title: lut.title };
}

// ---------- עקומה ראשית (אינטרפולציה מונוטונית) ----------
export function buildCurveTable(points: CurvePoint[]): Float32Array {
  const pts = [...points].sort((a, b) => a.x - b.x);
  const n = pts.length;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const d: number[] = new Array(n - 1), m: number[] = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  const out = new Float32Array(256);
  let seg = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    while (seg < n - 2 && x > xs[seg + 1]) seg++;
    const h = Math.max(1e-6, xs[seg + 1] - xs[seg]);
    const t = Math.min(1, Math.max(0, (x - xs[seg]) / h));
    const t2 = t * t, t3 = t2 * t;
    const v = (2 * t3 - 3 * t2 + 1) * ys[seg] + (t3 - 2 * t2 + t) * h * m[seg] + (-2 * t3 + 3 * t2) * ys[seg + 1] + (t3 - t2) * h * m[seg + 1];
    out[i] = Math.min(1, Math.max(0, v));
  }
  return out;
}

// ---------- טבלאות המרה ----------
const S2L = new Float32Array(256);
for (let i = 0; i < 256; i++) { const v = i / 255; S2L[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
const L2S_N = 4095;
const L2S = new Float32Array(L2S_N + 1);
for (let i = 0; i <= L2S_N; i++) { const v = i / L2S_N; L2S[i] = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }
const toS = (lin: number) => L2S[Math.min(L2S_N, Math.max(0, (lin * L2S_N + 0.5) | 0))];

const gauss = (y: number, c: number, w: number) => { const t = (y - c) / w; return Math.exp(-t * t); };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h, s, l];
}
function hue2rgb(p: number, q: number, t: number) {
  if (t < 0) t += 1; if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, hh = h / 360;
  return [hue2rgb(p, q, hh + 1 / 3), hue2rgb(p, q, hh), hue2rgb(p, q, hh - 1 / 3)];
}

function bandWeights(h: number, out: Float32Array) {
  out.fill(0);
  const n = BAND_CENTERS.length;
  for (let i = 0; i < n; i++) {
    const c0 = BAND_CENTERS[i], c1 = i + 1 < n ? BAND_CENTERS[i + 1] : 360;
    if (h >= c0 && h <= c1) { const t = (h - c0) / (c1 - c0); out[i] = 1 - t; out[(i + 1) % n] += t; return; }
  }
}


/** טשטוש קופסה מהיר (שני מעברים) על מערך בהירות. לצורך Clarity ו-Texture */
export function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return src;
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const pass = (a: Float32Array, b: Float32Array, horiz: boolean) => {
    const len = horiz ? w : h, lines = horiz ? h : w, stride = horiz ? 1 : w, lineStep = horiz ? w : 1;
    for (let l = 0; l < lines; l++) {
      const base = l * lineStep;
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += a[base + Math.min(len - 1, Math.max(0, k)) * stride];
      for (let i = 0; i < len; i++) {
        b[base + i * stride] = sum / (2 * r + 1);
        sum += a[base + Math.min(len - 1, i + r + 1) * stride] - a[base + Math.max(0, i - r) * stride];
      }
    }
  };
  pass(src, tmp, true); pass(tmp, out, false);
  pass(out, tmp, true); pass(tmp, out, false);
  return out;
}

export type Processor = (src: Uint8ClampedArray, dst: Uint8ClampedArray, w: number, h: number) => void;

/** בונה פונקציית עיבוד להגדרות נתונות. אפשר להפעיל אותה שוב ושוב על תמונות שונות. */
export function makeProcessor(p: EditParams, lut: Lut | null): Processor {
  const ev = Math.pow(2, p.exposure);
  const tn = p.temp / 100, tt = p.tint / 100;
  const wbR = 1 + 0.32 * tn, wbB = 1 - 0.32 * tn, wbG = 1 - 0.18 * tt;
  const needLin = p.exposure !== 0 || p.temp !== 0 || p.tint !== 0;
  const sh = p.shadows / 100, hi = p.highlights / 100, wh = p.whites / 100, bl = p.blacks / 100;
  const ct = p.contrast / 100, fade = p.fade / 100;
  const needTone = sh !== 0 || hi !== 0 || wh !== 0 || bl !== 0 || ct !== 0 || fade !== 0;
  const curveT = curveIsIdentity(p.curve) ? null : buildCurveTable(p.curve);
  const sat = p.saturation / 100, vib = p.vibrance / 100;
  const needSat = sat !== 0 || vib !== 0;
  const hasHsl = p.hsl.h.some(Boolean) || p.hsl.s.some(Boolean) || p.hsl.l.some(Boolean);
  const hslH = p.hsl.h.map((v) => (v / 100) * 30), hslS = p.hsl.s.map((v) => v / 100), hslL = p.hsl.l.map((v) => (v / 100) * 0.18);
  const useLut = !!lut && !!p.look && p.lookAmount > 0;
  const la = p.lookAmount / 100;
  const vg = p.vignette / 100, grain = p.grain / 100;
  const cl = p.clarity / 100, tx = p.texture / 100, dz = p.dehaze / 100;
  const needDetail = cl !== 0 || tx !== 0;
  const sp = p.split, needSplit = sp.shSat > 0 || sp.hiSat > 0;
  const shRgb = hslToRgb(sp.shHue, 1, 0.5), hiRgb = hslToRgb(sp.hiHue, 1, 0.5);
  const shK = (sp.shSat / 100) * 0.3, hiK = (sp.hiSat / 100) * 0.3, bal = sp.balance / 100;
  const bw = new Float32Array(8), tmp = new Float32Array(3);

  return (src, dst, w, h) => {
    let blurL: Float32Array | null = null, blurS: Float32Array | null = null, lum: Float32Array | null = null;
    if (needDetail) {
      lum = new Float32Array(w * h);
      for (let i = 0, q = 0; q < lum.length; i += 4, q++) lum[q] = (0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2]) / 255;
      const side = Math.max(w, h);
      if (cl) blurL = boxBlur(lum, w, h, Math.max(3, Math.round(side / 45)));
      if (tx) blurS = boxBlur(lum, w, h, Math.max(1, Math.round(side / 600)));
    }
    const cx = (w - 1) / 2, cy = (h - 1) / 2;
    const inv = 1 / Math.max(1, Math.hypot(cx, cy));
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        let r: number, g: number, b: number;
        if (needLin) {
          let lr = S2L[src[i]] * wbR * ev, lg = S2L[src[i + 1]] * wbG * ev, lb = S2L[src[i + 2]] * wbB * ev;
          if (lr > 1) lr = 1; if (lg > 1) lg = 1; if (lb > 1) lb = 1;
          r = toS(lr); g = toS(lg); b = toS(lb);
        } else { r = src[i] / 255; g = src[i + 1] / 255; b = src[i + 2] / 255; }

        if (needTone) {
          const Y = 0.299 * r + 0.587 * g + 0.114 * b;
          let d = 0;
          if (sh) d += sh * 0.28 * gauss(Y, 0.2, 0.22);
          if (hi) d += hi * 0.26 * gauss(Y, 0.82, 0.2);
          if (wh) d += wh * 0.22 * Y * Y * Y;
          if (bl) d += bl * 0.16 * Math.pow(1 - Y, 4);
          let Y2 = Y + d;
          if (ct) Y2 = 0.5 + (Y2 - 0.5) * (1 + ct * 0.85);
          if (fade) Y2 = fade * 0.09 + Y2 * (1 - fade * 0.09);
          const dd = Y2 - Y;
          r += dd; g += dd; b += dd;
          if (r < 0) r = 0; else if (r > 1) r = 1;
          if (g < 0) g = 0; else if (g > 1) g = 1;
          if (b < 0) b = 0; else if (b > 1) b = 1;
        }

        if (needDetail) {
          const q = y * w + x, Yl = lum![q];
          const mid = 1 - Math.abs(2 * Yl - 1) * 0.6; // פחות בקצוות, כדי לא לשרוף
          let dd = 0;
          if (cl) dd += cl * 0.7 * (Yl - blurL![q]) * mid;
          if (tx) dd += tx * 0.9 * (Yl - blurS![q]);
          r += dd; g += dd; b += dd;
          if (r < 0) r = 0; else if (r > 1) r = 1;
          if (g < 0) g = 0; else if (g > 1) g = 1;
          if (b < 0) b = 0; else if (b > 1) b = 1;
        }
        if (dz) {
          if (dz > 0) {
            const hz = dz * 0.16, k = 1 + dz * 0.12;
            r = (r - hz) / (1 - hz); g = (g - hz) / (1 - hz); b = (b - hz) / (1 - hz);
            const Y = 0.299 * r + 0.587 * g + 0.114 * b;
            r = Y + (r - Y) * k; g = Y + (g - Y) * k; b = Y + (b - Y) * k;
          } else {
            const hz = -dz * 0.2;
            r = r * (1 - hz) + hz * 0.82; g = g * (1 - hz) + hz * 0.82; b = b * (1 - hz) + hz * 0.82;
          }
          if (r < 0) r = 0; else if (r > 1) r = 1;
          if (g < 0) g = 0; else if (g > 1) g = 1;
          if (b < 0) b = 0; else if (b > 1) b = 1;
        }
        if (curveT) { r = curveT[(r * 255 + 0.5) | 0]; g = curveT[(g * 255 + 0.5) | 0]; b = curveT[(b * 255 + 0.5) | 0]; }

        if (hasHsl) {
          const hsl = rgbToHsl(r, g, b);
          if (hsl[1] > 0.02) {
            bandWeights(hsl[0], bw);
            let dh = 0, ds = 0, dl = 0;
            for (let k = 0; k < 8; k++) { const wk = bw[k]; if (wk) { dh += wk * hslH[k]; ds += wk * hslS[k]; dl += wk * hslL[k]; } }
            let nh = hsl[0] + dh; if (nh < 0) nh += 360; else if (nh >= 360) nh -= 360;
            const ns = Math.min(1, Math.max(0, hsl[1] * (1 + ds)));
            const nl = Math.min(1, Math.max(0, hsl[2] + dl));
            const o = hslToRgb(nh, ns, nl); r = o[0]; g = o[1]; b = o[2];
          }
        }

        if (needSat) {
          const Y = 0.299 * r + 0.587 * g + 0.114 * b;
          const chroma = Math.max(r, g, b) - Math.min(r, g, b);
          const f = 1 + sat + vib * (1 - Math.min(1, chroma * 1.6));
          r = Y + (r - Y) * f; g = Y + (g - Y) * f; b = Y + (b - Y) * f;
          if (r < 0) r = 0; else if (r > 1) r = 1;
          if (g < 0) g = 0; else if (g > 1) g = 1;
          if (b < 0) b = 0; else if (b > 1) b = 1;
        }

        if (needSplit) {
          const Y = 0.299 * r + 0.587 * g + 0.114 * b;
          const t = Math.min(1, Math.max(0, Y + bal * 0.4));
          const ws = (1 - t) * (1 - t), wh = t * t;
          r += (shRgb[0] - 0.5) * shK * ws + (hiRgb[0] - 0.5) * hiK * wh;
          g += (shRgb[1] - 0.5) * shK * ws + (hiRgb[1] - 0.5) * hiK * wh;
          b += (shRgb[2] - 0.5) * shK * ws + (hiRgb[2] - 0.5) * hiK * wh;
          if (r < 0) r = 0; else if (r > 1) r = 1;
          if (g < 0) g = 0; else if (g > 1) g = 1;
          if (b < 0) b = 0; else if (b > 1) b = 1;
        }

        if (useLut) {
          sampleLut(lut!, r, g, b, tmp);
          r += (tmp[0] - r) * la; g += (tmp[1] - g) * la; b += (tmp[2] - b) * la;
        }

        if (vg) {
          const dist = Math.hypot(x - cx, y - cy) * inv;
          const f = smooth(0.35, 1, dist);
          if (vg < 0) { const m = 1 + vg * 0.65 * f; r *= m; g *= m; b *= m; }
          else { const a = vg * 0.5 * f; r += (1 - r) * a; g += (1 - g) * a; b += (1 - b) * a; }
        }
        if (grain) {
          const Y = 0.299 * r + 0.587 * g + 0.114 * b;
          const n = (hash2(x, y) - 0.5) * 0.22 * grain * (0.35 + 0.65 * (1 - Math.abs(2 * Y - 1)));
          r += n; g += n; b += n;
        }

        dst[i] = r <= 0 ? 0 : r >= 1 ? 255 : (r * 255 + 0.5) | 0;
        dst[i + 1] = g <= 0 ? 0 : g >= 1 ? 255 : (g * 255 + 0.5) | 0;
        dst[i + 2] = b <= 0 ? 0 : b >= 1 ? 255 : (b * 255 + 0.5) | 0;
        dst[i + 3] = src[i + 3];
      }
    }
  };
}

// ---------- לוקים מובנים (נקודות התחלה כלליות, לא הלוקים של הצלמת) ----------
export interface StarterLook { id: string; name: string; hint: string; params: Partial<EditParams> }

/** בונה מערכי HSL מרשימת התאמות: [תחום, גוון, רוויה, בהירות] */
function hslOf(adj: [number, number, number, number][]): EditParams['hsl'] {
  const o = { h: Array(8).fill(0) as number[], s: Array(8).fill(0) as number[], l: Array(8).fill(0) as number[] };
  for (const [i, h, s, l] of adj) { o.h[i] = h; o.s[i] = s; o.l[i] = l; }
  return o;
}
const SCURVE = [{ x: 0, y: 0 }, { x: 0.25, y: 0.2 }, { x: 0.75, y: 0.8 }, { x: 1, y: 1 }];

export const STARTER_LOOKS: StarterLook[] = [
  { id: 'st_airy', name: 'בהיר ואוורירי', hint: 'חשיפה למעלה, צללים פתוחים', params: { exposure: 0.45, shadows: 40, highlights: -30, contrast: -14, fade: 16, vibrance: 12, temp: 4 } },
  { id: 'st_studio', name: 'סטודיו לבן', hint: 'רקעים לבנים נקיים', params: { exposure: 0.5, whites: 20, contrast: 10, saturation: -6, temp: -2 } },
  { id: 'st_cream', name: 'קרמי חם', hint: 'גוון חם ועור רך', params: { temp: 20, tint: 4, exposure: 0.1, shadows: 22, contrast: -8, saturation: -14, fade: 16, hsl: hslOf([[1, 0, -10, 12]]) } },
  { id: 'st_pastel', name: 'פסטל רך', hint: 'צבעים מעומעמים ובהירים', params: { exposure: 0.3, contrast: -24, saturation: -24, fade: 30, vibrance: 18, tint: 6, hsl: hslOf([[0, 0, 0, 12], [7, 0, 0, 14]]) } },
  { id: 'st_rose', name: 'ורוד עדין', hint: 'גוון ורדרד ורך', params: { tint: 14, temp: 6, exposure: 0.2, fade: 20, saturation: -8, hsl: hslOf([[0, 0, 12, 10], [7, 0, 16, 12]]) } },
  { id: 'st_matte', name: 'מט', hint: 'שחורים מורמים, צבע שקט', params: { contrast: -18, blacks: 30, fade: 50, saturation: -16 } },
  { id: 'st_clean', name: 'נקי וחד', hint: 'ניגודיות וצבע נקי', params: { contrast: 26, whites: 16, blacks: -14, vibrance: 22 } },
  { id: 'st_pop', name: 'צבעוני ושמח', hint: 'צבעים חיים, מתאים לילדים', params: { contrast: 16, vibrance: 28, saturation: 12, whites: 8, exposure: 0.1 } },
  { id: 'st_golden', name: 'שעת זהב', hint: 'חום וזהב בהיילייטס', params: { temp: 34, highlights: -20, shadows: 14, vibrance: 18, vignette: -22, hsl: hslOf([[2, -10, 16, 0]]) } },
  { id: 'st_autumn', name: 'סתיו', hint: 'כתומים וצהובים עשירים', params: { temp: 22, contrast: 14, vibrance: 14, hsl: hslOf([[1, 0, 22, 0], [2, -12, 16, 0], [3, -26, -22, 0]]) } },
  { id: 'st_sand', name: 'חול', hint: 'צבעי חול חמים ושקטים', params: { temp: 18, saturation: -18, contrast: 4, fade: 12, hsl: hslOf([[5, 0, -30, 0], [4, 0, -24, 0]]) } },
  { id: 'st_olive', name: 'זית טבעי', hint: 'ירוקים עמוקים ושקטים', params: { temp: 8, saturation: -10, contrast: 10, hsl: hslOf([[2, 0, -18, 0], [3, -20, -18, -10]]) } },
  { id: 'st_sky', name: 'ים ושמיים', hint: 'כחולים ותכלת חיים', params: { temp: -14, vibrance: 24, hsl: hslOf([[3, 12, 0, 0], [4, 0, 20, 0], [5, 0, 24, -10]]) } },
  { id: 'st_cine', name: 'קולנועי', hint: 'ירקרק בצללים וחם בעור', params: { contrast: 18, shadows: -8, saturation: -6, vignette: -18, curve: SCURVE, hsl: hslOf([[1, 0, 10, 4], [4, 12, 8, -6], [5, -10, 4, -8]]) } },
  { id: 'st_moody', name: 'חם וכהה', hint: 'אווירה חמה, שוליים כהים', params: { exposure: -0.4, contrast: 26, shadows: -16, temp: 14, saturation: -12, vignette: -40, curve: SCURVE } },
  { id: 'st_film', name: 'פילם', hint: 'מט עם גרעין וירוק מעומעם', params: { contrast: 12, fade: 32, temp: 8, tint: -5, saturation: -10, grain: 34, hsl: hslOf([[3, -16, -18, 0]]) } },
  { id: 'st_bw', name: 'שחור לבן רך', hint: 'מונוכרום עדין', params: { saturation: -100, contrast: 10, fade: 20 } },
  { id: 'st_bwc', name: 'שחור לבן עשיר', hint: 'ניגודיות גבוהה וגרעין', params: { saturation: -100, contrast: 40, blacks: -16, whites: 12, grain: 20 } },
];

export function paramsEqual(a: EditParams, b: EditParams): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
