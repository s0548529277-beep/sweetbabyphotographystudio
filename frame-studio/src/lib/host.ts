import { useSyncExternalStore } from 'react';
import { db, getKV, setKV } from './db';
import { importClientBundle, type ClientBundle, type ImportResult } from './importClients';
import { makeCode } from './logic';
import { uid } from './images';
import type { Brand, Client, PackageDef } from './types';

// מצב "מארח": המערכת רצה בתוך עמוד הניהול של האתר (iframe באותו דומיין). העמוד המארח הוא היחיד
// שמדבר עם מסד הנתונים של האתר; כאן רק שולחים לו הודעות. מסמכים (לקוחות, אלבומים, חוזים, הודעות,
// חבילות, הגדרות) נשמרים באתר. תמונות ופונטים נשארים בדפדפן (גדולים מדי לסנכרון בשלב הזה).

export const HOST: boolean = (() => {
  try { return window.parent !== window && new URLSearchParams(window.location.search).get('host') === 'sb'; } catch { return false; }
})();

const SYNCED = ['clients', 'albums', 'contracts', 'messages', 'captions', 'packages', 'kv'] as const;
type Tbl = (typeof SYNCED)[number];
const LOCAL_KV = new Set(['seeded', 'demo']);

export type HostStatus = 'off' | 'connecting' | 'online' | 'saving' | 'error' | 'local';
interface State { status: HostStatus; msg: string }
let state: State = { status: HOST ? 'connecting' : 'off', msg: '' };
const listeners = new Set<() => void>();
function setState(status: HostStatus, msg = '') { state = { status, msg }; listeners.forEach((l) => l()); }
export function useHostState(): State {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => state);
}

const send = (msg: Record<string, unknown>) => window.parent.postMessage({ src: 'frame', ...msg }, window.location.origin);

interface Pending { tbl: Tbl; id: string; data?: unknown }
const pending = new Map<string, Pending>();
let timer: ReturnType<typeof setTimeout> | null = null;
let applying = false;
let hooked = false;
let inflight = 0;

const docId = (tbl: Tbl, row: any): string => (tbl === 'kv' ? String(row.key) : String(row.id));
const clean = (row: unknown) => JSON.parse(JSON.stringify(row));

function queue(tbl: Tbl, id: string, row?: unknown) {
  if (!HOST || applying || !hooked) return;
  if (tbl === 'kv' && LOCAL_KV.has(id)) return;
  pending.set(`${tbl}:${id}`, { tbl, id, data: row === undefined ? undefined : clean(row) });
  if (timer) clearTimeout(timer);
  setState('saving');
  timer = setTimeout(flush, 700);
}

function flush() {
  timer = null;
  if (!pending.size) return;
  const docs = [...pending.values()];
  pending.clear();
  inflight++;
  send({ t: 'put', docs });
}

function installHooks() {
  if (hooked) return;
  for (const name of SYNCED) {
    const t = db.table(name);
    t.hook('creating', function (_pk: unknown, obj: any, tx: any) {
      if (applying) return;
      tx.on('complete', () => queue(name, docId(name, obj), obj));
    });
    t.hook('updating', function (_mods: unknown, pk: any, _obj: any, tx: any) {
      if (applying) return;
      tx.on('complete', async () => { const row = await t.get(pk); if (row) queue(name, String(pk), row); });
    });
    t.hook('deleting', function (pk: any, _obj: any, tx: any) {
      if (applying) return;
      tx.on('complete', () => queue(name, String(pk)));
    });
  }
  hooked = true;
}

async function applyDocs(docs: { tbl: Tbl; id: string; data: any }[]) {
  applying = true;
  try {
    for (const name of SYNCED) {
      const rows = docs.filter((d) => d.tbl === name && d.data).map((d) => d.data);
      if (name === 'kv') await db.kv.bulkPut(rows.filter((r) => !LOCAL_KV.has(r.key)));
      else if (rows.length) await db.table(name).bulkPut(rows);
    }
  } finally { applying = false; }
}

export const HOST_BRAND: Brand = {
  name: 'MICHAL SIBONI', tagline: 'צילומי ניו בורן, ילדים ומשפחה', ownerName: 'מיכל', phone: '054-852-9277', email: 'm0548529277@gmail.com',
  colors: { brand: '#4a2f26', accent: '#a18266', bg: '#f7f3ee', ink: '#3e3029' }, city: 'בית שמש', lat: 31.7469, lon: 34.9886, tz: 'Asia/Jerusalem',
};

let listenersReady = false;
function listen() {
  if (listenersReady) return;
  listenersReady = true;
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin || e.source !== window.parent) return;
    const m = e.data;
    if (!m || m.src !== 'host') return;
    if (m.t === 'saved') { inflight = Math.max(0, inflight - 1); if (!inflight && !pending.size) setState('online'); }
    else if (m.t === 'save-failed') {
      inflight = Math.max(0, inflight - 1);
      setState('error', m.message || 'השמירה באתר נכשלה');
      for (const d of (m.docs ?? []) as Pending[]) if (!pending.has(`${d.tbl}:${d.id}`)) pending.set(`${d.tbl}:${d.id}`, d);
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, 15000);
    }
  });
}

/** מחבר את המערכת לאתר: טוען את המסמכים השמורים, מתקין סנכרון, ומייבא את מאגר הלקוחות פעם אחת. */
export async function bootHost(setStep?: (s: string) => void): Promise<void> {
  if (!HOST) return;
  setStep?.('מתחברת לאתר…');
  listen();
  const init = await new Promise<any>((resolve) => {
    const to = setTimeout(() => resolve(null), 15000);
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const m = e.data;
      if (!m || m.src !== 'host' || (m.t !== 'init' && m.t !== 'init-failed')) return;
      clearTimeout(to); window.removeEventListener('message', on); resolve(m);
    };
    window.addEventListener('message', on);
    send({ t: 'ready' });
  });
  if (!init || init.t === 'init-failed') {
    setState('local', init?.message || 'לא התקבלה תשובה מהאתר');
    return; // עובדים מקומית בלבד, בלי סנכרון
  }
  setStep?.('טוענת את הנתונים שלי…');
  const docs = init.docs as { tbl: Tbl; id: string; data: any }[];
  await applyDocs(docs);
  installHooks();

  // בסיס: חבילות, חוזים והודעות ברירת מחדל אם האתר עוד ריק
  const { seedBase } = await import('./seed');
  await seedBase();
  if (!(await db.kv.get('brand'))) await setKV('brand', HOST_BRAND);

  if (init.bundle && !(await getKV<boolean>('importedV1', false))) {
    setStep?.('מייבאת את הלקוחות…');
    await importClientBundle(init.bundle as ClientBundle);
    await setKV('importedV1', true);
  }

  // מה שקיים מקומית ועוד לא באתר (למשל ברירות המחדל שנוצרו עכשיו) עולה לאתר
  const have = new Set(docs.map((d) => `${d.tbl}:${d.id}`));
  for (const name of SYNCED) {
    for (const row of await db.table(name).toArray()) {
      const id = docId(name, row);
      if (!have.has(`${name}:${id}`)) queue(name, id, row);
    }
  }
  if (!pending.size) setState('online');
}

/** ייבוא מחדש של מאגר הלקוחות (בטוח להרצה חוזרת: מדלג על מה שכבר יובא). */
export async function reimportBundle(bundle: ClientBundle): Promise<ImportResult> {
  return importClientBundle(bundle);
}

// ---- לקוחות מהאתר ----
export interface SiteClientRow {
  ref: string; kind: 'newborn' | 'outdoor'; name: string; phone: string; email: string | null; packageName: string; price: number; paid: number;
  sessionDate: string | null; sessionTime: string | null; notes: string | null; contractSentAt: string | null; contractSignedAt: string | null;
  dateDepositAt: string | null; shootDoneAt: string | null; photosSentAt: string | null; editingDoneAt: string | null; albumDesignDoneAt: string | null;
  printingDoneAt: string | null; deliveredAt: string | null; paymentDoneAt: string | null; createdAt: string | null;
}

export function requestSiteClients(): Promise<SiteClientRow[]> {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => { window.removeEventListener('message', on); reject(new Error('האתר לא ענה')); }, 25000);
    const on = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const m = e.data;
      if (!m || m.src !== 'host' || m.t !== 'site-clients') return;
      clearTimeout(to); window.removeEventListener('message', on);
      if (m.message) reject(new Error(m.message)); else resolve(m.clients as SiteClientRow[]);
    };
    window.addEventListener('message', on);
    send({ t: 'site-clients' });
  });
}

const digits = (s?: string | null) => (s ?? '').replace(/\D/g, '').slice(-9);
const t = (iso?: string | null) => (iso ? Date.parse(iso) || undefined : undefined);

function stageOf(r: SiteClientRow): { stage: Client['stage']; done: boolean } {
  if (r.deliveredAt || r.printingDoneAt) return { stage: 9, done: true };
  if (r.albumDesignDoneAt) return { stage: 9, done: false };
  if (r.editingDoneAt) return { stage: 8, done: false };
  if (r.photosSentAt) return { stage: 6, done: false };
  if (r.shootDoneAt) return { stage: 3, done: false };
  if (r.dateDepositAt || r.contractSignedAt) return { stage: 2, done: false };
  return { stage: 1, done: false };
}

/** מוסיף לקוחות מהזמנות האתר שעוד לא קיימות (לפי הפניה, טלפון או מייל). */
export async function importSiteClients(rows: SiteClientRow[]): Promise<{ added: number; linked: number; skipped: number }> {
  const all = await db.clients.toArray();
  const byRef = new Set(all.map((c) => c.siteRef).filter(Boolean));
  const pkgs = await db.packages.toArray();
  const taken = all.map((c) => c.code);
  const out = { added: 0, linked: 0, skipped: 0 };
  const fresh: Client[] = [];
  for (const r of rows) {
    if (byRef.has(r.ref)) { out.skipped++; continue; }
    const ph = digits(r.phone), em = (r.email ?? '').toLowerCase();
    const match = all.find((c) => !c.siteRef && ((ph.length >= 9 && digits(c.phone) === ph) || (em && (c.email ?? '').toLowerCase() === em)));
    if (match) {
      await db.clients.update(match.id, { siteRef: r.ref });
      byRef.add(r.ref); out.linked++; continue;
    }
    const { stage, done } = stageOf(r);
    const base = pkgs.find((p) => p.name === r.packageName) ?? pkgs.find((p) => p.id === 'pk_unknown');
    const pkg: PackageDef = { ...(base ?? { id: 'pk_unknown', name: r.packageName, photosToSelect: 10, albumPages: 12, deposit: 300, albumApprovalDays: 30, freeAlbumCorrections: 4, extraPhotoPrice: 40, price: 0 }), price: r.price || base?.price || 0 };
    const code = makeCode(r.name, taken); taken.push(code);
    const payments: Client['payments'] = [];
    if (r.paid > 0) payments.push({ id: uid('pay'), label: r.paid >= r.price && r.price > 0 ? 'שולם במלואו' : 'מקדמה', amount: r.paid, status: 'paid', kind: r.paid >= r.price && r.price > 0 ? 'balance' : 'deposit', paidAt: t(r.dateDepositAt) });
    if (r.price > r.paid) payments.push({ id: uid('pay'), label: 'יתרה', amount: r.price - r.paid, status: 'due', kind: 'balance' });
    fresh.push({
      id: uid('cl'), name: r.name, phone: r.phone, email: r.email || undefined, type: r.kind === 'outdoor' ? 'outdoor' : 'newborn',
      shootDate: r.sessionDate || undefined, shootTime: r.sessionTime || undefined, packageId: pkg.id, pkg, stage, done, code,
      createdAt: t(r.createdAt) ?? Date.now(), contract: { templateId: 'ct_newborn', sentAt: t(r.contractSentAt), signedAt: t(r.contractSignedAt) },
      baby: {}, payments, corrections: [], upsells: [], activity: [{ at: t(r.createdAt) ?? Date.now(), text: 'יובאה מהזמנה באתר', who: 'system' }],
      notes: r.notes || undefined, source: 'site-sync', siteRef: r.ref,
    });
    byRef.add(r.ref); out.added++;
  }
  if (fresh.length) await db.clients.bulkPut(fresh);
  return out;
}
