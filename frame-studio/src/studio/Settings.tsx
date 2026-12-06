import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Download, Plus, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { db, DEFAULT_BRAND, DEFAULT_POLICY, getKV, setKV } from '../lib/db';
import { useBrand } from '../brand';
import { DEFAULT_PACKAGES } from '../lib/content';
import { blobToDataURL, download, uid } from '../lib/images';
import { clearAll, seedDemo } from '../lib/seed';
import { SHOOT_TYPES, type Brand, type ContractTemplate, type PackageDef, type Policy, type ShootType } from '../lib/types';
import { DEFAULT_UPSELLS, type Upsell } from '../portal/upsells';
import { Chip, Field, useConfirm, useToast } from '../components/ui';
import { HOST, importSiteClients, requestSiteClients, useHostState } from '../lib/host';
import { importClientBundle, type ClientBundle } from '../lib/importClients';

const TABS = [['brand', 'המותג שלי'], ['policy', 'מדיניות ומחירים'], ['packages', 'חבילות'], ['contracts', 'חוזים'], ['upsells', 'תוספות ללקוחה'], ['data', 'נתונים וגיבוי']] as const;
type Tab = (typeof TABS)[number][0];

const CITIES: { n: string; lat: number; lon: number }[] = [
  { n: 'בית שמש', lat: 31.7469, lon: 34.9886 }, { n: 'ירושלים', lat: 31.7683, lon: 35.2137 }, { n: 'בני ברק', lat: 32.0809, lon: 34.8338 },
  { n: 'תל אביב', lat: 32.0853, lon: 34.7818 }, { n: 'מודיעין עילית', lat: 31.9333, lon: 35.0333 }, { n: 'אשדוד', lat: 31.8044, lon: 34.6553 },
  { n: 'חיפה', lat: 32.794, lon: 34.9896 }, { n: 'באר שבע', lat: 31.253, lon: 34.7915 }, { n: 'פתח תקווה', lat: 32.0841, lon: 34.8878 }, { n: 'צפת', lat: 32.9646, lon: 35.496 },
];

export default function Settings() {
  const [tab, setTab] = useState<Tab>('brand');
  return (
    <div>
      <div className="mb-5">
        <h1 className="h-display text-3xl font-semibold">הגדרות</h1>
        <p className="mt-1 text-sm text-muted">כל מה שמתאים את המערכת אלייך: שם, לוגו, צבעים, מחירים וחוזים.</p>
      </div>
      <div className="scroll-thin mb-5 flex gap-1 overflow-x-auto rounded-full bg-ink/5 p-1">
        {TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${tab === k ? 'bg-surface shadow-soft' : 'text-muted'}`}>{l}</button>)}
      </div>
      {tab === 'brand' && <BrandTab />}
      {tab === 'policy' && <PolicyTab />}
      {tab === 'packages' && <PackagesTab />}
      {tab === 'contracts' && <ContractsTab />}
      {tab === 'upsells' && <UpsellsTab />}
      {tab === 'data' && <DataTab />}
    </div>
  );
}

async function shrinkLogo(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 480 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

function BrandTab() {
  const { brand } = useBrand();
  const toast = useToast();
  const [b, setB] = useState<Brand>(brand);
  const first = useRef(true);
  useEffect(() => { if (first.current) { setB(brand); first.current = false; } }, [brand]);
  const set = (p: Partial<Brand>) => setB((x) => ({ ...x, ...p }));
  const setColor = (k: keyof Brand['colors'], v: string) => setB((x) => ({ ...x, colors: { ...x.colors, [k]: v } }));
  const save = async () => { await setKV('brand', b); toast('ההגדרות נשמרו'); };
  const file = useRef<HTMLInputElement>(null);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="card space-y-3.5 p-5">
        <Field label="שם הסטודיו"><input className="input" value={b.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="משפט קצר מתחת לשם"><input className="input" value={b.tagline} onChange={(e) => set({ tagline: e.target.value })} /></Field>
        <Field label="שם הצלמת"><input className="input" value={b.ownerName} onChange={(e) => set({ ownerName: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="טלפון"><input className="input ltr" dir="ltr" value={b.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field label="מייל"><input className="input ltr" dir="ltr" value={b.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        </div>
        <Field label="לוגו" hint="מופיע בראש הדפים של הלקוחה ובחתימת המייל">
          <div className="flex items-center gap-3">
            <div className="grid h-16 w-16 place-items-center overflow-hidden rounded-xl bg-bg">{b.logo ? <img src={b.logo} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-muted">אין</span>}</div>
            <button className="btn btn-outline btn-sm" onClick={() => file.current?.click()}><Upload size={15} /> העלאת לוגו</button>
            {b.logo && <button className="btn btn-ghost btn-sm" onClick={() => set({ logo: undefined })}>הסרה</button>}
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) set({ logo: await shrinkLogo(f) }); }} />
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="עיר (לשבת וחגים)">
            <select className="input" value={CITIES.find((c) => c.lat === b.lat && c.lon === b.lon)?.n ?? ''} onChange={(e) => { const c = CITIES.find((x) => x.n === e.target.value); if (c) set({ city: c.n, lat: c.lat, lon: c.lon }); }}>
              <option value="" disabled>{b.city || 'בחירה'}</option>
              {CITIES.map((c) => <option key={c.n}>{c.n}</option>)}
            </select>
          </Field>
          <Field label="קו רוחב / אורך"><div className="flex gap-1.5"><input className="input ltr" dir="ltr" value={b.lat} onChange={(e) => set({ lat: Number(e.target.value) || 0 })} /><input className="input ltr" dir="ltr" value={b.lon} onChange={(e) => set({ lon: Number(e.target.value) || 0 })} /></div></Field>
        </div>
        <p className="text-xs leading-5 text-muted">זמני הדלקת נרות והשקיעה מחושבים לפי המיקום הזה, וקובעים את ההתראות על צילומים שנוגעים בשבת.</p>
      </div>

      <div className="space-y-5">
        <div className="card space-y-3.5 p-5">
          <h3 className="h-display font-semibold">צבעי המערכת</h3>
          <div className="grid grid-cols-2 gap-3">
            {([['brand', 'צבע ראשי'], ['accent', 'צבע הדגשה'], ['bg', 'רקע'], ['ink', 'טקסט']] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-3 rounded-xl border border-line p-2.5 text-sm"><input type="color" className="h-9 w-9 cursor-pointer rounded-lg border-0 bg-transparent p-0" value={b.colors[k]} onChange={(e) => setColor(k, e.target.value)} />{l}</label>
            ))}
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => set({ colors: DEFAULT_BRAND.colors })}><RotateCcw size={14} /> צבעי ברירת מחדל</button>
          <div className="rounded-2xl p-4" style={{ background: b.colors.bg, color: b.colors.ink }}>
            <div className="h-display text-lg font-semibold">{b.name}</div>
            <div className="text-xs opacity-70">{b.tagline}</div>
            <div className="mt-3 flex gap-2"><span className="rounded-full px-4 py-1.5 text-sm text-white" style={{ background: b.colors.brand }}>כפתור ראשי</span><span className="rounded-full px-4 py-1.5 text-sm text-white" style={{ background: b.colors.accent }}>הדגשה</span></div>
          </div>
        </div>
        <div className="card p-5">
          <h3 className="h-display mb-2 font-semibold">חתימת המייל</h3>
          <div dir="rtl" className="rounded-xl border border-line/70 p-3 text-sm">
            <div className="flex items-center gap-3">{b.logo && <img src={b.logo} alt="" className="h-12" />}<div className="leading-6 text-ink/80"><b>{b.ownerName}</b><br />{b.name}<br />{b.phone} · {b.email}</div></div>
          </div>
          <p className="mt-2 text-xs text-muted">נבנית אוטומטית מהפרטים למעלה ומתווספת לכל מייל מימין לשמאל.</p>
        </div>
        <button className="btn btn-primary btn-lg w-full" onClick={save}><Save size={18} /> שמירה</button>
      </div>
    </div>
  );
}

function PolicyTab() {
  const { policy } = useBrand();
  const toast = useToast();
  const [p, setP] = useState<Policy>(policy);
  const first = useRef(true);
  useEffect(() => { if (first.current) { setP(policy); first.current = false; } }, [policy]);
  const num = (k: keyof Policy, label: string, suffix: string, hint?: string) => (
    <Field label={label} hint={hint}><div className="flex items-center gap-2"><input type="number" min={0} className="input !w-32" value={p[k] as number} onChange={(e) => setP({ ...p, [k]: Number(e.target.value) })} /><span className="text-sm text-muted">{suffix}</span></div></Field>
  );
  return (
    <div className="card max-w-2xl space-y-4 p-5">
      {num('photoReality', 'תיקון מציאות בתמונה', '₪ לתמונה', 'ניקוי רקע, תיקוני פנים, שילוב תמונות. מופיע בחוזה.')}
      {num('albumCorrection', 'תיקון בעיצוב האלבום', '₪ לתיקון', 'אחרי שהתיקונים שבחבילה נוצלו. הלקוחה רואה את המחיר לפני שהיא שולחת הערה.')}
      {num('outdoorSurcharge', 'תוספת צילום חוץ מרוחק', '₪')}
      {num('returningDiscountPct', 'הנחה ללקוחה חוזרת', '%')}
      {num('reminderDays', 'תזכורת ללקוחה שלא הגיבה אחרי', 'ימים')}
      <label className="flex items-start gap-3 rounded-xl bg-bg p-3.5 text-sm">
        <input type="checkbox" className="mt-1" checked={p.lockDownloadsUntilPaid} onChange={(e) => setP({ ...p, lockDownloadsUntilPaid: e.target.checked })} />
        <span><b>נעילת הורדת קבצים עד תשלום מלא</b><br /><span className="text-xs text-muted">הלקוחה רואה את התמונות אבל ההורדה נפתחת רק כשהיתרה מסומנת כשולמת.</span></span>
      </label>
      <div className="flex gap-2"><button className="btn btn-primary" onClick={async () => { await setKV('policy', p); toast('נשמר. חוזים חדשים יתמלאו עם המחירים האלה.'); }}><Save size={16} /> שמירה</button><button className="btn btn-ghost" onClick={() => setP(DEFAULT_POLICY)}>ברירות מחדל</button></div>
      <p className="text-xs leading-5 text-muted">חוזים שכבר נחתמו נשמרים עם הנוסח והמחירים שהיו בעת החתימה ולא משתנים.</p>
    </div>
  );
}

function PackagesTab() {
  const toast = useToast();
  const stored = useLiveQuery(() => db.packages.toArray(), []);
  const [list, setList] = useState<PackageDef[]>([]);
  useEffect(() => { if (stored && !list.length) setList(stored); }, [stored]); // eslint-disable-line react-hooks/exhaustive-deps
  const upd = (id: string, p: Partial<PackageDef>) => setList((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const n = (id: string, k: keyof PackageDef, label: string) => (
    <Field label={label}><input type="number" min={0} className="input" value={list.find((x) => x.id === id)![k] as number} onChange={(e) => upd(id, { [k]: Number(e.target.value) })} /></Field>
  );
  async function save() {
    await db.transaction('rw', db.packages, async () => { await db.packages.clear(); await db.packages.bulkPut(list); });
    toast('החבילות נשמרו. לקוחות קיימות שומרות את החבילה שבחוזה שלהן.');
  }
  return (
    <div className="space-y-4">
      {list.map((p) => (
        <div key={p.id} className="card p-5">
          <div className="mb-3 flex items-center gap-3">
            <input className="input max-w-xs font-semibold" value={p.name} onChange={(e) => upd(p.id, { name: e.target.value })} />
            <button className="btn btn-ghost btn-sm mr-auto !text-bad" onClick={() => setList((l) => l.filter((x) => x.id !== p.id))}><Trash2 size={15} /> מחיקה</button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            {n(p.id, 'price', 'מחיר ₪')}{n(p.id, 'deposit', 'מקדמה ₪')}{n(p.id, 'photosToSelect', 'תמונות לבחירה')}{n(p.id, 'extraPhotoPrice', 'תמונה נוספת ₪')}
            {n(p.id, 'albumPages', 'עמודי אלבום')}{n(p.id, 'freeAlbumCorrections', 'תיקוני אלבום חינם')}{n(p.id, 'albumApprovalDays', 'ימים לאישור אלבום')}
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <button className="btn btn-outline" onClick={() => setList((l) => [...l, { ...DEFAULT_PACKAGES[0], id: uid('pk'), name: 'חבילה חדשה', types: undefined, includes: undefined }])}><Plus size={16} /> חבילה חדשה</button>
        <button className="btn btn-primary" onClick={save}><Save size={16} /> שמירה</button>
      </div>
    </div>
  );
}

function ContractsTab() {
  const toast = useToast();
  const { ask, node } = useConfirm();
  const list = useLiveQuery(() => db.contracts.toArray(), []) ?? [];
  const [sel, setSel] = useState('');
  const [d, setD] = useState<ContractTemplate | null>(null);
  useEffect(() => { if (!sel && list.length) setSel(list[0].id); }, [list, sel]);
  useEffect(() => { const t = list.find((x) => x.id === sel); setD(t ? { ...t } : null); }, [sel, list]);
  const dirty = !!d && JSON.stringify(d) !== JSON.stringify(list.find((x) => x.id === sel));
  return (
    <div>
      <div className="mb-4 flex items-start gap-3 rounded-2xl bg-warn/10 p-4 text-sm leading-6"><AlertTriangle size={18} className="mt-0.5 shrink-0 text-warn" /><span>תבניות החוזה הן נוסח כללי לדוגמה ולא ייעוץ משפטי. לפני שימוש אמיתי מומלץ שעורכת דין תעבור עליהן ותתאים אותן.</span></div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="card space-y-1 p-3">
          {list.map((t) => <button key={t.id} onClick={() => setSel(t.id)} className={`block w-full rounded-xl px-3 py-2 text-right text-sm ${sel === t.id ? 'bg-brand text-brand-ink' : 'hover:bg-ink/5'}`}>{t.name}</button>)}
          <button className="btn btn-outline btn-sm mt-2 w-full" onClick={async () => { const t: ContractTemplate = { id: uid('ct'), name: 'חוזה חדש', types: [], body: '# חוזה צילום\n\nבין **{{שם_הצלמת}}** (להלן: "הצלמת") לבין **{{שם_לקוחה}}** (להלן: "הלקוחה").' }; await db.contracts.put(t); setSel(t.id); }}><Plus size={14} /> חוזה חדש</button>
        </div>
        {d && (
          <div className="card space-y-3.5 p-5">
            <Field label="שם התבנית"><input className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} /></Field>
            <Field label="מתאים לסוגי צילום (מוצע אוטומטית בלקוחה חדשה)">
              <div className="flex flex-wrap gap-1.5">{(Object.keys(SHOOT_TYPES) as ShootType[]).map((k) => <button key={k} onClick={() => setD({ ...d, types: d.types.includes(k) ? d.types.filter((x) => x !== k) : [...d.types, k] })} className={`chip ${d.types.includes(k) ? 'bg-brand text-brand-ink' : 'bg-ink/5'}`}>{SHOOT_TYPES[k].label}</button>)}</div>
            </Field>
            <Field label="הנוסח" hint="כותרות עם # ומודגש עם ** **. פרטים אוטומטיים בצורה {{שם_לקוחה}}, {{מחיר}}, {{תאריך_צילום}} ועוד.">
              <textarea className="input min-h-[360px] font-mono text-[13px] leading-6" dir="rtl" value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} />
            </Field>
            <div className="flex gap-2">
              <button className="btn btn-primary" disabled={!dirty} onClick={async () => { await db.contracts.put(d); toast('החוזה נשמר'); }}><Save size={16} /> שמירה</button>
              <button className="btn btn-ghost !text-bad" onClick={async () => { if (await ask(`למחוק את "${d.name}"?`, 'מחיקה')) { await db.contracts.delete(d.id); setSel(''); } }}><Trash2 size={15} /> מחיקה</button>
              {dirty && <Chip tone="warn">שינויים שלא נשמרו</Chip>}
            </div>
          </div>
        )}
      </div>
      {node}
    </div>
  );
}

function UpsellsTab() {
  const toast = useToast();
  const stored = useLiveQuery(() => getKV<Upsell[]>('upsells', DEFAULT_UPSELLS), []);
  const [list, setList] = useState<Upsell[]>([]);
  useEffect(() => { if (stored && !list.length) setList(stored); }, [stored]); // eslint-disable-line react-hooks/exhaustive-deps
  const upd = (id: string, p: Partial<Upsell>) => setList((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  return (
    <div className="max-w-3xl space-y-3">
      <p className="text-sm text-muted">מה שמוצע ללקוחה ברגע שהיא מסיימת לבחור תמונות. בלי לחץ, כרשימה אופציונלית.</p>
      {list.map((u) => (
        <div key={u.id} className="card grid gap-3 p-4 sm:grid-cols-[1fr_120px_auto]">
          <div className="space-y-2"><input className="input font-medium" value={u.label} onChange={(e) => upd(u.id, { label: e.target.value })} /><input className="input text-sm" value={u.desc} onChange={(e) => upd(u.id, { desc: e.target.value })} placeholder="משפט הסבר" /></div>
          <input type="number" className="input" value={u.price} onChange={(e) => upd(u.id, { price: Number(e.target.value) })} />
          <button className="btn btn-ghost !text-bad" onClick={() => setList((l) => l.filter((x) => x.id !== u.id))} aria-label="מחיקה"><Trash2 size={16} /></button>
        </div>
      ))}
      <div className="flex gap-2">
        <button className="btn btn-outline" onClick={() => setList((l) => [...l, { id: uid('up'), label: 'תוספת חדשה', price: 100, desc: '' }])}><Plus size={16} /> תוספת</button>
        <button className="btn btn-primary" onClick={async () => { await setKV('upsells', list); toast('נשמר'); }}><Save size={16} /> שמירה</button>
      </div>
    </div>
  );
}

// ---------- גיבוי ----------
async function pack(v: unknown): Promise<unknown> {
  if (v instanceof Blob) return { __blob: await blobToDataURL(v) };
  if (Array.isArray(v)) return Promise.all(v.map(pack));
  if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) o[k] = await pack(x); return o; }
  return v;
}
async function unpack(v: unknown): Promise<unknown> {
  if (v && typeof v === 'object' && '__blob' in (v as object)) return (await fetch((v as { __blob: string }).__blob)).blob();
  if (Array.isArray(v)) return Promise.all(v.map(unpack));
  if (v && typeof v === 'object') { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) o[k] = await unpack(x); return o; }
  return v;
}
const TABLES = ['clients', 'photos', 'albums', 'contracts', 'messages', 'fonts', 'designs', 'captions', 'packages', 'kv'] as const;

function DataTab() {
  const toast = useToast();
  const { ask, node } = useConfirm();
  const demo = useLiveQuery(() => getKV<boolean>('demo', false), []);
  const counts = useLiveQuery(async () => ({ c: await db.clients.count(), p: await db.photos.count(), a: await db.albums.count() }), []);
  const [busy, setBusy] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const host = useHostState();
  const bundleFile = useRef<HTMLInputElement>(null);

  async function importBundle(f: File) {
    setBusy('מייבאת לקוחות מהקובץ…');
    try {
      const data = JSON.parse(await f.text()) as ClientBundle;
      if (data.kind !== 'frame-clients-import') throw new Error('לא קובץ ייבוא לקוחות');
      const r = await importClientBundle(data);
      toast(`נוספו ${r.clients} לקוחות ו-${r.leads} פניות${r.skipped ? ` (${r.skipped} כבר היו)` : ''}`);
    } catch (e) { console.error(e); toast('הייבוא נכשל: ' + (e as Error).message, 'bad'); }
    setBusy('');
  }

  async function pullSite() {
    setBusy('מביאה את ההזמנות מהאתר…');
    try {
      const rows = await requestSiteClients();
      const r = await importSiteClients(rows);
      toast(r.added || r.linked ? `נוספו ${r.added} לקוחות, קושרו ${r.linked} קיימות` : 'אין לקוחות חדשות באתר');
    } catch (e) { toast('הייבוא מהאתר נכשל: ' + (e as Error).message, 'bad'); }
    setBusy('');
  }

  async function exportAll(withPhotos: boolean) {
    setBusy('מכינה גיבוי…');
    const out: Record<string, unknown> = { app: 'frame-studio', version: 1, at: Date.now(), withPhotos };
    for (const t of TABLES) {
      if (t === 'photos' && !withPhotos) continue;
      out[t] = await pack(await db.table(t).toArray());
    }
    download(new Blob([JSON.stringify(out)], { type: 'application/json' }), `גיבוי פריים ${new Date().toISOString().slice(0, 10)}${withPhotos ? ' עם תמונות' : ''}.json`);
    setBusy(''); toast('הגיבוי ירד');
  }
  async function importAll(f: File) {
    if (!(await ask('הייבוא מחליף את כל הנתונים הנוכחיים בנתוני הגיבוי. להמשיך?', 'ייבוא'))) return;
    setBusy('מייבאת…');
    try {
      const data = JSON.parse(await f.text());
      if (data.app !== 'frame-studio') throw new Error('לא קובץ גיבוי של המערכת');
      for (const t of TABLES) {
        if (!(t in data)) continue;
        await db.table(t).clear();
        await db.table(t).bulkPut((await unpack(data[t])) as object[]);
      }
      toast('הגיבוי נטען'); setTimeout(() => location.reload(), 600);
    } catch (e) { console.error(e); toast('הייבוא נכשל: הקובץ לא תקין', 'bad'); }
    setBusy('');
  }
  async function wipeDemo() {
    if (!(await ask('למחוק את כל לקוחות ההדגמה והתמונות שלהן ולהתחיל נקי? ההגדרות, החוזים וההודעות נשארים.', 'מחיקה'))) return;
    await clearAll(); await setKV('seeded', true); toast('המערכת נקייה ומוכנה ללקוחה הראשונה');
  }
  async function reloadDemo() {
    if (!(await ask('לטעון מחדש נתוני הדגמה? הלקוחות הנוכחיות יימחקו.', 'טעינה'))) return;
    setBusy('טוענת הדגמה…');
    await clearAll(); await seedDemo((s) => setBusy(s)); setBusy(''); toast('נטענו נתוני הדגמה');
  }
  async function nuke() {
    if (!(await ask('למחוק הכול, כולל הגדרות והפונטים שהעלית? אי אפשר לשחזר (חוץ מגיבוי שיש לך).', 'מחיקת הכול'))) return;
    db.close(); await db.delete(); location.reload();
  }

  return (
    <div className="grid max-w-4xl gap-5 md:grid-cols-2">
      {HOST && (
        <div className="card space-y-3 p-5 md:col-span-2">
          <h3 className="h-display font-semibold">החיבור לאתר סוויט בייבי</h3>
          <p className="text-sm leading-6 text-muted">הלקוחות, החוזים, האלבומים וההגדרות נשמרים באתר (למנהלת בלבד) ונראים מכל מחשב. התמונות עצמן נשארות בדפדפן של המחשב שהעלה אותן. מצב: {host.status === 'online' ? 'מחוברת ושמורה' : host.status === 'saving' ? 'שומרת…' : host.status === 'error' ? 'שגיאה בשמירה' : host.status === 'local' ? 'לא מחוברת' : 'מתחברת…'}.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={!!busy || host.status === 'local'} onClick={pullSite}><Download size={16} /> הבאת לקוחות חדשות מהזמנות האתר</button>
          </div>
          {busy && <div className="text-sm text-accent">{busy}</div>}
        </div>
      )}
      <div className="card space-y-3 p-5 md:col-span-2">
        <h3 className="h-display font-semibold">ייבוא לקוחות מקובץ</h3>
        <p className="text-sm leading-6 text-muted">קובץ ייבוא לקוחות (frame-clients-import.json). בטוח להרצה חוזרת: מי שכבר יובאה לא תוכפל ולא תידרס.</p>
        <button className="btn btn-outline" disabled={!!busy} onClick={() => bundleFile.current?.click()}><Upload size={16} /> בחירת קובץ ייבוא</button>
        <input ref={bundleFile} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importBundle(f); e.target.value = ''; }} />
      </div>
      <div className="card space-y-3 p-5">
        <h3 className="h-display font-semibold">{HOST ? 'גיבוי' : 'איפה הנתונים שלי'}</h3>
        <p className="text-sm leading-6 text-muted">
          {HOST
            ? 'גיבוי לקובץ במחשב, כתוספת ביטחון (בלי תמונות הוא קל ומהיר).'
            : `כרגע הכול נשמר בדפדפן הזה במחשב הזה (${counts ? `${counts.c} לקוחות, ${counts.p} תמונות, ${counts.a} אלבומים` : '…'}). זה אומר שאין חשבון וסיסמה, ושקישור ללקוחה עובד רק בדפדפן הזה. לשימוש אמיתי מול לקוחות מכמה מכשירים צריך שרת (יש תוכנית ב-docs). עד אז: גיבוי קבוע.`}
        </p>
        <div className="flex flex-col gap-2">
          <button className="btn btn-primary" disabled={!!busy} onClick={() => exportAll(false)}><Download size={16} /> גיבוי בלי תמונות (קל)</button>
          <button className="btn btn-outline" disabled={!!busy} onClick={() => exportAll(true)}><Download size={16} /> גיבוי מלא כולל תמונות (קובץ גדול)</button>
          {!HOST && <button className="btn btn-outline" disabled={!!busy} onClick={() => file.current?.click()}><Upload size={16} /> שחזור מגיבוי</button>}
          <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={(e) => e.target.files?.[0] && importAll(e.target.files[0])} />
        </div>
        {busy && <div className="text-sm text-accent">{busy}</div>}
      </div>
      {!HOST && <div className="card space-y-3 p-5">
        <h3 className="h-display font-semibold">נתוני הדגמה</h3>
        <p className="text-sm leading-6 text-muted">{demo ? 'כרגע טעונים לקוחות ותמונות לדוגמה כדי שיהיה מה לראות.' : 'לא טעונים נתוני הדגמה.'}</p>
        <div className="flex flex-col gap-2">
          <button className="btn btn-primary" disabled={!!busy} onClick={wipeDemo}>מחיקת ההדגמה והתחלה נקייה</button>
          <button className="btn btn-outline" disabled={!!busy} onClick={reloadDemo}>טעינת הדגמה מחדש</button>
          <button className="btn btn-ghost !text-bad" disabled={!!busy} onClick={nuke}><Trash2 size={15} /> מחיקת הכול</button>
        </div>
      </div>}
      {node}
    </div>
  );
}
