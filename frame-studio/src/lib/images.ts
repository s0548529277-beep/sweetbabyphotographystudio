import { useEffect, useState } from 'react';
import type { Photo } from './types';

export const uid = (p = 'id') => `${p}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

function canvasToBlob(c: HTMLCanvasElement | OffscreenCanvas, type = 'image/jpeg', q = 0.85): Promise<Blob> {
  if ('convertToBlob' in c) return (c as OffscreenCanvas).convertToBlob({ type, quality: q });
  return new Promise((res, rej) => (c as HTMLCanvasElement).toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), type, q));
}

export async function loadBitmap(blob: Blob): Promise<ImageBitmap> {
  return await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
}

function resizeTo(bmp: ImageBitmap, maxSide: number): HTMLCanvasElement {
  const r = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * r));
  c.height = Math.max(1, Math.round(bmp.height * r));
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

export interface Analysis { sharpRaw: number; hash: string; luma: number }

/** ציון חדות (שונות לפלסיאן), dHash ובהירות, על גרסה מוקטנת */
export function analyze(bmp: ImageBitmap): Analysis {
  const c = resizeTo(bmp, 320);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const { width: w, height: h } = c;
  const data = ctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    g[p] = v; sum += v;
  }
  // Laplacian variance
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      s += lap; s2 += lap * lap; n++;
    }
  }
  const sharpRaw = s2 / n - (s / n) * (s / n);
  // dHash 17x16 -> 256 ביט (64 תווי hex). גדול מספיק כדי להבדיל בין תנוחות על רקע אחיד
  const HW = 17, HH = 16;
  const dc = document.createElement('canvas'); dc.width = HW; dc.height = HH;
  const dctx = dc.getContext('2d', { willReadFrequently: true })!;
  dctx.imageSmoothingQuality = 'high';
  dctx.drawImage(c, 0, 0, HW, HH);
  const dd = dctx.getImageData(0, 0, HW, HH).data;
  const gray = (x: number, y: number) => { const k = (y * HW + x) * 4; return 0.299 * dd[k] + 0.587 * dd[k + 1] + 0.114 * dd[k + 2]; };
  let bits = '';
  for (let y = 0; y < HH; y++) for (let x = 0; x < HH; x++) bits += gray(x, y) > gray(x + 1, y) ? '1' : '0';
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return { sharpRaw, hash: hex, luma: sum / (w * h) };
}

export function hamming(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

export interface Prepared {
  w: number; h: number; thumb: Blob; preview: Blob; analysis: Analysis;
}

export async function prepareImage(file: Blob): Promise<Prepared> {
  const bmp = await loadBitmap(file);
  const analysis = analyze(bmp);
  const thumb = await canvasToBlob(resizeTo(bmp, 480), 'image/jpeg', 0.8);
  const preview = await canvasToBlob(resizeTo(bmp, 1600), 'image/jpeg', 0.86);
  const out = { w: bmp.width, h: bmp.height, thumb, preview, analysis };
  bmp.close();
  return out;
}

// ---------- כתובות לתצוגה (עם מטמון) ----------
const cache = new Map<string, string>();
export function urlFor(id: string, kind: string, blob?: Blob): string | undefined {
  if (!blob) return undefined;
  const key = `${id}:${kind}`;
  let u = cache.get(key);
  if (!u) { u = URL.createObjectURL(blob); cache.set(key, u); }
  return u;
}
export function dropUrl(id: string, kind?: string) {
  for (const k of [...cache.keys()]) {
    if (k.startsWith(id + ':') && (!kind || k.endsWith(':' + kind))) { URL.revokeObjectURL(cache.get(k)!); cache.delete(k); }
  }
}
export const thumbUrl = (p: Photo) => urlFor(p.id, 'thumb', p.thumb);
export const previewUrl = (p: Photo) => urlFor(p.id, 'preview', p.preview);

/** כתובת זמנית ל-Blob בודד (נמחקת בעת הסרה) */
export function useBlobUrl(blob?: Blob | null): string | undefined {
  const [u, setU] = useState<string>();
  useEffect(() => {
    if (!blob) { setU(undefined); return; }
    const url = URL.createObjectURL(blob);
    setU(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return u;
}

export async function fetchBlob(url: string): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok) throw new Error('fetch ' + url);
  return await r.blob();
}

export function blobToDataURL(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result as string);
    fr.onerror = rej;
    fr.readAsDataURL(b);
  });
}

type ClaudeHost = { use?: (n: string) => Promise<{ save: (r: { filename: string; data: Blob }) => Promise<unknown> } | null> };

export function download(blob: Blob, name: string) {
  // בתוך המארח (תצוגה מקדימה) הורדה ישירה חסומה, ולכן עוברים דרך היכולת שלו
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (host?.use) {
    host.use('downloads').then((d) => { if (d) return d.save({ filename: name, data: blob }); }).catch(() => undefined);
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

/** העתקה ללוח שלא נכשלת בשקט: קודם API מודרני, ואחר כך טקסט נסתר */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* ממשיכים */ }
  try {
    const t = document.createElement('textarea');
    t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}

export { canvasToBlob };
