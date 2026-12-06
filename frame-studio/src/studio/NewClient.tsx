import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle } from 'lucide-react';
import { Field, Modal, useToast } from '../components/ui';
import { db } from '../lib/db';
import { uid } from '../lib/images';
import { checkDay, niceHebrewDay } from '../lib/hebrew';
import { makeCode, money, pickContract } from '../lib/logic';
import { SHOOT_TYPES, type Client, type ShootType } from '../lib/types';
import { useBrand } from '../brand';

export default function NewClientModal({ open, onClose, preset }: { open: boolean; onClose: () => void; preset?: Partial<Client> }) {
  const nav = useNavigate();
  const toast = useToast();
  const { brand, policy } = useBrand();
  const packages = useLiveQuery(() => db.packages.toArray(), []) ?? [];
  const contracts = useLiveQuery(() => db.contracts.toArray(), []) ?? [];
  const [f, setF] = useState({
    name: '', phone: '', email: '', email2: '', type: 'newborn' as ShootType, shootDate: '', shootTime: '', location: '',
    packageId: '', returning: false, far: false,
  });
  useEffect(() => {
    if (open) setF((x) => ({ ...x, name: preset?.name ?? '', phone: preset?.phone ?? '', returning: !!preset?.returning, type: (preset?.type as ShootType) ?? 'newborn', packageId: x.packageId || packages[0]?.id || '' }));
  }, [open, preset, packages.length]);
  // רק החבילות של סוג הצילום שנבחר (מהמחירון), מהזולה ליקרה. לסוג בלי חבילות משלו מוצגות כולן.
  const shown = useMemo(() => {
    const forType = packages.filter((p) => p.types?.includes(f.type));
    return (forType.length ? forType : packages).slice().sort((a, b) => a.price - b.price);
  }, [packages, f.type]);
  useEffect(() => {
    if (shown.length && !shown.some((p) => p.id === f.packageId)) setF((x) => ({ ...x, packageId: shown[0].id }));
  }, [shown, f.packageId]);
  const pkg = shown.find((p) => p.id === f.packageId) ?? shown[0];
  const chk = useMemo(() => (f.shootDate ? checkDay(f.shootDate, f.shootTime || undefined, brand.lat, brand.lon, brand.tz) : null), [f.shootDate, f.shootTime, brand.lat, brand.lon, brand.tz]);
  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));

  const price = useMemo(() => {
    if (!pkg) return 0;
    let p = pkg.price;
    if (f.far) p += policy.outdoorSurcharge;
    if (f.returning) p = Math.round(p * (1 - policy.returningDiscountPct / 100));
    return p;
  }, [pkg, f.far, f.returning, policy]);

  async function save() {
    if (!f.name.trim() || !pkg) { toast('צריך לפחות שם ומסלול חבילה', 'bad'); return; }
    const taken = (await db.clients.toArray()).map((c) => c.code);
    const tpl = pickContract(contracts, f.type);
    const eff = { ...pkg, price };
    const c: Client = {
      id: uid('cl'), name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim() || undefined, email2: f.email2.trim() || undefined,
      type: f.type, shootDate: f.shootDate || undefined, shootTime: f.shootTime || undefined, location: f.location || undefined,
      packageId: pkg.id, pkg: eff, stage: 1, done: false, code: makeCode(f.name, taken), createdAt: Date.now(),
      contract: { templateId: tpl?.id ?? '' }, baby: {}, returning: f.returning,
      payments: [
        { id: uid('pay'), label: 'מקדמה', amount: pkg.deposit, status: 'due', kind: 'deposit' },
        { id: uid('pay'), label: 'יתרה', amount: price - pkg.deposit, status: 'due', kind: 'balance' },
      ],
      corrections: [], upsells: [],
      activity: [{ at: Date.now(), text: 'לקוחה חדשה נוצרה', who: 'studio' }],
    };
    await db.clients.add(c);
    toast('הלקוחה נוספה');
    onClose();
    nav(`/clients/${c.id}`);
  }

  return (
    <Modal open={open} onClose={onClose} title="לקוחה חדשה" wide
      footer={<><button className="btn btn-outline" onClick={onClose}>ביטול</button><button className="btn btn-primary" onClick={save}>יצירה והמשך לחוזה</button></>}>
      <p className="mb-4 rounded-xl bg-accent/10 p-3 text-sm text-brand">ממלאים פעם אחת, וכל השאר נבנה מזה: החוזה, יום הצילום, כמה תמונות בוחרים וכמה עמודים באלבום.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="שם הלקוחה או המשפחה" className="sm:col-span-2"><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="משפחת כהן" autoFocus /></Field>
        <Field label="טלפון (וואטסאפ)"><input className="input" dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="050-0000000" /></Field>
        <Field label="מייל"><input className="input" dir="ltr" type="email" value={f.email} onChange={(e) => set('email', e.target.value)} placeholder="name@example.com" /></Field>
        <Field label="מייל נוסף (בן או בת הזוג, לא חובה)" className="sm:col-span-2"><input className="input" dir="ltr" type="email" value={f.email2} onChange={(e) => set('email2', e.target.value)} placeholder="name@example.com" /></Field>
        <Field label="סוג הצילום">
          <select className="input" value={f.type} onChange={(e) => set('type', e.target.value)}>
            {Object.entries(SHOOT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.emoji} {v.label}</option>)}
          </select>
        </Field>
        <Field label="חבילה">
          <select className="input" value={f.packageId} onChange={(e) => set('packageId', e.target.value)}>
            {shown.map((p) => <option key={p.id} value={p.id}>{p.name} · ₪{p.price} · {p.photosToSelect} תמונות</option>)}
          </select>
        </Field>
        <Field label="תאריך הצילום"><input className="input" type="date" value={f.shootDate} onChange={(e) => set('shootDate', e.target.value)} /></Field>
        <Field label="שעה"><input className="input" type="time" value={f.shootTime} onChange={(e) => set('shootTime', e.target.value)} /></Field>
        <Field label="מקום" className="sm:col-span-2"><input className="input" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="בית הלקוחות / הסטודיו / שם המקום" /></Field>
      </div>
      {f.shootDate && (
        <div className={`mt-3 rounded-xl p-3 text-sm ${chk?.conflict ? 'bg-bad/10 text-bad' : 'bg-good/10 text-good'}`}>
          <div className="flex items-center gap-2 font-medium">
            {chk?.conflict ? <AlertTriangle size={16} /> : '✓'} {niceHebrewDay(f.shootDate)}
            {chk?.conflict ? ` · שימי לב: ${chk.conflict}` : ' · אין התנגשות עם שבת או חג'}
          </div>
          {chk?.candleLighting && <div className="mt-1 text-xs opacity-80">הדלקת נרות {chk.candleLighting}{chk.havdalah ? ` · הבדלה ${chk.havdalah}` : ''}{chk.sunset ? ` · שקיעה ${chk.sunset}` : ''}</div>}
          {chk?.havdalah && !chk.candleLighting && <div className="mt-1 text-xs opacity-80">יציאת שבת {chk.havdalah}</div>}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-bg p-3 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.returning} onChange={(e) => set('returning', e.target.checked)} /> לקוחה חוזרת (הנחה של {policy.returningDiscountPct}%)</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.far} onChange={(e) => set('far', e.target.checked)} /> מיקום רחוק (תוספת {money(policy.outdoorSurcharge)})</label>
        <span className="mr-auto font-semibold">מחיר: {money(price)} {pkg && <span className="font-normal text-muted">· מקדמה {money(pkg.deposit)}</span>}</span>
      </div>
    </Modal>
  );
}
