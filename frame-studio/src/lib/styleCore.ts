// למידת סגנון מזוגות "לפני / אחרי": מחשבים טבלת צבעים תלת-ממדית (LUT) שמתקרבת לעריכה של הצלמת.
// זה צבע וגוון כלליים בלבד. רטוש מקומי (עור, כתמים, חיתוך) לא נלמד ולא נעשה.
import { identityLut, type Lut } from './editCore';

export const SAMPLE_SIZE = 56; // כל תמונה מוקטנת לריבוע כזה לצורך הלמידה

export interface SamplePair { name: string; raw: Uint8ClampedArray; fin: Uint8ClampedArray }

/** מתאם פירסון בין הבהירות של שתי התמונות המוקטנות. נמוך = כנראה לא אותה תמונה / חתוכה */
export function lumaCorrelation(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  const n = a.length / 4;
  let sa = 0, sb = 0;
  const la = new Float32Array(n), lb = new Float32Array(n);
  for (let i = 0, p = 0; i < a.length; i += 4, p++) {
    la[p] = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
    lb[p] = 0.299 * b[i] + 0.587 * b[i + 1] + 0.114 * b[i + 2];
    sa += la[p]; sb += lb[p];
  }
  const ma = sa / n, mb = sb / n;
  let cov = 0, va = 0, vb = 0;
  for (let p = 0; p < n; p++) { const x = la[p] - ma, y = lb[p] - mb; cov += x * y; va += x * x; vb += y * y; }
  return va && vb ? cov / Math.sqrt(va * vb) : 0;
}

/** מחשב LUT מהזוגות. הנחת עבודה: אותו פריים בשתי הגרסאות. */
export function fitLut(pairs: SamplePair[], size = 17, lambdaScale = 0.3): Lut {
  const nodes = size * size * size;
  const sum = new Float64Array(nodes * 3);
  const wt = new Float64Array(nodes);
  const m = size - 1, nn = size * size;
  let samples = 0;
  for (const p of pairs) {
    for (let i = 0; i < p.raw.length; i += 4) {
      const r = p.raw[i] / 255, g = p.raw[i + 1] / 255, b = p.raw[i + 2] / 255;
      const dr = p.fin[i] / 255 - r, dg = p.fin[i + 1] / 255 - g, db = p.fin[i + 2] / 255 - b;
      const fr = r * m, fg = g * m, fb = b * m;
      let r0 = fr | 0, g0 = fg | 0, b0 = fb | 0;
      if (r0 >= m) r0 = m - 1; if (g0 >= m) g0 = m - 1; if (b0 >= m) b0 = m - 1;
      const tr = fr - r0, tg = fg - g0, tb = fb - b0;
      for (let c = 0; c < 8; c++) {
        const ir = c & 1, ig = (c >> 1) & 1, ib = (c >> 2) & 1;
        const w = (ir ? tr : 1 - tr) * (ig ? tg : 1 - tg) * (ib ? tb : 1 - tb);
        if (w <= 0) continue;
        const node = (r0 + ir) + (g0 + ig) * size + (b0 + ib) * nn;
        wt[node] += w; sum[node * 3] += w * dr; sum[node * 3 + 1] += w * dg; sum[node * 3 + 2] += w * db;
      }
      samples++;
    }
  }
  const avgW = samples / nodes;
  const lambda = Math.max(0.6, avgW * lambdaScale);
  let res = new Float32Array(nodes * 3);
  for (let n = 0; n < nodes; n++) if (wt[n] > 0) for (let c = 0; c < 3; c++) res[n * 3 + c] = sum[n * 3 + c] / wt[n];
  // החלקה: צמתים בלי דגימות מקבלים ערך מהשכנים, וצמתים עם מעט דגימות נמשכים לשכנים
  for (let it = 0; it < 28; it++) {
    const next = new Float32Array(nodes * 3);
    for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
      const n = r + g * size + b * nn;
      let cnt = 0;
      const acc = [0, 0, 0];
      const add = (rr: number, gg: number, bb: number) => {
        if (rr < 0 || gg < 0 || bb < 0 || rr > m || gg > m || bb > m) return;
        const k = (rr + gg * size + bb * nn) * 3;
        acc[0] += res[k]; acc[1] += res[k + 1]; acc[2] += res[k + 2]; cnt++;
      };
      add(r - 1, g, b); add(r + 1, g, b); add(r, g - 1, b); add(r, g + 1, b); add(r, g, b - 1); add(r, g, b + 1);
      for (let c = 0; c < 3; c++) {
        const nb = cnt ? acc[c] / cnt : 0;
        next[n * 3 + c] = (sum[n * 3 + c] + lambda * nb) / (wt[n] + lambda);
      }
    }
    res = next;
  }
  const lut = identityLut(size);
  for (let i = 0; i < lut.data.length; i++) lut.data[i] = Math.min(1, Math.max(0, lut.data[i] + res[i]));
  return lut;
}

export function applyLutRgba(lut: Lut, rgba: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  const n = lut.size, m = n - 1, nn = n * n, d = lut.data;
  for (let i = 0; i < rgba.length; i += 4) {
    const fr = (rgba[i] / 255) * m, fg = (rgba[i + 1] / 255) * m, fb = (rgba[i + 2] / 255) * m;
    let r0 = fr | 0, g0 = fg | 0, b0 = fb | 0;
    if (r0 >= m) r0 = m - 1; if (g0 >= m) g0 = m - 1; if (b0 >= m) b0 = m - 1;
    const tr = fr - r0, tg = fg - g0, tb = fb - b0;
    const i000 = (r0 + g0 * n + b0 * nn) * 3;
    for (let c = 0; c < 3; c++) {
      const a = i000 + c;
      const c00 = d[a] * (1 - tr) + d[a + 3] * tr;
      const c10 = d[a + n * 3] * (1 - tr) + d[a + n * 3 + 3] * tr;
      const c01 = d[a + nn * 3] * (1 - tr) + d[a + nn * 3 + 3] * tr;
      const c11 = d[a + nn * 3 + n * 3] * (1 - tr) + d[a + nn * 3 + n * 3 + 3] * tr;
      out[i + c] = ((c00 * (1 - tg) + c10 * tg) * (1 - tb) + (c01 * (1 - tg) + c11 * tg) * tb) * 255 + 0.5;
    }
    out[i + 3] = 255;
  }
  return out;
}

// ---------- מדידת שגיאה: CIE76 ממוצע ----------
function toLab(r: number, g: number, b: number): [number, number, number] {
  const f = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const R = f(r), G = f(g), B = f(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, Y = 0.2126 * R + 0.7152 * G + 0.0722 * B, Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const g3 = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = g3(X), fy = g3(Y), fz = g3(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export function meanDeltaE(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let s = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const A = toLab(a[i], a[i + 1], a[i + 2]), B = toLab(b[i], b[i + 1], b[i + 2]);
    s += Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); n++;
  }
  return n ? s / n : 0;
}

export interface StyleReport {
  used: number; skipped: string[];
  rawErr: number; styledErr: number; // ממוצע ΔE מול העריכה האמיתית (בבדיקה "אחד בחוץ")
  perPair: { name: string; raw: number; styled: number }[];
  loo: boolean;
}

/** בדיקת "אחד בחוץ": לומדים מכל הזוגות חוץ מאחד, ובודקים עליו. כך רואים אם הסגנון באמת קרוב. */
export function evaluateStyle(pairs: SamplePair[], size = 17): StyleReport {
  const rep: StyleReport = { used: pairs.length, skipped: [], rawErr: 0, styledErr: 0, perPair: [], loo: pairs.length >= 3 };
  if (!rep.loo) return rep;
  let sr = 0, ss = 0;
  for (let i = 0; i < pairs.length; i++) {
    const train = pairs.filter((_, k) => k !== i);
    const lut = fitLut(train, size);
    const styled = applyLutRgba(lut, pairs[i].raw);
    const raw = meanDeltaE(pairs[i].raw, pairs[i].fin), st = meanDeltaE(styled, pairs[i].fin);
    rep.perPair.push({ name: pairs[i].name, raw, styled: st });
    sr += raw; ss += st;
  }
  rep.rawErr = sr / pairs.length; rep.styledErr = ss / pairs.length;
  return rep;
}

// ---------- כמה סגנונות: מזהים את סוג התמונה לפי המקור, ולומדים לוק לכל סוג ----------
export interface StyleBundle {
  mean: number[]; std: number[]; // נרמול התכונות
  centroids: number[][]; // מרכזי הקבוצות (מנורמלים)
  luts: Lut[]; // לוק לכל קבוצה
  counts: number[];
}

/** תכונות של תמונת מקור: בהירות, ניגודיות, צבעוניות, חום וירוק. אלה מה שנדע גם על תמונה חדשה */
export function rawFeatures(rgba: Uint8ClampedArray): number[] {
  const n = rgba.length / 4;
  let sr = 0, sg = 0, sb = 0, sy = 0, sy2 = 0, sc = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    sr += r; sg += g; sb += b; sy += y; sy2 += y * y;
    sc += Math.max(r, g, b) - Math.min(r, g, b);
  }
  const mr = sr / n + 1, mg = sg / n + 1, mb = sb / n + 1, my = sy / n;
  return [my / 255, Math.sqrt(Math.max(0, sy2 / n - my * my)) / 255, sc / n / 255, Math.log(mr / mb), Math.log(mg / ((mr + mb) / 2))];
}

export function dist2(a: number[], b: number[]) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return s; }

export function kmeans(X: number[][], k: number): { cent: number[][]; label: number[] } {
  // אתחול: הנקודה הרחוקה ביותר מהקודמות (דטרמיניסטי)
  const cent: number[][] = [X[0].slice()];
  while (cent.length < k) {
    let best = -1, bd = -1;
    X.forEach((x, i) => { const d = Math.min(...cent.map((c) => dist2(x, c))); if (d > bd) { bd = d; best = i; } });
    cent.push(X[best].slice());
  }
  let label = new Array(X.length).fill(0);
  for (let it = 0; it < 30; it++) {
    label = X.map((x) => { let b = 0, bd = Infinity; cent.forEach((c, j) => { const d = dist2(x, c); if (d < bd) { bd = d; b = j; } }); return b; });
    for (let j = 0; j < k; j++) {
      const m = X.filter((_, i) => label[i] === j);
      if (m.length) cent[j] = cent[j].map((_, d) => m.reduce((s, x) => s + x[d], 0) / m.length);
    }
  }
  return { cent, label };
}

export function learnBundle(pairs: SamplePair[], k: number, size = 17): StyleBundle {
  const F = pairs.map((p) => rawFeatures(p.raw));
  const dim = F[0].length;
  const mean = Array.from({ length: dim }, (_, d) => F.reduce((s, f) => s + f[d], 0) / F.length);
  const std = Array.from({ length: dim }, (_, d) => Math.sqrt(F.reduce((s, f) => s + (f[d] - mean[d]) ** 2, 0) / F.length) || 1);
  const X = F.map((f) => f.map((v, d) => (v - mean[d]) / std[d]));
  const kk = Math.max(1, Math.min(k, pairs.length));
  let { cent, label } = kmeans(X, kk);
  // קבוצות קטנות מדי (פחות משני זוגות) מתמזגות עם הקרובה אליהן
  for (let guard = 0; guard < kk; guard++) {
    const counts = cent.map((_, j) => label.filter((l) => l === j).length);
    const small = counts.findIndex((c, j) => c < 2 && cent.length > 1 && j >= 0);
    if (small < 0) break;
    const others = cent.map((c, j) => ({ j, d: dist2(c, cent[small]) })).filter((o) => o.j !== small).sort((a, b) => a.d - b.d);
    label = label.map((l) => (l === small ? others[0].j : l));
    cent = cent.filter((_, j) => j !== small);
    label = label.map((l) => (l > small ? l - 1 : l));
  }
  const luts = cent.map((_, j) => fitLut(pairs.filter((_, i) => label[i] === j), size));
  const counts = cent.map((_, j) => label.filter((l) => l === j).length);
  return { mean, std, centroids: cent, luts, counts };
}

export function chooseStyle(b: StyleBundle, feat: number[]): number {
  const x = feat.map((v, d) => (v - b.mean[d]) / b.std[d]);
  let best = 0, bd = Infinity;
  b.centroids.forEach((c, j) => { const d = dist2(x, c); if (d < bd) { bd = d; best = j; } });
  return best;
}

export interface BundleReport { k: number; rawErr: number; err: number; byK: { k: number; err: number }[] }

/** בוחר כמה סגנונות כדאי (1 עד 4) לפי בדיקת "אחד בחוץ" אמיתית: זיהוי הסוג ואז הלוק שלו */
export function evaluateBundle(pairs: SamplePair[], maxK = 4, size = 17): BundleReport {
  const byK: { k: number; err: number }[] = [];
  let rawErr = 0;
  for (const p of pairs) rawErr += meanDeltaE(p.raw, p.fin);
  rawErr /= pairs.length;
  const top = Math.max(1, Math.min(maxK, Math.floor(pairs.length / 4)));
  for (let k = 1; k <= top; k++) {
    let s = 0;
    for (let i = 0; i < pairs.length; i++) {
      const train = pairs.filter((_, j) => j !== i);
      const b = learnBundle(train, k, size);
      const j = chooseStyle(b, rawFeatures(pairs[i].raw));
      s += meanDeltaE(applyLutRgba(b.luts[j], pairs[i].raw), pairs[i].fin);
    }
    byK.push({ k, err: s / pairs.length });
  }
  // מעדיפים פחות סגנונות, אלא אם יש שיפור של לפחות 8%
  let best = byK[0];
  for (const c of byK) if (c.err < best.err * 0.92) best = c;
  return { k: best.k, rawErr, err: best.err, byK };
}

// ---------- שמירה וקריאה ----------
export interface BundleMeta { kind: 'bundle'; size: number; k: number; mean: number[]; std: number[]; centroids: number[][]; counts: number[]; pairs: number }

export function serializeBundle(b: StyleBundle, pairs: number): { meta: BundleMeta; data: Float32Array } {
  const size = b.luts[0].size, per = size ** 3 * 3;
  const data = new Float32Array(per * b.luts.length);
  b.luts.forEach((l, j) => data.set(l.data, j * per));
  return { meta: { kind: 'bundle', size, k: b.luts.length, mean: b.mean, std: b.std, centroids: b.centroids, counts: b.counts, pairs }, data };
}

export function deserializeBundle(meta: BundleMeta, buf: ArrayBuffer): StyleBundle {
  const all = new Float32Array(buf), per = meta.size ** 3 * 3;
  const luts: Lut[] = [];
  for (let j = 0; j < meta.k; j++) luts.push({ size: meta.size, data: all.slice(j * per, (j + 1) * per) });
  return { mean: meta.mean, std: meta.std, centroids: meta.centroids, counts: meta.counts, luts };
}

/** כמו evaluateBundle, אבל מחזיר שליטה לדפדפן בין הצעדים ומדווח התקדמות (בשביל מסך עם פס התקדמות) */
export async function evaluateBundleAsync(pairs: SamplePair[], maxK = 4, size = 17, onStep?: (done: number, total: number) => void): Promise<BundleReport> {
  const byK: { k: number; err: number }[] = [];
  let rawErr = 0;
  for (const p of pairs) rawErr += meanDeltaE(p.raw, p.fin);
  rawErr /= pairs.length;
  const top = Math.max(1, Math.min(maxK, Math.floor(pairs.length / 4)));
  let step = 0;
  for (let k = 1; k <= top; k++) {
    let s = 0;
    for (let i = 0; i < pairs.length; i++) {
      const b = learnBundle(pairs.filter((_, j) => j !== i), k, size);
      s += meanDeltaE(applyLutRgba(b.luts[chooseStyle(b, rawFeatures(pairs[i].raw))], pairs[i].raw), pairs[i].fin);
      onStep?.(++step, top * pairs.length);
      await new Promise((r) => setTimeout(r, 0));
    }
    byK.push({ k, err: s / pairs.length });
  }
  let best = byK[0];
  for (const c of byK) if (c.err < best.err * 0.92) best = c;
  return { k: best.k, rawErr, err: best.err, byK };
}
