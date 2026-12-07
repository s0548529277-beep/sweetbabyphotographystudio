import { db } from './db';
import { parseCube, resampleLut, type Lut } from './editCore';
import { uid } from './images';
import { deserializeBundle, serializeBundle, type StyleBundle } from './styleCore';
import type { LookAsset } from './types';

export const MY_LOOKS_GROUP = 'הלוקים שלי';
export const LEARNED_GROUP = 'הסגנון שלי';
const MAX_SIZE = 33;

const cache = new Map<string, Lut>();

export function lutOfAsset(a: LookAsset): Lut {
  let l = cache.get(a.id);
  if (!l) { l = { size: a.size, data: new Float32Array(a.data), title: a.name }; cache.set(a.id, l); }
  return l;
}

export function assetFromLut(lut: Lut, name: string, group: string): LookAsset {
  const small = lut.size > MAX_SIZE ? resampleLut(lut, MAX_SIZE) : lut;
  const copy = new Float32Array(small.data); // עותק, כדי שה-ArrayBuffer יהיה נפרד
  return { id: uid('lk'), name, group, size: small.size, data: copy.buffer as ArrayBuffer, createdAt: Date.now() };
}

/** טוען קבצי CUBE. מחזיר כמה נקלטו וכמה נכשלו (עם הסיבה). */
export async function importCubeFiles(files: File[], group = MY_LOOKS_GROUP): Promise<{ ok: number; bad: string[] }> {
  const existing = await db.looks.where('group').equals(group).toArray();
  let ok = 0;
  const bad: string[] = [];
  for (const f of files) {
    try {
      const lut = parseCube(await f.text());
      const name = f.name.replace(/\.cube$/i, '').trim();
      const prev = existing.find((e) => e.name === name);
      const asset = assetFromLut(lut, name, group);
      if (prev) { asset.id = prev.id; cache.delete(prev.id); }
      await db.looks.put(asset);
      ok++;
    } catch (e) {
      bad.push(`${f.name}: ${(e as Error).message}`);
    }
  }
  return { ok, bad };
}

export async function deleteLook(id: string) {
  cache.delete(id);
  await db.looks.delete(id);
}

const bundleCache = new Map<string, StyleBundle>();
export const isBundleAsset = (a: LookAsset) => a.meta?.kind === 'bundle';

export function bundleOfAsset(a: LookAsset): StyleBundle {
  let b = bundleCache.get(a.id);
  if (!b) { b = deserializeBundle(a.meta!, a.data); bundleCache.set(a.id, b); }
  return b;
}

export function assetFromBundle(b: StyleBundle, name: string, pairs: number): LookAsset {
  const { meta, data } = serializeBundle(b, pairs);
  return { id: uid('lk'), name, group: LEARNED_GROUP, size: meta.size, data: data.buffer as ArrayBuffer, meta, createdAt: Date.now() };
}

/** מזהה לוק של סגנון שנלמד: "<מזהה הסגנון>#<מספר הסוג>". לוק רגיל הוא רק המזהה. */
export const styleLookId = (assetId: string, cluster: number) => `${assetId}#${cluster}`;

export function resolveLook(assets: LookAsset[], lookId: string | null): Lut | null {
  if (!lookId) return null;
  const [id, c] = lookId.split('#');
  const a = assets.find((x) => x.id === id);
  if (!a) return null;
  if (isBundleAsset(a)) {
    const b = bundleOfAsset(a);
    return b.luts[Math.min(Math.max(0, Number(c) || 0), b.luts.length - 1)];
  }
  return lutOfAsset(a);
}
