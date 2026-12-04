import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, MessageSquarePlus, Send } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { correctionStats, money } from '../lib/logic';
import { hebDay } from '../lib/hebrew';
import { uid } from '../lib/images';
import { log, patchClient } from '../lib/ops';
import { useToast } from '../components/ui';
import SpreadView, { CoverView } from '../components/SpreadView';
import type { Client, Correction, Photo } from '../lib/types';
import { PortalFrame } from './PortalApp';

export default function AlbumProof({ client: c }: { client: Client }) {
  const { policy } = useBrand();
  const nav = useNavigate();
  const toast = useToast();
  const album = useLiveQuery(async () => (await db.albums.where('clientId').equals(c.id).first()) ?? null, [c.id]);
  const photoList = useLiveQuery(() => db.photos.where('clientId').equals(c.id).toArray(), [c.id]);
  const designs = useLiveQuery(() => db.designs.toArray(), []) ?? [];
  const photos = useMemo(() => new Map<string, Photo>((photoList ?? []).map((p) => [p.id, p])), [photoList]);

  const [notes, setNotes] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [busy, setBusy] = useState(false);

  const v = album?.versions[album.versions.length - 1];
  const stats = correctionStats(c, policy);
  const noteEntries = Object.entries(notes).filter(([, t]) => t.trim());
  const nNotes = noteEntries.length;
  const chargeableNow = Math.max(0, nNotes - stats.freeLeft);
  const costNow = chargeableNow * policy.albumCorrection;

  if (album === undefined || photoList === undefined) return <PortalFrame title="האלבום שלך" back=""><p className="mt-16 text-center text-muted">טוענת…</p></PortalFrame>;
  if (!album || !v) return <PortalFrame title="האלבום שלך" back=""><p className="mt-16 text-center text-muted">האלבום עדיין בעיצוב.</p></PortalFrame>;

  const approved = !!c.albumApprovedAt;
  const waiting = !approved && v.status !== 'sent';

  async function sendNotes() {
    if (!album || !v || !nNotes || busy) return;
    if (chargeableNow > 0 && !ack) return;
    setBusy(true);
    const free = stats.freeLeft;
    const fresh: Correction[] = noteEntries.map(([spreadId, text], i) => {
      const chargeable = i >= free;
      return { id: uid('cor'), albumVersion: v.n, spreadId, text: text.trim(), status: 'open', chargeable, price: chargeable ? policy.albumCorrection : 0, createdAt: Date.now() };
    });
    await db.albums.put({
      ...album, updatedAt: Date.now(),
      versions: album.versions.map((x) => (x.n === v.n ? { ...x, status: 'changes', spreads: x.spreads.map((s) => (notes[s.id]?.trim() ? { ...s, note: notes[s.id].trim() } : s)) } : x)),
    });
    await patchClient(c.id, (x) => ({
      corrections: [...x.corrections, ...fresh],
      activity: log(x, `הערות לאלבום (גרסה ${v.n}): ${fresh.length}${costNow ? `, מתוכן בתשלום: ${chargeableNow}` : ''}`, 'client'),
    }));
    setBusy(false);
    toast('ההערות נשלחו');
    nav('..', { relative: 'path' });
  }

  async function approve() {
    if (!album || !v || busy) return;
    setBusy(true);
    await db.albums.put({ ...album, updatedAt: Date.now(), versions: album.versions.map((x) => (x.n === v.n ? { ...x, status: 'approved' } : x)) });
    await patchClient(c.id, (x) => ({ albumApprovedAt: Date.now(), activity: log(x, `אישרה את האלבום להדפסה (גרסה ${v.n})`, 'client') }));
    setBusy(false);
    setConfirmApprove(false);
  }

  if (approved) {
    return (
      <PortalFrame title="האלבום שלך" back="">
        <div className="animate-pop mt-8 text-center">
          <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-good/15 text-good"><CheckCircle2 size={44} /></div>
          <h1 className="h-display mt-4 text-2xl font-semibold">האלבום אושר</h1>
          <p className="mt-1 text-sm text-muted">אושר ב-{hebDay(new Date(c.albumApprovedAt!))}. הוא בדרך להדפסה.</p>
        </div>
        <div className="mx-auto mt-6 max-w-[260px]"><CoverView album={album} photos={photos} designs={designs} /></div>
      </PortalFrame>
    );
  }

  return (
    <PortalFrame title="אישור האלבום" back="">
      {waiting ? (
        <div className="mt-12 text-center">
          <h1 className="h-display text-xl font-semibold">ההערות שלך אצלנו</h1>
          <p className="mx-auto mt-2 max-w-xs text-sm text-muted">מתקנות ונשלח גרסה חדשה לאישור.</p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm leading-6 text-muted">מדפדפים בכל העמודים. אם משהו צריך שינוי, לוחצים על &quot;הערה&quot; מתחת לעמוד הרלוונטי. אם הכול מושלם, מאשרים בסוף.</p>
          <div className="mb-4 rounded-2xl bg-surface p-3 text-sm shadow-soft">
            {stats.freeLeft > 0
              ? <>נותרו לך <b>{stats.freeLeft}</b> תיקונים ללא עלות. כל תיקון נוסף: {money(policy.albumCorrection)}.</>
              : <>התיקונים שכלולים בחבילה נוצלו. כל תיקון נוסף: <b>{money(policy.albumCorrection)}</b>.</>}
          </div>

          <div className="mx-auto mb-6 max-w-[240px]"><CoverView album={album} photos={photos} designs={designs} /><div className="mt-2 text-center text-xs text-muted">כריכה</div></div>

          <div className="-mx-2 space-y-6">
            {v.spreads.map((s, i) => (
              <section key={s.id}>
                <div className="px-2"><SpreadView spread={s} photos={photos} size={album.sizeKey} quality="preview" /></div>
                <div className="mt-2 flex items-center justify-between px-3">
                  <span className="text-xs text-muted">עמודים {i * 2 + 1} ו-{i * 2 + 2}</span>
                  <button className={`btn btn-sm ${notes[s.id]?.trim() ? 'btn-accent' : 'btn-outline'}`} onClick={() => setOpen(open === s.id ? null : s.id)}>
                    <MessageSquarePlus size={15} /> {notes[s.id]?.trim() ? 'הערה נוספה' : 'הערה'}
                  </button>
                </div>
                {open === s.id && (
                  <div className="mt-2 px-3">
                    <textarea className="input" rows={3} autoFocus value={notes[s.id] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))} placeholder="מה לשנות בעמוד הזה? למשל: להחליף את התמונה הימנית" />
                  </div>
                )}
              </section>
            ))}
          </div>

          <div className="mt-8 space-y-3 border-t border-line/70 pt-5">
            {nNotes > 0 ? (
              <>
                {chargeableNow > 0 && (
                  <label className="flex items-start gap-3 rounded-2xl border border-warn/40 bg-warn/8 p-3 text-sm leading-6">
                    <input type="checkbox" className="mt-1 h-5 w-5 accent-[rgb(var(--accent))]" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                    <span>{chargeableNow} מההערות חורגות מהתיקונים שכלולים בחבילה, ויחויבו ב-<b>{money(costNow)}</b> סה״כ. מאשרת.</span>
                  </label>
                )}
                <button className="btn btn-primary btn-lg w-full" disabled={busy || (chargeableNow > 0 && !ack)} onClick={sendNotes}><Send size={18} /> שליחת {nNotes} הערות</button>
              </>
            ) : (
              <button className="btn btn-accent btn-lg w-full" onClick={() => setConfirmApprove(true)}><CheckCircle2 size={18} /> הכול מושלם, מאשרת להדפסה</button>
            )}
            {v.sentAt && <p className="text-center text-xs text-muted">נשלח לאישור ב-{hebDay(new Date(v.sentAt))} · גרסה {v.n}</p>}
          </div>
        </>
      )}

      {confirmApprove && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-3 sm:items-center" onClick={() => setConfirmApprove(false)}>
          <div className="animate-pop w-full max-w-sm rounded-3xl bg-surface p-5 shadow-lift" onClick={(e) => e.stopPropagation()}>
            <h3 className="h-display text-lg font-semibold">לאשר להדפסה?</h3>
            <p className="mt-2 text-sm leading-6 text-muted">אחרי האישור האלבום עובר להדפסה ושינויים כבר יהיו בתשלום. עברת על כל העמודים?</p>
            <div className="mt-4 flex gap-2">
              <button className="btn btn-ghost flex-1" onClick={() => setConfirmApprove(false)}>עוד רגע</button>
              <button className="btn btn-accent flex-1" disabled={busy} onClick={approve}>{busy ? 'מאשרת…' : 'מאשרת'}</button>
            </div>
          </div>
        </div>
      )}
    </PortalFrame>
  );
}
