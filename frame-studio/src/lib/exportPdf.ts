import { ALBUM_SIZES, type Album, type AlbumVersion, type NameDesign, type Photo, type Spread } from './types';
import { layoutOf } from './albumLayout';
import { canvasToBlob } from './images';

const INK = '#5B4636';

const blobOf = (p: Photo) => p.editedBlob ?? p.original ?? p.preview;

async function bitmapFor(cache: Map<string, ImageBitmap>, p: Photo): Promise<ImageBitmap> {
  const hit = cache.get(p.id);
  if (hit) return hit;
  const bmp = await createImageBitmap(blobOf(p));
  cache.set(p.id, bmp);
  return bmp;
}

/** מצייר תמונה במסגרת בדיוק כמו object-fit: cover + object-position + scale */
function drawCover(ctx: CanvasRenderingContext2D, bmp: ImageBitmap, x: number, y: number, w: number, h: number, fx = 50, fy = 50, zoom = 1) {
  const s = Math.max(w / bmp.width, h / bmp.height);
  const dw = bmp.width * s, dh = bmp.height * s;
  const dx = x + (w - dw) * (fx / 100);
  const dy = y + (h - dh) * (fy / 100);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const cx = x + w / 2, cy = y + h / 2;
  ctx.translate(cx, cy); ctx.scale(zoom, zoom); ctx.translate(-cx, -cy);
  ctx.drawImage(bmp, dx, dy, dw, dh);
  ctx.restore();
}

export async function renderSpread(sp: Spread, photos: Map<string, Photo>, wPx: number, hPx: number, cache: Map<string, ImageBitmap>): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas'); c.width = wPx; c.height = hPx;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = sp.bg ?? '#FBF9F6'; ctx.fillRect(0, 0, wPx, hPx);
  const rects = layoutOf(sp.layout).rects;
  for (let i = 0; i < rects.length; i++) {
    const pl = sp.slots[i]; const p = pl?.photoId ? photos.get(pl.photoId) : undefined;
    if (!p) continue;
    const r = rects[i];
    // כמו ב-SpreadView: x נמדד מימין הכפולה
    const x = (1 - r[0] - r[2]) * wPx;
    drawCover(ctx, await bitmapFor(cache, p), x, r[1] * hPx, r[2] * wPx, r[3] * hPx, pl.fx, pl.fy, pl.zoom);
  }
  if (sp.caption) {
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = `${Math.round(wPx * 0.016)}px "${sp.captionFont ?? 'Heebo'}", Heebo, sans-serif`;
    ctx.direction = 'rtl';
    ctx.fillText(sp.caption, wPx / 2, hPx * (1 - 0.022));
  }
  return c;
}

async function renderCover(album: Album, photos: Map<string, Photo>, designs: NameDesign[], wPx: number, hPx: number, cache: Map<string, ImageBitmap>) {
  const c = document.createElement('canvas'); c.width = wPx; c.height = hPx;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#F4EEE6'; ctx.fillRect(0, 0, wPx, hPx);
  const photo = album.coverPhotoId ? photos.get(album.coverPhotoId) : undefined;
  if (photo) drawCover(ctx, await bitmapFor(cache, photo), wPx * 0.07, hPx * 0.07, wPx * 0.86, hPx * 0.71);
  const d = designs.find((x) => x.id === album.coverNameDesignId);
  if (d) {
    const bmp = await createImageBitmap(d.png);
    const bw = wPx * 0.84, bh = hPx * 0.17;
    const s = Math.min(bw / bmp.width, bh / bmp.height);
    const t = document.createElement('canvas'); t.width = Math.round(bmp.width * s); t.height = Math.round(bmp.height * s);
    const tc = t.getContext('2d')!; tc.drawImage(bmp, 0, 0, t.width, t.height);
    tc.globalCompositeOperation = 'source-in'; tc.fillStyle = INK; tc.fillRect(0, 0, t.width, t.height);
    ctx.drawImage(t, (wPx - t.width) / 2, hPx * 0.97 - t.height);
  } else if (album.coverText) {
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.direction = 'rtl';
    ctx.font = `${Math.round(wPx * 0.05)}px Heebo, sans-serif`;
    ctx.fillText(album.coverText, wPx / 2, hPx * 0.93);
  }
  return c;
}

export interface ExportOpts { album: Album; version: AlbumVersion; photos: Map<string, Photo>; designs: NameDesign[]; mode: 'spreads' | 'pages'; dpi?: number; onProgress?: (i: number, n: number) => void }

/** PDF להדפסה בגודל המדויק (בלי בלידים). כריכה ראשונה, ואחריה כפולות או עמודים בודדים (ימין לשמאל). */
export async function exportAlbumPdf(o: ExportOpts): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const dpi = o.dpi ?? 150;
  const size = ALBUM_SIZES[o.album.sizeKey];
  const px = (cm: number) => Math.round((cm / 2.54) * dpi);
  const cache = new Map<string, ImageBitmap>();
  const total = o.version.spreads.length + 1;
  const pdf = new jsPDF({ unit: 'mm', format: [size.w * 10, size.h * 10], orientation: size.w > size.h ? 'landscape' : 'portrait', compress: true });

  const cover = await renderCover(o.album, o.photos, o.designs, px(size.w), px(size.h), cache);
  pdf.addImage(cover.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, size.w * 10, size.h * 10);
  o.onProgress?.(1, total);

  for (let i = 0; i < o.version.spreads.length; i++) {
    const sp = o.version.spreads[i];
    const c = await renderSpread(sp, o.photos, px(size.w * 2), px(size.h), cache);
    if (o.mode === 'spreads') {
      pdf.addPage([size.w * 20, size.h * 10], 'landscape');
      pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, size.w * 20, size.h * 10);
    } else {
      // עברית: העמוד הימני קודם
      const half = Math.round(c.width / 2);
      for (const side of ['right', 'left'] as const) {
        const part = document.createElement('canvas'); part.width = half; part.height = c.height;
        part.getContext('2d')!.drawImage(c, side === 'right' ? c.width - half : 0, 0, half, c.height, 0, 0, half, c.height);
        pdf.addPage([size.w * 10, size.h * 10], size.w > size.h ? 'landscape' : 'portrait');
        pdf.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, size.w * 10, size.h * 10);
      }
    }
    o.onProgress?.(i + 2, total);
    await new Promise((r) => setTimeout(r, 0));
  }
  cache.forEach((b) => b.close());
  return pdf.output('blob');
}

export { canvasToBlob };
