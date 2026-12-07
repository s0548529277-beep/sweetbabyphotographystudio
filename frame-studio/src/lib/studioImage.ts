import { canvasToBlob } from './images';

export interface Decoded { w: number; h: number; data: ImageData }

/** מפענח תמונה לגודל מקסימלי נתון (הצלע הארוכה) ומחזיר פיקסלים */
export async function decodeToImageData(blob: Blob, maxSide: number): Promise<Decoded> {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const r = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * r)), h = Math.max(1, Math.round(bmp.height * r));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return { w, h, data: ctx.getImageData(0, 0, w, h) };
}

export function scaleImageData(src: Decoded, maxSide: number): Decoded {
  const r = Math.min(1, maxSide / Math.max(src.w, src.h));
  if (r >= 1) return src;
  const w = Math.max(1, Math.round(src.w * r)), h = Math.max(1, Math.round(src.h * r));
  const a = document.createElement('canvas'); a.width = src.w; a.height = src.h;
  a.getContext('2d')!.putImageData(src.data, 0, 0);
  const b = document.createElement('canvas'); b.width = w; b.height = h;
  const bc = b.getContext('2d', { willReadFrequently: true })!;
  bc.imageSmoothingQuality = 'high';
  bc.drawImage(a, 0, 0, w, h);
  return { w, h, data: bc.getImageData(0, 0, w, h) };
}

export async function imageDataToBlob(d: ImageData, type = 'image/jpeg', q = 0.92): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = d.width; c.height = d.height;
  c.getContext('2d')!.putImageData(d, 0, 0);
  return canvasToBlob(c, type, q);
}

/** ריבוע קטן (למידת סגנון): מכווץ את כל התמונה לריבוע בגודל קבוע, בלי לשמור יחס */
export async function decodeSquare(blob: Blob, side: number): Promise<Uint8ClampedArray> {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const c = document.createElement('canvas');
  c.width = side; c.height = side;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, side, side);
  bmp.close();
  return ctx.getImageData(0, 0, side, side).data;
}
