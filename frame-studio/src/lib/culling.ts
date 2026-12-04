import { db } from './db';
import type { Photo } from './types';
import { hamming } from './images';

export interface CullSettings {
  /** מתחת ליחס הזה מהחציון = מטושטשת */
  blurRatio: number;
  /** בין blurRatio לערך הזה = "קצת רכה" */
  softRatio: number;
  /** מרחק האש מקסימלי להיחשב כפולה (מתוך 256) */
  dupDistance: number;
  /** כמה תמונות רצופות אחורה/קדימה מושוות לכפילות */
  window: number;
}
export const DEFAULT_CULL: CullSettings = { blurRatio: 0.28, softRatio: 0.55, dupDistance: 12, window: 8 };

type Draft = Pick<Photo, 'id' | 'name' | 'order' | 'hash' | 'sharp' | 'luma'>;

export interface CullResult {
  id: string;
  cull: Photo['cull'];
  cullReason?: string;
  groupId?: string;
  groupBest?: boolean;
}

const short = (name: string) => name.replace(/\.[^.]+$/, '').replace(/^IMG_/i, '');

/** חישוב ממליץ בלבד: אף תמונה לא נמחקת, ואפשר לשנות כל החלטה ידנית */
export function runCulling(photos: Draft[], s: CullSettings = DEFAULT_CULL): CullResult[] {
  const sorted = [...photos].sort((a, b) => a.order - b.order);
  const sharps = sorted.map((p) => p.sharp).sort((a, b) => a - b);
  const median = sharps.length ? sharps[Math.floor(sharps.length / 2)] : 1;

  // קבוצות כפולות: כל תמונה מושווית ל"עוגן" של קבוצה אחרונה בתוך חלון רצף.
  // השוואה לעוגן (ולא לכל חבר) מונעת שרשור של תמונות שונות לקבוצה אחת.
  const groups = new Map<string, Draft[]>();
  const open: { id: string; anchor: Draft; last: number }[] = [];
  sorted.forEach((p, idx) => {
    let hit: (typeof open)[number] | undefined;
    let bestD = Infinity;
    for (const g of open) {
      if (idx - g.last > s.window) continue;
      const d = hamming(g.anchor.hash, p.hash);
      if (d <= s.dupDistance && d < bestD) { bestD = d; hit = g; }
    }
    if (hit) { groups.get(hit.id)!.push(p); hit.last = idx; }
    else { open.push({ id: p.id, anchor: p, last: idx }); groups.set(p.id, [p]); }
  });

  const results = new Map<string, CullResult>();
  for (const [gid, members] of groups) {
    const isGroup = members.length > 1;
    const best = [...members].sort((a, b) => b.sharp - a.sharp)[0];
    for (const p of members) {
      const rel = median ? p.sharp / median : 1;
      const r: CullResult = { id: p.id, cull: 'keep' };
      if (isGroup) { r.groupId = gid; r.groupBest = p.id === best.id; }
      if (rel < s.blurRatio) { r.cull = 'reject'; r.cullReason = 'מטושטשת'; }
      else if (isGroup && p.id !== best.id) {
        r.cull = 'reject'; r.cullReason = `דומה מאוד · נשארת ${short(best.name)}`;
      } else if (rel < s.softRatio) { r.cull = 'maybe'; r.cullReason = 'קצת רכה, שווה מבט'; }
      else if (p.luma < 38) { r.cull = 'maybe'; r.cullReason = 'כהה מדי'; }
      else if (p.luma > 235) { r.cull = 'maybe'; r.cullReason = 'בהירה מדי'; }
      else if (isGroup && p.id === best.id) r.cullReason = 'הכי טובה מהרצף';
      results.set(p.id, r);
    }
  }
  return photos.map((p) => results.get(p.id)!);
}

/** מריץ סינון על כל התמונות של לקוחה ושומר. החלטות ידניות לא נדרסות. */
export async function cullClient(clientId: string, s: CullSettings = DEFAULT_CULL, overrideManual = false) {
  const photos = await db.photos.where('clientId').equals(clientId).toArray();
  const res = runCulling(photos, s);
  await db.transaction('rw', db.photos, async () => {
    for (const r of res) {
      const p = photos.find((x) => x.id === r.id)!;
      if (!p.cullAuto && !overrideManual && p.cull !== 'new') continue;
      await db.photos.update(r.id, {
        cull: r.cull, cullReason: r.cullReason, groupId: r.groupId, groupBest: r.groupBest, cullAuto: true,
      });
    }
  });
  return res;
}

export function cullSummary(photos: Photo[]) {
  const c = { keep: 0, maybe: 0, reject: 0, new: 0 } as Record<Photo['cull'], number>;
  photos.forEach((p) => c[p.cull]++);
  return c;
}
