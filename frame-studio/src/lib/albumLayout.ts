import type { AlbumSizeKey, Photo, Spread } from './types';
import { ALBUM_SIZES } from './types';
import { uid } from './images';

/** ריבוע בתוך כפולה (0 עד 1 מרוחב וגובה הכפולה). כפולה = שני עמודים. */
export type Rect = [number, number, number, number];
export interface LayoutDef { key: string; name: string; rects: Rect[] }

export const LAYOUTS: LayoutDef[] = [
  { key: 'full', name: 'תמונה על כל הכפולה', rects: [[0, 0, 1, 1]] },
  { key: 'wide', name: 'תמונה רחבה עם שוליים', rects: [[0.06, 0.1, 0.88, 0.8]] },
  { key: 'twoPage', name: 'שתי תמונות, אחת בכל עמוד', rects: [[0.05, 0.08, 0.41, 0.84], [0.54, 0.08, 0.41, 0.84]] },
  { key: 'bigLeft', name: 'גדולה ושתיים קטנות', rects: [[0.04, 0.06, 0.44, 0.88], [0.52, 0.06, 0.44, 0.43], [0.52, 0.51, 0.44, 0.43]] },
  { key: 'bigRight', name: 'שתיים קטנות וגדולה', rects: [[0.52, 0.06, 0.44, 0.88], [0.04, 0.06, 0.44, 0.43], [0.04, 0.51, 0.44, 0.43]] },
  { key: 'three', name: 'שלוש עומדות', rects: [[0.04, 0.1, 0.44, 0.8], [0.52, 0.1, 0.215, 0.8], [0.745, 0.1, 0.215, 0.8]] },
  { key: 'four', name: 'ארבע תמונות', rects: [[0.04, 0.06, 0.44, 0.43], [0.04, 0.51, 0.44, 0.43], [0.52, 0.06, 0.44, 0.43], [0.52, 0.51, 0.44, 0.43]] },
  { key: 'fourRow', name: 'ארבע בשורה', rects: [[0.04, 0.2, 0.22, 0.6], [0.28, 0.2, 0.22, 0.6], [0.5, 0.2, 0.22, 0.6], [0.74, 0.2, 0.22, 0.6]] },
  { key: 'mosaic', name: 'פסיפס', rects: [[0.04, 0.06, 0.3, 0.88], [0.36, 0.06, 0.28, 0.43], [0.36, 0.51, 0.28, 0.43], [0.66, 0.06, 0.3, 0.88]] },
];
export const layoutOf = (key: string) => LAYOUTS.find((l) => l.key === key) ?? LAYOUTS[2];

export function rectAspect(r: Rect, size: AlbumSizeKey): number {
  const s = ALBUM_SIZES[size];
  return (r[2] * 2 * s.w) / (r[3] * s.h);
}

const crop = (photoAspect: number, slotAspect: number) => Math.abs(Math.log(slotAspect / photoAspect));

function bestLayout(photos: Photo[], size: AlbumSizeKey, avoid: string | null) {
  const k = photos.length;
  let best: { l: LayoutDef; score: number } | null = null;
  for (const l of LAYOUTS) {
    if (l.rects.length !== k) continue;
    let score = 0;
    l.rects.forEach((r, i) => { score += crop(photos[i].w / photos[i].h, rectAspect(r, size)); });
    if (l.key === avoid) score += 0.5;
    if (!best || score < best.score) best = { l, score };
  }
  return best?.l ?? LAYOUTS[2];
}

/** פריסה אוטומטית: מחלקת את התמונות שנבחרו לכפולות לפי היחס ולפי מספר העמודים בחבילה */
export function autoLayout(photos: Photo[], size: AlbumSizeKey, pages: number): Spread[] {
  const spreadsTarget = Math.max(1, Math.round(pages / 2));
  const list = [...photos];
  const spreads: Spread[] = [];
  let avoid: string | null = null;
  let i = 0;
  while (i < list.length) {
    const spreadsLeft = Math.max(1, spreadsTarget - spreads.length);
    const remaining = list.length - i;
    let k = Math.round(remaining / spreadsLeft);
    k = Math.min(4, Math.max(1, k));
    const first = list[i];
    // תמונה פנורמית אחת: כפולה שלמה
    if (first.w / first.h > 1.55 || (spreads.length % 6 === 5 && first.w >= first.h && k <= 2)) k = 1;
    const chunk = list.slice(i, i + k);
    const layout = bestLayout(chunk, size, avoid);
    avoid = layout.key;
    spreads.push({
      id: uid('sp'),
      layout: layout.key,
      slots: chunk.map((p) => ({ photoId: p.id })),
    });
    i += k;
  }
  // אם נשארו כפולות מעבר ליעד, עדיין מוצגות כולן (הצלמת מחליטה)
  return spreads;
}

export function emptySpread(layout = 'twoPage'): Spread {
  return { id: uid('sp'), layout, slots: layoutOf(layout).rects.map(() => ({ photoId: null })) };
}

/** מחליף פריסה ושומר את התמונות הקיימות בסדר */
export function changeLayout(sp: Spread, layout: string): Spread {
  const rects = layoutOf(layout).rects;
  const ids = sp.slots.map((s) => s.photoId).filter(Boolean) as string[];
  const slots = rects.map((_, i) => ({ photoId: ids[i] ?? null }));
  return { ...sp, layout, slots };
}
