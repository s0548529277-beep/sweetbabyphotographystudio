import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Check, Eye, MessageCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { Chip, Field, Modal, SectionTitle, useConfirm, useToast } from '../components/ui';
import Composer from '../components/Composer';
import PortalPreview from '../components/PortalPreview';
import { ApprovePanel, AlbumPanel, CullPanel, ContractPanel, EditPanel, PlanPanel, SelectPanel, SendPanel, UploadPanel } from './stages';
import { correctionStats, dueTotal, money, paidTotal, waLink } from '../lib/logic';
import { addPayment, patchClient, setPayment } from '../lib/ops';
import { niceHebrewDay, shortGreg } from '../lib/hebrew';
import { SHOOT_TYPES, STAGES, type Client, type StageNo } from '../lib/types';

const PANELS = { 1: ContractPanel, 2: PlanPanel, 3: UploadPanel, 4: CullPanel, 5: SendPanel, 6: SelectPanel, 7: EditPanel, 8: AlbumPanel, 9: ApprovePanel } as const;

export default function ClientPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const { policy } = useBrand();
  const toast = useToast();
  const { ask, node: confirmNode } = useConfirm();
  const client = useLiveQuery(() => db.clients.get(id!), [id]);
  const photos = useLiveQuery(() => db.photos.where('clientId').equals(id!).sortBy('order'), [id]) ?? [];
  const [view, setView] = useState<StageNo | null>(null);
  const [compose, setCompose] = useState<{ open: boolean; tpl?: string }>({ open: false });
  const [prev, setPrev] = useState(false);
  const [edit, setEdit] = useState(false);
  const [payOpen, setPayOpen] = useState(false);

  useEffect(() => { setView(null); }, [id]);
  useEffect(() => {
    const m = sp.get('msg');
    if (m && client) { setCompose({ open: true, tpl: m }); sp.delete('msg'); setSp(sp, { replace: true }); }
  }, [sp, client]);

  if (client === undefined) return <div className="py-20 text-center text-muted">טוענת…</div>;
  if (client === null || !client) return <div className="py-20 text-center">הלקוחה לא נמצאה. <Link className="underline" to="/clients">חזרה לרשימה</Link></div>;
  const c = client;
  const current = view ?? c.stage;
  const Panel = PANELS[current];
  const st = correctionStats(c, policy);
  const due = dueTotal(c);

  const panelProps = { client: c, photos, compose: (tpl?: string) => setCompose({ open: true, tpl }), preview: () => setPrev(true) };

  return (
    <div className="space-y-5">
      <Link to="/clients" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowRight size={15} /> כל הלקוחות</Link>

      <div className="card flex flex-wrap items-center gap-4 p-5">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-bg text-3xl">{SHOOT_TYPES[c.type].emoji}</span>
        <div className="min-w-[200px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="h-display text-2xl font-semibold">{c.name}</h1>
            <Chip tone="brand" className="tracking-widest">{c.code}</Chip>
            {c.done && <Chip tone="good">הסתיים</Chip>}
            {c.returning && <Chip tone="accent">לקוחה חוזרת</Chip>}
          </div>
          <p className="mt-1 text-sm text-muted">{SHOOT_TYPES[c.type].label} · חבילה {c.pkg.name} · {c.pkg.photosToSelect} תמונות · {c.pkg.albumPages} עמודים{c.shootDate ? ` · ${niceHebrewDay(c.shootDate)} (${shortGreg(c.shootDate)})` : ''}</p>
          <p className="mt-0.5 text-xs text-muted" dir="ltr" style={{ textAlign: 'right' }}>{c.phone}{c.email ? ` · ${c.email}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-outline" onClick={() => setPrev(true)}><Eye size={15} /> תצוגת לקוחה</button>
          <button className="btn btn-outline" onClick={() => setCompose({ open: true })}><MessageCircle size={15} /> הודעה</button>
          <button className="btn btn-ghost" onClick={() => setEdit(true)} aria-label="עריכת פרטים"><Pencil size={15} /></button>
        </div>
      </div>

      {c.lead && (
        <div className="card flex flex-wrap items-center gap-3 border-accent/40 bg-accent/10 p-4 text-sm">
          <span className="flex-1">זו פנייה ולא לקוחה פעילה{c.statusLabel ? ` (${c.statusLabel})` : ''}. כשסוגרים, אפשר להפוך אותה ללקוחה ולהתחיל את המסלול.</span>
          <button className="btn btn-primary" onClick={async () => { await patchClient(c.id, (x) => ({ lead: false, activity: [{ at: Date.now(), text: 'הפכה מפנייה ללקוחה', who: 'studio' as const }, ...x.activity] })); toast('הפנייה הפכה ללקוחה'); }}>הפכי ללקוחה</button>
        </div>
      )}
      {!!c.flags?.length && !c.flagsReviewedAt && (
        <div className="card border-warn/40 bg-warn/10 p-4 text-sm">
          <div className="mb-1.5 font-semibold">⚠ דברים לבדוק אצל הלקוחה הזו</div>
          <ul className="list-disc space-y-1 pr-5">{c.flags.map((f, i) => <li key={i}>{f}</li>)}</ul>
          <button className="btn btn-outline mt-3" onClick={async () => { await patchClient(c.id, { flagsReviewedAt: Date.now() }); toast('סומן כנבדק'); }}><Check size={14} /> סומן כנבדק</button>
        </div>
      )}

      {/* מסלול 9 השלבים */}
      <div className="scroll-thin -mx-4 overflow-x-auto px-4">
        <ol className="flex min-w-max gap-2">
          {STAGES.map((s) => {
            const isDone = c.done || s.no < c.stage;
            const isCur = !c.done && s.no === c.stage;
            const sel = current === s.no;
            return (
              <li key={s.no}>
                <button onClick={() => setView(s.no)}
                  className={`flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition ${sel ? 'border-brand bg-brand text-brand-ink shadow-soft' : isCur ? 'border-accent bg-accent/10 text-brand' : isDone ? 'border-good/30 bg-good/10 text-good' : 'border-line bg-surface text-ink/60'}`}>
                  <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${sel ? 'bg-white/20' : isDone ? 'bg-good text-white' : isCur ? 'bg-accent text-white' : 'bg-ink/10'}`}>{isDone ? <Check size={12} /> : s.no}</span>
                  {s.label}
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <div className="mb-4">
            <h2 className="h-display text-xl font-semibold">{current}. {STAGES[current - 1].label}</h2>
            <p className="text-sm text-muted">{STAGES[current - 1].hint}</p>
            {current !== c.stage && !c.done && <button className="mt-2 text-xs text-accent underline" onClick={() => setView(null)}>חזרה לשלב הנוכחי ({c.stage})</button>}
          </div>
          <Panel {...panelProps} />
        </section>

        <aside className="space-y-5">
          <section className="card p-5">
            <SectionTitle right={<button className="btn btn-soft btn-sm" onClick={() => setPayOpen(true)}><Plus size={13} /> חיוב</button>}>תשלומים</SectionTitle>
            <ul className="space-y-1.5">
              {c.payments.map((p) => (
                <li key={p.id} className="flex items-center gap-2 text-sm">
                  <button className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${p.status === 'paid' ? 'border-good bg-good text-white' : 'border-line'}`} onClick={() => setPayment(c.id, p.id, p.status === 'paid' ? 'due' : 'paid')} aria-label="סימון שולם">{p.status === 'paid' && <Check size={12} />}</button>
                  <span className="flex-1">{p.label}</span><span className={p.status === 'paid' ? 'text-muted line-through' : 'font-medium'}>{money(p.amount)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-bg px-3 py-2 text-sm"><span>שולם {money(paidTotal(c))}</span><span className={due ? 'font-semibold text-warn' : 'text-good'}>{due ? `יתרה ${money(due)}` : 'הכול שולם'}</span></div>
            {due > 0 && <a className="btn btn-outline btn-sm mt-2 w-full" href={waLink(c.phone, `היי ${c.name}, תזכורת עדינה: יתרה בסך ${due} ₪ לתשלום. תודה רבה 🤍`)} target="_blank" rel="noreferrer">תזכורת תשלום בוואטסאפ</a>}
            {policy.lockDownloadsUntilPaid && due > 0 && <p className="mt-2 text-[11px] text-muted">הורדת הקבצים ללקוחה נעולה עד תשלום היתרה.</p>}
          </section>

          <section className="card p-5">
            <SectionTitle>תיקונים באלבום</SectionTitle>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-bg p-2.5"><div className="h-display text-xl font-semibold text-good">{st.freeLeft}</div>חינם נשארו</div>
              <div className="rounded-xl bg-bg p-2.5"><div className="h-display text-xl font-semibold">{st.used}</div>נוצלו</div>
              <div className="rounded-xl bg-bg p-2.5"><div className="h-display text-xl font-semibold text-warn">{st.chargeableCount}</div>בתשלום</div>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">{st.free} תיקונים כלולים בחבילה. כל תיקון נוסף: {money(policy.albumCorrection)}. הלקוחה רואה את המונה בזמן שהיא כותבת הערה.</p>
            {st.chargeableTotal > 0 && (
              <button className="btn btn-soft btn-sm mt-2 w-full" onClick={async () => {
                const exists = c.payments.some((p) => p.kind === 'correction' && p.status === 'due');
                if (exists) { toast('כבר קיים חיוב על תיקונים'); return; }
                await addPayment(c.id, { label: `תיקונים באלבום (${st.chargeableCount})`, amount: st.chargeableTotal, status: 'due', kind: 'correction' });
                toast('החיוב נוסף לתשלומים');
              }}>הוספת {money(st.chargeableTotal)} לתשלומים</button>
            )}
          </section>

          <section className="card p-5">
            <SectionTitle>פעילות</SectionTitle>
            <ul className="space-y-2.5">
              {c.activity.slice(0, 8).map((a, i) => (
                <li key={i} className="flex gap-2.5 text-xs">
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${a.who === 'client' ? 'bg-accent' : a.who === 'system' ? 'bg-ink/30' : 'bg-brand'}`} />
                  <span className="flex-1"><span className="block text-sm leading-snug">{a.text}</span><span className="text-muted">{niceHebrewDay(new Date(a.at))} · {new Date(a.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</span></span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <Composer open={compose.open} onClose={() => setCompose({ open: false })} client={c} templateId={compose.tpl} />
      <PortalPreview open={prev} onClose={() => setPrev(false)} code={c.code} />
      <EditClientModal c={c} open={edit} onClose={() => setEdit(false)} onDelete={async () => {
        if (await ask(`למחוק את ${c.name} ואת כל התמונות שלה? אי אפשר לשחזר.`, 'מחיקה')) {
          await db.photos.where('clientId').equals(c.id).delete(); await db.albums.where('clientId').equals(c.id).delete(); await db.clients.delete(c.id); nav('/clients');
        }
      }} />
      <PayModal open={payOpen} onClose={() => setPayOpen(false)} id={c.id} />
      {confirmNode}
    </div>
  );

}

function PayModal({ open, onClose, id }: { open: boolean; onClose: () => void; id: string }) {
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  return (
    <Modal open={open} onClose={onClose} title="הוספת חיוב" footer={<button className="btn btn-primary" onClick={async () => {
      if (!label || !+amount) return;
      await addPayment(id, { label, amount: +amount, status: 'due', kind: 'extra' }); setLabel(''); setAmount(''); onClose();
    }}>הוספה</button>}>
      <div className="grid gap-3">
        <Field label="על מה"><input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="תמונה נוספת / אלבום מיני / תיקון תמונה" /></Field>
        <Field label="סכום (₪)"><input className="input" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function EditClientModal({ open, onClose, onDelete, c }: { open: boolean; onClose: () => void; onDelete: () => void; c: Client }) {
  const toast = useToast();
  const [f, setF] = useState({ name: c.name, phone: c.phone, email: c.email ?? '', email2: c.email2 ?? '', notes: c.notes ?? '' });
  useEffect(() => { if (open) setF({ name: c.name, phone: c.phone, email: c.email ?? '', email2: c.email2 ?? '', notes: c.notes ?? '' }); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="פרטי הלקוחה" footer={<>
      <button className="btn btn-danger mr-auto" onClick={onDelete}><Trash2 size={15} /> מחיקה</button>
      <button className="btn btn-primary" onClick={async () => { await patchClient(c.id, { name: f.name, phone: f.phone, email: f.email || undefined, email2: f.email2 || undefined, notes: f.notes || undefined }); onClose(); toast('נשמר'); }}>שמירה</button>
    </>}>
      <div className="grid gap-3">
        <Field label="שם"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="טלפון"><input className="input" dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="מייל"><input className="input" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="מייל נוסף"><input className="input" dir="ltr" value={f.email2} onChange={(e) => setF({ ...f, email2: e.target.value })} /></Field>
        <Field label="הערות פנימיות"><textarea className="input min-h-[90px]" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
