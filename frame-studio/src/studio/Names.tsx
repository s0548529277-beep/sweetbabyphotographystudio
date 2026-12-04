import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Copy, Download, Plus, Save, Trash2 } from 'lucide-react';
import { db } from '../lib/db';
import { BUILTIN_FONTS } from '../lib/builtinFonts';
import { addDaysISO, checkDay, fullGreg, hebFull } from '../lib/hebrew';
import { copyText, download, uid, useBlobUrl } from '../lib/images';
import { renderDetailsPng, renderNamePng } from '../lib/nameArt';
import { log, patchClient } from '../lib/ops';
import { SHOOT_TYPES, type NameDesign, type ShootType } from '../lib/types';
import { Chip, Empty, Field, useToast } from '../components/ui';

const COLORS = ['#F5ECDD', '#FFFFFF', '#EBD9BF', '#5B4636', '#B07A57'];
const BACKS = [{ k: '#5B4636', l: 'חום' }, { k: '#8A6D55', l: 'בהיר' }, { k: '#CDBFAE', l: 'חול' }, { k: 'check', l: 'שקוף' }];

export default function Names() {
  const [tab, setTab] = useState<'design' | 'captions'>('design');
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-display text-3xl font-semibold">שמות וכיתובים</h1>
          <p className="mt-1 text-sm text-muted">עיצוב שם ופרטי לידה כקבצי PNG שקופים לאלבום, ובנק כיתובים מוכן.</p>
        </div>
        <div className="flex gap-1 rounded-full bg-ink/5 p-1">
          {([['design', 'עיצוב שם ופרטים'], ['captions', 'בנק כיתובים']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === k ? 'bg-surface shadow-soft' : 'text-muted'}`}>{l}</button>
          ))}
        </div>
      </div>
      {tab === 'design' ? <DesignTab /> : <CaptionsTab />}
    </div>
  );
}

// ---------- עיצוב שם ופרטים ----------
function DesignTab() {
  const [sp] = useSearchParams();
  const toast = useToast();
  const clients = useLiveQuery(() => db.clients.filter((c) => !c.lead).toArray(), []) ?? [];
  const uploaded = useLiveQuery(() => db.fonts.toArray(), []) ?? [];
  const designs = useLiveQuery(() => db.designs.reverse().sortBy('createdAt'), []) ?? [];
  const albums = useLiveQuery(() => db.albums.toArray(), []) ?? [];

  const [clientId, setClientId] = useState(sp.get('client') ?? '');
  const [lang, setLang] = useState<'he' | 'en'>('he');
  const [nameHe, setNameHe] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [birth, setBirth] = useState('');
  const [time, setTime] = useState('');
  const [weight, setWeight] = useState('');
  const [hospital, setHospital] = useState('');
  const [after, setAfter] = useState<boolean | null>(null);
  const [family, setFamily] = useState('Playpen Sans Hebrew');
  const [color, setColor] = useState(COLORS[0]);
  const [ornament, setOrnament] = useState(true);
  const [back, setBack] = useState('#5B4636');
  const [nameUrl, setNameUrl] = useState<string>();
  const [detUrl, setDetUrl] = useState<string>();
  const blobs = useRef<{ name?: Blob; det?: Blob }>({});

  const client = clients.find((c) => c.id === clientId);
  const loaded = useRef('');
  useEffect(() => {
    if (!client || loaded.current === client.id) return;
    loaded.current = client.id;
    const b = client.baby;
    setNameHe(b.nameHe ?? ''); setNameEn(b.nameEn ?? ''); setBirth(b.gregorianBirth ?? ''); setTime(b.birthTime ?? '');
    setWeight(b.weightKg ?? ''); setHospital(b.hospital ?? ''); setLang(b.captionLang ?? 'he'); setAfter(null);
  }, [client]);

  const sunset = useMemo(() => (birth ? checkDay(birth).sunset : undefined), [birth]);
  const autoAfter = !!(time && sunset && time >= sunset);
  const isAfter = after ?? autoAfter;
  const hebDate = birth ? hebFull(isAfter ? addDaysISO(birth, 1) : birth) : '';
  const gregEn = birth ? new Date(birth + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const rtl = lang === 'he';
  const text = (rtl ? nameHe : nameEn || nameHe).trim();
  const dateLine = !birth ? undefined : rtl ? hebDate : gregEn;

  const items = [
    { icon: 'clock' as const, label: rtl ? 'שעת לידה' : 'Time', value: time },
    { icon: 'scale' as const, label: rtl ? 'משקל' : 'Weight', value: weight ? `${weight} ${rtl ? 'ק״ג' : 'kg'}` : '' },
    { icon: 'hospital' as const, label: rtl ? 'בית חולים' : 'Hospital', value: hospital },
  ];

  // רינדור מתעדכן
  useEffect(() => {
    let dead = false;
    const t = setTimeout(async () => {
      const n = text ? await renderNamePng({ text, dateLine, family, color, rtl, ornament }) : undefined;
      const d = await renderDetailsPng({ family, color, rtl, items });
      if (dead) return;
      blobs.current = { name: n, det: d };
      setNameUrl((u) => { if (u) URL.revokeObjectURL(u); return n ? URL.createObjectURL(n) : undefined; });
      setDetUrl((u) => { if (u) URL.revokeObjectURL(u); return URL.createObjectURL(d); });
    }, 200);
    return () => { dead = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, dateLine, family, color, rtl, ornament, time, weight, hospital]);

  const fontOpts = [...BUILTIN_FONTS.map((f) => ({ family: f.family, label: f.label })), ...uploaded.map((f) => ({ family: f.family, label: `${f.family} (שלי)` }))];
  const label = client?.name ?? text ?? 'עיצוב';

  async function save(kind: 'name' | 'details') {
    const blob = kind === 'name' ? blobs.current.name : blobs.current.det;
    if (!blob) return;
    const d: NameDesign = { id: uid('dz'), clientId: client?.id, name: `${label} · ${kind === 'name' ? 'שם' : 'פרטים'}`, png: blob, kind, createdAt: Date.now() };
    await db.designs.put(d);
    toast('נשמר במאגר העיצובים');
    return d;
  }
  async function saveToClient() {
    if (!client) return;
    await patchClient(client.id, (c) => ({ baby: { ...c.baby, nameHe, nameEn, gregorianBirth: birth || undefined, birthTime: time || undefined, weightKg: weight || undefined, hospital: hospital || undefined, captionLang: lang }, activity: log(c, 'פרטי התינוק עודכנו') }));
    toast('הפרטים נשמרו בכרטיס הלקוחה');
  }
  async function toCover() {
    if (!client) return;
    const al = albums.find((a) => a.clientId === client.id);
    if (!al) { toast('עוד אין אלבום ללקוחה הזו', 'bad'); return; }
    const d = await save('name');
    if (d) { await db.albums.put({ ...al, coverNameDesignId: d.id, updatedAt: Date.now() }); toast('העיצוב הוצב על הכריכה'); }
  }

  const bg = back === 'check' ? { backgroundImage: 'linear-gradient(45deg,#ddd 25%,transparent 25%,transparent 75%,#ddd 75%),linear-gradient(45deg,#ddd 25%,#fff 25%,#fff 75%,#ddd 75%)', backgroundSize: '24px 24px', backgroundPosition: '0 0,12px 12px' } : { background: back };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="card space-y-3.5 p-5">
        <Field label="לקוחה (אופציונלי)">
          <select className="input" value={clientId} onChange={(e) => { setClientId(e.target.value); loaded.current = ''; }}>
            <option value="">עיצוב חופשי</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.baby.nameHe ? ` · ${c.baby.nameHe}` : ''}</option>)}
          </select>
        </Field>
        <div className="flex gap-2">
          {([['he', 'כיתוב בעברית'], ['en', 'כיתוב באנגלית']] as const).map(([k, l]) => <button key={k} onClick={() => setLang(k)} className={`btn flex-1 ${lang === k ? 'btn-primary' : 'btn-outline'}`}>{l}</button>)}
        </div>
        <Field label="שם בעברית"><input className="input" value={nameHe} onChange={(e) => setNameHe(e.target.value)} placeholder="נועם" /></Field>
        <Field label="שם באנגלית"><input className="input ltr" dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="Noam" /></Field>
        <Field label="תאריך לידה" hint={hebDate ? `${hebDate}${isAfter ? ' (אחרי השקיעה)' : ''} · ${fullGreg(birth)}` : undefined}>
          <input type="date" className="input" value={birth} onChange={(e) => { setBirth(e.target.value); setAfter(null); }} />
        </Field>
        {birth && time && (
          <label className="flex items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={isAfter} onChange={(e) => setAfter(e.target.checked)} /> נולד אחרי השקיעה (התאריך העברי מתקדם ליום הבא){sunset ? ` · שקיעה ${sunset}` : ''}
          </label>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="שעה"><input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          <Field label="משקל (ק״ג)"><input className="input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="3.250" /></Field>
        </div>
        <Field label="בית חולים"><input className="input" value={hospital} onChange={(e) => setHospital(e.target.value)} /></Field>
        <hr className="border-line/70" />
        <Field label="פונט השם" hint="אפשר להוסיף פונט משלך בעמוד פונטים">
          <select className="input" value={family} onChange={(e) => setFamily(e.target.value)} style={{ fontFamily: family }}>
            {fontOpts.map((f) => <option key={f.family} value={f.family}>{f.label}</option>)}
          </select>
        </Field>
        <Field label="צבע">
          <div className="flex gap-2">{COLORS.map((c) => <button key={c} aria-label={c} onClick={() => setColor(c)} className={`h-8 w-8 rounded-full border border-line ${color === c ? 'ring-2 ring-accent ring-offset-2' : ''}`} style={{ background: c }} />)}</div>
        </Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ornament} onChange={(e) => setOrnament(e.target.checked)} /> ענפים משני צדי השם</label>
        {client && <button className="btn btn-outline btn-sm" onClick={saveToClient}><Save size={15} /> שמירת הפרטים בכרטיס הלקוחה</button>}
      </div>

      <div className="space-y-5">
        <div className="card p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h3 className="h-display font-semibold">תצוגה</h3>
            <span className="text-xs text-muted">הקובץ שקוף. הרקע כאן רק לתצוגה.</span>
            <div className="mr-auto flex gap-1.5">{BACKS.map((b) => <button key={b.k} onClick={() => setBack(b.k)} className={`chip ${back === b.k ? 'bg-brand text-brand-ink' : 'bg-ink/5'}`}>{b.l}</button>)}</div>
          </div>
          <div className="space-y-3 rounded-2xl p-4" style={bg}>
            <div className="rounded-xl p-2">{nameUrl ? <img src={nameUrl} alt="עיצוב שם" className="mx-auto max-h-64" /> : <p className="py-14 text-center text-sm text-white/70">מקלידים שם כדי לראות את העיצוב</p>}</div>
            <div className="rounded-xl p-2"><img src={detUrl} alt="פרטי לידה" className="mx-auto max-h-44" /></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={!nameUrl} onClick={() => blobs.current.name && download(blobs.current.name, `${label} שם.png`)}><Download size={16} /> הורדת PNG של השם</button>
            <button className="btn btn-primary" onClick={() => blobs.current.det && download(blobs.current.det, `${label} פרטים.png`)}><Download size={16} /> הורדת PNG של הפרטים</button>
            <button className="btn btn-outline" disabled={!nameUrl} onClick={() => save('name')}><Save size={16} /> שמירת השם במאגר</button>
            <button className="btn btn-outline" onClick={() => save('details')}><Save size={16} /> שמירת הפרטים במאגר</button>
            {client && <button className="btn btn-accent" disabled={!nameUrl} onClick={toCover}><BookOpen size={16} /> הצבה על הכריכה</button>}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="h-display mb-3 font-semibold">מאגר עיצובים</h3>
          {designs.length === 0 ? <Empty title="עוד אין עיצובים שמורים" sub="עיצובים ששמרת מופיעים כאן וזמינים לכריכת האלבום." /> : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{designs.map((d) => <DesignCard key={d.id} d={d} />)}</div>
          )}
        </div>
      </div>
    </div>
  );
}

function DesignCard({ d }: { d: NameDesign }) {
  const url = useBlobUrl(d.png);
  return (
    <div className="rounded-2xl border border-line/70 p-2.5">
      <div className="grid h-28 place-items-center rounded-xl bg-[#5B4636] p-2">{url && <img src={url} alt="" className="max-h-full max-w-full" />}</div>
      <div className="mt-2 flex items-center gap-2">
        <div className="min-w-0 flex-1 truncate text-xs">{d.name}</div>
        <button className="btn btn-ghost btn-sm !p-1.5" aria-label="הורדה" onClick={() => download(d.png, `${d.name}.png`)}><Download size={15} /></button>
        <button className="btn btn-ghost btn-sm !p-1.5 !text-bad" aria-label="מחיקה" onClick={() => db.designs.delete(d.id)}><Trash2 size={15} /></button>
      </div>
    </div>
  );
}

// ---------- בנק כיתובים ----------
function CaptionsTab() {
  const toast = useToast();
  const caps = useLiveQuery(() => db.captions.toArray(), []) ?? [];
  const [text, setText] = useState('');
  const [types, setTypes] = useState<ShootType[]>([]);
  const [filter, setFilter] = useState<ShootType | 'all'>('all');
  const shown = caps.filter((c) => filter === 'all' || c.types.length === 0 || c.types.includes(filter));

  async function add() {
    const t = text.trim();
    if (!t) return;
    await db.captions.put({ id: uid('cap'), text: t, types });
    setText(''); setTypes([]);
  }
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
      <div className="card space-y-3 p-5">
        <h3 className="h-display font-semibold">כיתוב חדש</h3>
        <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="כמה מילים שמתאימות לכפולה באלבום" />
        <div>
          <div className="label">מתאים ל (ריק = לכולם)</div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(SHOOT_TYPES) as ShootType[]).map((k) => (
              <button key={k} onClick={() => setTypes((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]))} className={`chip ${types.includes(k) ? 'bg-brand text-brand-ink' : 'bg-ink/5'}`}>{SHOOT_TYPES[k].emoji} {SHOOT_TYPES[k].label}</button>
            ))}
          </div>
        </div>
        <button className="btn btn-primary" onClick={add} disabled={!text.trim()}><Plus size={16} /> הוספה לבנק</button>
      </div>
      <div className="card p-5">
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <button onClick={() => setFilter('all')} className={`chip ${filter === 'all' ? 'bg-brand text-brand-ink' : 'bg-ink/5'}`}>הכול ({caps.length})</button>
          {(Object.keys(SHOOT_TYPES) as ShootType[]).map((k) => <button key={k} onClick={() => setFilter(k)} className={`chip ${filter === k ? 'bg-brand text-brand-ink' : 'bg-ink/5'}`}>{SHOOT_TYPES[k].label}</button>)}
        </div>
        {shown.length === 0 ? <Empty title="אין כיתובים כאן" /> : (
          <ul className="divide-y divide-line/70">
            {shown.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5">
                <span className="flex-1 text-[15px]">{c.text}</span>
                {c.types.length > 0 && <span className="hidden gap-1 sm:flex">{c.types.map((t) => <Chip key={t}>{SHOOT_TYPES[t].label}</Chip>)}</span>}
                <button className="btn btn-ghost btn-sm !p-1.5" aria-label="העתקה" onClick={async () => { toast((await copyText(c.text)) ? 'הועתק' : 'ההעתקה נחסמה בדפדפן'); }}><Copy size={15} /></button>
                <button className="btn btn-ghost btn-sm !p-1.5 !text-bad" aria-label="מחיקה" onClick={() => db.captions.delete(c.id)}><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-muted">הכיתובים זמינים בסטודיו האלבום בלחיצה אחת. <Link to="/albums" className="underline">לאלבומים</Link></p>
      </div>
    </div>
  );
}
