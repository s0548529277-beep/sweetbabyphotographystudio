import { db } from './db';
import { uid } from './images';
import type { ActivityEntry, Client, Payment, StageNo } from './types';

export async function patchClient(id: string, patch: Partial<Client> | ((c: Client) => Partial<Client>)) {
  await db.transaction('rw', db.clients, async () => {
    const c = await db.clients.get(id);
    if (!c) return;
    const p = typeof patch === 'function' ? patch(c) : patch;
    await db.clients.put({ ...c, ...p });
  });
}

export function log(c: Client, text: string, who: ActivityEntry['who'] = 'studio'): ActivityEntry[] {
  return [{ at: Date.now(), text, who }, ...c.activity].slice(0, 80);
}

export async function goStage(id: string, stage: StageNo, text?: string, extra: Partial<Client> = {}) {
  await patchClient(id, (c) => ({ ...extra, stage, activity: text ? log(c, text) : c.activity }));
}

export async function setPayment(id: string, payId: string, status: Payment['status'], method?: string) {
  await patchClient(id, (c) => ({
    payments: c.payments.map((p) => (p.id === payId ? { ...p, status, paidAt: status === 'paid' ? Date.now() : undefined, method: method ?? p.method } : p)),
    activity: log(c, status === 'paid' ? 'תשלום סומן כשולם' : 'תשלום סומן כממתין'),
  }));
}

export async function addPayment(id: string, p: Omit<Payment, 'id'>) {
  await patchClient(id, (c) => ({ payments: [...c.payments, { ...p, id: uid('pay') }], activity: log(c, `נוסף חיוב: ${p.label}`) }));
}

import { autoLayout } from './albumLayout';
import type { Album } from './types';

/** יוצר אלבום ללקוחה מהתמונות שבחרה (או מכל מאגר הבחירה אם לא סימנה כלום) */
export async function ensureAlbum(c: Client): Promise<Album> {
  const existing = await db.albums.where('clientId').equals(c.id).first();
  if (existing) return existing;
  const all = await db.photos.where('clientId').equals(c.id).sortBy('order');
  let picked = all.filter((p) => p.heart);
  if (!picked.length) picked = all.filter((p) => p.inSelection);
  const size = c.type === 'newborn' ? '25x25' : '30x30';
  const album: Album = {
    id: uid('al'), clientId: c.id, sizeKey: size, coverText: c.name, coverPhotoId: picked[0]?.id ?? null, updatedAt: Date.now(),
    versions: [{ n: 1, createdAt: Date.now(), status: 'draft', spreads: autoLayout(picked, size, c.pkg.albumPages) }],
  };
  await db.albums.put(album);
  return album;
}
