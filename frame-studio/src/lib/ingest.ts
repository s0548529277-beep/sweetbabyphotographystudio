import { db } from './db';
import { prepareImage, uid } from './images';
import type { Photo } from './types';

export interface IngestProgress { done: number; total: number; current?: string }

/** קולט קבצי תמונה: יוצר תמונות ממוזערות, מחשב חדות ובוחן דמיון */
export async function ingestFiles(
  clientId: string,
  files: { file: Blob; name: string }[],
  onProgress?: (p: IngestProgress) => void,
  opts: { keepOriginal?: boolean } = { keepOriginal: true },
): Promise<number> {
  const existing = await db.photos.where('clientId').equals(clientId).count();
  let order = existing;
  let done = 0;
  for (const { file, name } of files) {
    onProgress?.({ done, total: files.length, current: name });
    try {
      const prep = await prepareImage(file);
      const photo: Photo = {
        id: uid('ph'), clientId, name, order: order++,
        w: prep.w, h: prep.h, thumb: prep.thumb, preview: prep.preview,
        original: opts.keepOriginal ? file : undefined,
        sharp: prep.analysis.sharpRaw, hash: prep.analysis.hash, luma: prep.analysis.luma,
        cull: 'new', cullAuto: true, inSelection: false, heart: false,
      };
      await db.photos.add(photo);
    } catch (e) {
      console.warn('דילגתי על קובץ שלא נקרא', name, e);
    }
    done++;
    // מאפשר לדפדפן לצייר בין קבצים
    if (done % 3 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  onProgress?.({ done, total: files.length });
  return done;
}
