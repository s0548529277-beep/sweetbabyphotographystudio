import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Heart, MessageSquare, X } from 'lucide-react';
import { db, getKV } from '../lib/db';
import { useBrand } from '../brand';
import { diffDays, niceHebrewDay, todayISO } from '../lib/hebrew';
import { previewUrl, thumbUrl, uid } from '../lib/images';
import { money } from '../lib/logic';
import { log, patchClient } from '../lib/ops';
import { Modal, useToast } from '../components/ui';
import type { Client, Payment, Photo } from '../lib/types';
import { PortalFrame } from './PortalApp';
import { DEFAULT_UPSELLS, type Upsell } from './upsells';

export default function Selection({ client: c }: { client: Client }) {
  useBrand();
  const nav = useNavigate();
  const toast = useToast();
  const photos = useLiveQuery(() => db.photos.where('clientId').equals(c.id).sortBy('order'), [c.id]);
  const catalog = useLiveQuery(() => getKV<Upsell[]>('upsells', DEFAULT_UPSELLS), []) ?? DEFAULT_UPSELLS;

  const [onlyHearts, setOnlyHearts] = useState(false);
  const [lb, setLb] = useState<number | null>(null);
  const [over, setOver] = useState<Photo | null>(null);
  const [finish, setFinish] = useState(false);
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState<string | null>(null);

  const pool = useMemo(() => (photos ?? []).filter((p) => p.inSelection), [photos]);
  const shown = useMemo(() => (onlyHearts ? pool.filter((p) => p.heart) : pool), [pool, onlyHearts]);
  const hearts = pool.filter((p) => p.heart).length;
  const extraBought = c.upsells.find((u) => u.id === 'extra_photo')?.qty ?? 0;
  const quota = c.pkg.photosToSelect;
  const limit = quota + extraBought;
  const extraCount = Math.max(0, hearts - quota);
  const extraPrice = extraCount * c.pkg.extraPhotoPrice;
  const picksTotal = catalog.filter((u) => chosen[u.id]).reduce((s, u) => s + u.price, 0);

  if (c.selectionDoneAt) {
    return (
      <PortalFrame title="בחירת תמונות" back="">
        <div className="animate-pop mt-12 text-center">
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-accent/15 text-accent"><Heart size={38} fill="currentColor" /></div>
          <h1 className="h-display mt-4 text-2xl font-semibold">הבחירה נשלחה</h1>
          <p className="mx-auto mt-2 max-w-xs text-sm text-muted">קיבלנו את הבחירה שלך ({hearts || 'התמונות'}). עכשיו עוברות לעריכה, ונעדכן אותך כשהאלבום מוכן.</p>
        </div>
      </PortalFrame>
    );
  }
  if (c.stage < 6) {
    return (
      <PortalFrame title="בחירת תמונות" back="">
        <p className="mt-16 text-center text-muted">הגלריה עוד לא נפתחה לבחירה. נשלח לך הודעה כשהיא מוכנה.</p>
      </PortalFrame>
    );
  }
  if (photos === undefined) return <PortalFrame title="בחירת תמונות" back=""><p className="mt-16 text-center text-muted">טוענת…</p></PortalFrame>;

  async function toggle(p: Photo) {
    if (p.heart) { await db.photos.update(p.id, { heart: false }); return; }
    if (hearts >= limit) { setOver(p); return; }
    setPulse(p.id); setTimeout(() => setPulse(null), 500);
    await db.photos.update(p.id, { heart: true });
  }

  async function buyExtra() {
    if (!over) return;
    const p = over;
    await patchClient(c.id, (x) => {
      const cur = x.upsells.find((u) => u.id === 'extra_photo');
      const ups = cur
        ? x.upsells.map((u) => (u.id === 'extra_photo' ? { ...u, qty: u.qty + 1 } : u))
        : [...x.upsells, { id: 'extra_photo', label: 'תמונה נוספת', price: x.pkg.extraPhotoPrice, qty: 1 }];
      return { upsells: ups };
    });
    await db.photos.update(p.id, { heart: true });
    setOver(null);
  }

  async function send() {
    if (busy || hearts === 0) return;
    setBusy(true);
    const catIds = catalog.map((u) => u.id);
    await patchClient(c.id, (x) => {
      const picks = catalog.filter((u) => chosen[u.id]).map((u) => ({ id: u.id, label: u.label, price: u.price, qty: 1 }));
      const extra = Math.max(0, hearts - x.pkg.photosToSelect);
      const ups = x.upsells.filter((u) => u.id !== 'extra_photo' && !catIds.includes(u.id));
      const nextUps = [...ups, ...picks, ...(extra ? [{ id: 'extra_photo', label: 'תמונה נוספת', price: x.pkg.extraPhotoPrice, qty: extra }] : [])];
      const pay: Payment[] = [...x.payments];
      if (extra) pay.push({ id: uid('pay'), label: extra === 1 ? 'תמונה נוספת אחת' : `${extra} תמונות נוספות`, amount: extra * x.pkg.extraPhotoPrice, status: 'due', kind: 'extra' });
      for (const p of picks) pay.push({ id: uid('pay'), label: p.label, amount: p.price, status: 'due', kind: 'upsell' });
      return {
        upsells: nextUps, payments: pay, selectionDoneAt: Date.now(), stage: 7,
        activity: log(x, `בחרה ${hearts} תמונות${extra ? ` (מתוכן ${extra} נוספות בתשלום)` : ''}${picks.length ? ` + ${picks.map((p) => p.label).join(', ')}` : ''}`, 'client'),
      };
    });
    setBusy(false);
    setFinish(false);
    toast('הבחירה נשלחה, תודה!');
    nav('..', { relative: 'path' });
  }

  const left = c.selectionDeadline ? diffDays(c.selectionDeadline, todayISO()) : null;

  return (
    <PortalFrame title="בחירת תמונות" back="">
      <div className="sticky top-[72px] z-10 -mx-4 mb-3 border-b border-line/70 bg-bg/95 px-4 pb-3 pt-1 backdrop-blur">
        <div className="flex items-end justify-between">
          <div><span className="h-display text-2xl font-semibold">{hearts}</span><span className="text-sm text-muted"> מתוך {limit} תמונות</span></div>
          {left !== null && <span className={`text-xs ${left < 0 ? 'text-bad' : 'text-muted'}`}>{left < 0 ? 'עבר המועד שנקבע' : `עד ${niceHebrewDay(c.selectionDeadline!)}`}</span>}
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10"><div className={`h-full rounded-full transition-all ${hearts > quota ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${Math.min(100, (hearts / Math.max(1, limit)) * 100)}%` }} /></div>
        <div className="mt-2.5 flex gap-2">
          <button className={`chip ${!onlyHearts ? 'bg-brand text-brand-ink' : 'bg-ink/5'}`} onClick={() => setOnlyHearts(false)}>כל התמונות ({pool.length})</button>
          <button className={`chip ${onlyHearts ? 'bg-brand text-brand-ink' : 'bg-ink/5'}`} onClick={() => setOnlyHearts(true)}>♥ שבחרתי ({hearts})</button>
        </div>
      </div>

      {pool.length === 0 ? <p className="mt-10 text-center text-muted">אין עדיין תמונות בגלריה.</p> : shown.length === 0 ? (
        <p className="mt-10 text-center text-sm text-muted">עוד לא סימנת תמונות. לוחצים על הלב בפינה של כל תמונה.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {shown.map((p, i) => (
            <div key={p.id} className="relative aspect-[4/5] overflow-hidden rounded-xl bg-ink/5">
              <button className="absolute inset-0" onClick={() => setLb(i)} aria-label="הגדלה">
                <img src={thumbUrl(p)} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
              {p.note && <span className="pointer-events-none absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-black/45 text-white"><MessageSquare size={12} /></span>}
              <button onClick={() => toggle(p)} aria-label={p.heart ? 'הסרת סימון' : 'סימון'}
                className={`absolute bottom-1.5 left-1.5 grid h-10 w-10 place-items-center rounded-full shadow-soft transition active:scale-90 ${p.heart ? 'bg-accent text-white' : 'bg-white/90 text-ink/70'} ${pulse === p.id ? 'animate-heart' : ''}`}>
                <Heart size={20} fill={p.heart ? 'currentColor' : 'none'} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-[520px] border-t border-line/70 bg-bg/95 p-3 backdrop-blur">
        <button className="btn btn-accent btn-lg w-full" disabled={hearts === 0} onClick={() => setFinish(true)}>סיימתי, לשליחה ({hearts})</button>
      </div>
      <div className="h-20" />

      {lb !== null && shown[lb] && <Lightbox list={shown} index={lb} setIndex={setLb} onHeart={toggle} />}

      <Modal open={!!over} onClose={() => setOver(null)} title="הגעת למכסה"
        footer={<><button className="btn btn-ghost" onClick={() => setOver(null)}>לא עכשיו</button><button className="btn btn-accent" onClick={buyExtra}>להוסיף ב-{money(c.pkg.extraPhotoPrice)}</button></>}>
        <p className="text-sm leading-6">החבילה כוללת {quota} תמונות. אפשר להוסיף עוד תמונה ב-<b>{money(c.pkg.extraPhotoPrice)}</b>, או להוריד סימון מתמונה אחרת.</p>
      </Modal>

      <Modal open={finish} onClose={() => setFinish(false)} title="לפני שליחה"
        footer={<><button className="btn btn-ghost" onClick={() => setFinish(false)}>חזרה</button><button className="btn btn-accent" disabled={busy} onClick={send}>{busy ? 'שולחת…' : 'שליחה לצלמת'}</button></>}>
        <div className="space-y-4 text-sm">
          <div className="rounded-xl bg-bg p-3">{hearts === 1 ? <>בחרת <b>תמונה אחת</b></> : <>בחרת <b>{hearts}</b> תמונות</>}{hearts < quota ? <> מתוך {quota} שכלולות בחבילה</> : null}.
            {extraCount > 0 && <div className="mt-1 text-warn">{extraCount === 1 ? 'אחת מהן נוספת' : `${extraCount} מהן נוספות`}: {money(extraPrice)}</div>}
          </div>
          <div>
            <div className="mb-2 font-semibold">רוצה להוסיף משהו? (לא חובה)</div>
            <div className="space-y-2">
              {catalog.map((u) => (
                <label key={u.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${chosen[u.id] ? 'border-accent bg-accent/8' : 'border-line'}`}>
                  <input type="checkbox" className="mt-1 h-5 w-5 accent-[rgb(var(--accent))]" checked={!!chosen[u.id]} onChange={(e) => setChosen((x) => ({ ...x, [u.id]: e.target.checked }))} />
                  <span className="min-w-0 flex-1"><span className="block font-medium">{u.label}</span><span className="block text-xs text-muted">{u.desc}</span></span>
                  <span className="shrink-0 font-semibold">{money(u.price)}</span>
                </label>
              ))}
            </div>
          </div>
          {(extraPrice > 0 || picksTotal > 0) && <div className="flex justify-between border-t border-line pt-3 font-semibold"><span>סה״כ תוספות</span><span>{money(extraPrice + picksTotal)}</span></div>}
        </div>
      </Modal>
    </PortalFrame>
  );
}

function Lightbox({ list, index, setIndex, onHeart }: { list: Photo[]; index: number; setIndex: (i: number | null) => void; onHeart: (p: Photo) => void }) {
  const p = list[index];
  const [note, setNote] = useState(p.note ?? '');
  const [noteOpen, setNoteOpen] = useState(!!p.note);
  const x0 = useRef<number | null>(null);
  useEffect(() => { setNote(p.note ?? ''); setNoteOpen(!!p.note); }, [p.id, p.note]);

  const go = (d: number) => setIndex(Math.min(list.length - 1, Math.max(0, index + d)));
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIndex(null);
      if (e.key === 'ArrowLeft') setIndex(Math.min(list.length - 1, index + 1));
      if (e.key === 'ArrowRight') setIndex(Math.max(0, index - 1));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [index, list.length, setIndex]);

  async function saveNote() {
    const t = note.trim();
    if (t !== (p.note ?? '')) await db.photos.update(p.id, { note: t || undefined });
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-black" onTouchStart={(e) => { x0.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (x0.current === null) return; const dx = e.changedTouches[0].clientX - x0.current; x0.current = null; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); }}>
      <div className="flex items-center justify-between px-4 py-3 pt-8 text-white">
        <span dir="ltr" className="text-sm opacity-80">{index + 1} / {list.length}</span>
        <button className="grid h-9 w-9 place-items-center rounded-full bg-white/15" onClick={() => { saveNote(); setIndex(null); }} aria-label="סגירה"><X size={18} /></button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2">
        <img src={previewUrl(p)} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        {index > 0 && <button className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/20 text-white" onClick={() => { saveNote(); go(-1); }} aria-label="הקודמת"><ChevronRight size={22} /></button>}
        {index < list.length - 1 && <button className="absolute left-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/20 text-white" onClick={() => { saveNote(); go(1); }} aria-label="הבאה"><ChevronLeft size={22} /></button>}
      </div>
      <div className="space-y-2 px-4 pb-6 pt-3">
        {noteOpen && <textarea className="input !bg-white/10 !text-white placeholder:!text-white/50" rows={2} value={note} onChange={(e) => setNote(e.target.value)} onBlur={saveNote} placeholder="הערה לצלמת על התמונה הזו (לא חובה)" />}
        <div className="flex gap-2">
          <button className={`btn btn-lg flex-1 ${p.heart ? 'btn-accent' : '!bg-white !text-ink'}`} onClick={() => onHeart(p)}><Heart size={20} fill={p.heart ? 'currentColor' : 'none'} /> {p.heart ? 'נבחרה' : 'לבחור'}</button>
          <button className="btn btn-lg !bg-white/15 !text-white" onClick={() => setNoteOpen((v) => !v)} aria-label="הערה"><MessageSquare size={20} /></button>
        </div>
      </div>
    </div>
  );
}
