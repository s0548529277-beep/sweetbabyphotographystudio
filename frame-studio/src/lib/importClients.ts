import { db } from './db';
import { DEFAULT_CONTRACTS } from './content';
import { uid } from './images';
import { makeCode } from './logic';
import type { ActivityEntry, Client, PackageDef, Payment, ShootType } from './types';

// ייבוא לקוחות ממאגר מוכן (קובץ JSON). מזהה יציב לכל שורה, כך שאפשר להריץ שוב בלי כפילויות
// ובלי לדרוס עריכות שכבר נעשו במערכת.

export interface BundlePackage extends Partial<PackageDef> { id: string; name: string; defaults?: string[]; note?: string }
export interface BundleClient {
  key: string; name: string; phone?: string; email?: string; type: ShootType; packageId: string; priceOverride?: number;
  photosToSelect?: number; shootDate?: string | null; shootTime?: string | null; stage: number; done: boolean; statusLabel?: string;
  payments?: { label: string; amount: number; status: 'paid' | 'due'; kind: Payment['kind']; paidAt?: string }[];
  signedAt?: string | null; contractSentAt?: string | null; notes?: string;
  activity?: { date: string; text: string }[]; flags?: string[]; source?: 'website' | 'gmail'; lead?: boolean; birthBasket?: boolean;
}
export interface BundleLead {
  key: string; name: string; phone?: string; email?: string; type: ShootType; topicLabel?: string; statusLabel?: string;
  notes?: string; createdAt?: string; via?: string;
}
export interface ClientBundle {
  kind: 'frame-clients-import'; version: number; packages: BundlePackage[]; clients: BundleClient[]; leads: BundleLead[];
}
export interface ImportResult { clients: number; leads: number; skipped: number; packages: number; flagged: number }

const ts = (d?: string | null) => (d ? Date.parse(`${d}T12:00:00`) || undefined : undefined);

function stableId(prefix: string, key: string): string {
  let h = 5381;
  for (const ch of key) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0;
  return `${prefix}_i${h.toString(36)}`;
}

function contractFor(type: ShootType): string {
  const t = DEFAULT_CONTRACTS.find((c) => c.types.includes(type)) ?? DEFAULT_CONTRACTS[0];
  return t.id;
}

export async function importClientBundle(bundle: ClientBundle): Promise<ImportResult> {
  const res: ImportResult = { clients: 0, leads: 0, skipped: 0, packages: 0, flagged: 0 };
  const pkgs = new Map<string, PackageDef>();
  for (const p of bundle.packages) {
    const full: PackageDef = {
      id: p.id, name: p.name, price: p.price ?? 0, deposit: p.deposit ?? 300, photosToSelect: p.photosToSelect ?? 10,
      albumPages: p.albumPages ?? 12, albumApprovalDays: p.albumApprovalDays ?? 30, freeAlbumCorrections: p.freeAlbumCorrections ?? 4,
      extraPhotoPrice: p.extraPhotoPrice ?? 40,
    };
    pkgs.set(p.id, full);
    if (!(await db.packages.get(p.id))) { await db.packages.put(full); res.packages++; }
  }
  const existing = await db.clients.toArray();
  const have = new Set(existing.map((c) => c.importKey).filter(Boolean) as string[]);
  const taken = existing.map((c) => c.code);
  const unknown = pkgs.get('pk_unknown') ?? [...pkgs.values()][0];
  const rows: Client[] = [];

  for (const b of bundle.clients) {
    const importKey = `c:${b.key}`;
    if (have.has(importKey)) { res.skipped++; continue; }
    const base = pkgs.get(b.packageId) ?? unknown;
    const pkg: PackageDef = { ...base, price: b.priceOverride && b.priceOverride > 0 ? b.priceOverride : base.price, photosToSelect: b.photosToSelect ?? base.photosToSelect };
    const activity: ActivityEntry[] = (b.activity ?? []).map((a) => ({ at: ts(a.date) ?? Date.now(), text: a.text, who: 'studio' as const })).sort((x, y) => y.at - x.at);
    const code = makeCode(b.name, taken); taken.push(code);
    const payments: Payment[] = (b.payments ?? []).map((p) => ({ id: uid('pay'), label: p.label, amount: p.amount, status: p.status, kind: p.kind, paidAt: ts(p.paidAt) }));
    rows.push({
      id: stableId('cl', b.key), name: b.name, phone: b.phone ?? '', email: b.email || undefined, type: b.type,
      shootDate: b.shootDate || undefined, shootTime: b.shootTime || undefined, packageId: pkg.id, pkg,
      stage: b.stage as Client['stage'], done: b.done, code, createdAt: activity[activity.length - 1]?.at ?? Date.now(),
      contract: { templateId: contractFor(b.type), sentAt: ts(b.contractSentAt), signedAt: ts(b.signedAt) },
      baby: {}, payments, corrections: [], upsells: [], activity, notes: b.notes || undefined,
      statusLabel: b.statusLabel, source: b.source ?? 'website', flags: b.flags?.length ? b.flags : undefined,
      importKey, birthBasket: b.birthBasket || undefined,
    });
    res.clients++;
    if (b.flags?.length) res.flagged++;
  }

  for (const l of bundle.leads) {
    const importKey = `l:${l.key}`;
    if (have.has(importKey)) { res.skipped++; continue; }
    const code = makeCode(l.name || 'פנייה', taken); taken.push(code);
    const at = ts(l.createdAt) ?? Date.now();
    rows.push({
      id: stableId('cl', 'lead:' + l.key), name: l.name || 'ללא שם', phone: l.phone ?? '', email: l.email || undefined, type: l.type,
      packageId: unknown.id, pkg: unknown, stage: 1, done: false, code, createdAt: at,
      contract: { templateId: contractFor(l.type) }, baby: {}, payments: [], corrections: [], upsells: [],
      activity: [{ at, text: `פנייה${l.topicLabel ? ` (${l.topicLabel})` : ''}`, who: 'client' }],
      notes: l.notes || undefined, statusLabel: [l.topicLabel, l.statusLabel].filter(Boolean).join(' · ') || undefined,
      lead: true, source: l.via === 'email' || l.via === 'shulamit' ? 'gmail' : 'website', importKey,
    });
    res.leads++;
  }
  if (rows.length) await db.clients.bulkPut(rows);
  return res;
}
