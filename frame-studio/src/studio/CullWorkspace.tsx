import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, Check, HelpCircle, X as XIcon, Keyboard, Layers } from 'lucide-react';
import { db } from '../lib/db';
import { previewUrl, thumbUrl } from '../lib/images';
import { cullClient, cullSummary } from '../lib/culling';
import { goStage } from '../lib/ops';
import { useToast } from '../components/ui';
import type { CullStatus, Photo } from '../lib/types';

const RING: Record<CullStatus, string> = {
  keep: 'ring-good', maybe: 'ring-warn', reject: 'ring-bad/70', new: 'ring-line',
};
const BADGE: Record<CullStatus, { cls: string; icon: JSX.Element }> = {
  keep: { cls: 'bg-good', icon: <Check size={12} /> },
  maybe: { cls: 'bg-warn', icon: <HelpCircle size={12} /> },
  reject: { cls: 'bg-bad', icon: <XIcon size={12} /> },
  new: { cls: 'bg-ink/40', icon: <span className="text-[9px]">•</span> },
};
type Filter = 'all' | 'keep' | 'maybe' | 'reject' | 'dups';

export default function CullWorkspace() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const client = useLiveQuery(() => db.clients.get(id!), [id]);
  const photos = useLiveQuery(() => db.photos.where('clientId').equals(id!).sortBy('order'), [id]) ?? [];
  const [filter, setFilter] = useState<Filter>('all');
  const [focus, setFocus] = useState(0);
  const [big, setBig] = useState<string | null>(null);

  const sum = cullSummary(photos);
  const shown = useMemo(() => photos.filter((p) => {
    if (filter === 'all') return true;
    if (filter === 'dups') return !!p.groupId;
    return p.cull === filter;
  }), [photos, filter]);

  const set = useCallback(async (p: Photo | undefined, status: CullStatus) => {
    if (!p) return;
    await db.photos.update(p.id, { cull: status, cullAuto: false, cullReason: status === p.cull ? p.cullReason : status === 'keep' ? 'נבחרה ידנית' : status === 'reject' ? 'הוצאה ידנית' : 'לבדיקה' });
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const cur = shown[focus];
      const k = e.key.toLowerCase();
      if (k === 'p' || k === 'פ') set(cur, 'keep');
      else if (k === 'x' || k === 'ס') set(cur, 'reject');
      else if (k === 'u' || k === 'ו') set(cur, 'maybe');
      else if (e.key === 'ArrowLeft') setFocus((f) => Math.min(shown.length - 1, f + 1));
      else if (e.key === 'ArrowRight') setFocus((f) => Math.max(0, f - 1));
      else if (e.key === 'ArrowDown') { setFocus((f) => Math.min(shown.length - 1, f + 5)); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { setFocus((f) => Math.max(0, f - 5)); e.preventDefault(); }
      else if (e.key === ' ' || e.key === 'Enter') { if (cur) setBig((b) => (b ? null : cur.id)); e.preventDefault(); }
      else if (e.key === 'Escape') setBig(null);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [shown, focus, set]);

  if (!client) return null;
  const bigPhoto = photos.find((p) => p.id === big);
  const group = bigPhoto?.groupId ? photos.filter((p) => p.groupId === bigPhoto.groupId) : [];

  async function pickGroupBest(best: Photo) {
    for (const g of photos.filter((p) => p.groupId === best.groupId)) await db.photos.update(g.id, { cull: g.id === best.id ? 'keep' : 'reject', cullAuto: false, cullReason: g.id === best.id ? 'נבחרה מהרצף' : `דומה מאוד · נשארת ${best.name.replace(/\.[^.]+$/, '').replace(/^IMG_/i, '')}` });
  }
  async function proceed() {
    for (const p of photos) await db.photos.update(p.id, { inSelection: p.cull !== 'reject' });
    await goStage(client!.id, 5, `נבחרו ${photos.filter((p) => p.cull !== 'reject').length} תמונות לגלריה של הלקוחה`);
    toast('הגלריה מוכנה לשליחה');
    nav(`/clients/${client!.id}`);
  }

  return (
    <div className="space-y-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to={`/clients/${client.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowRight size={15} /> {client.name}</Link>
          <h1 className="h-display text-2xl font-semibold">מרחב הסינון</h1>
          <p className="text-sm text-muted">מטושטשות, כפולות וקצת רכות מסומנות לבד. אפשר לשנות כל החלטה.</p>
        </div>
        <div className="hidden items-center gap-3 rounded-2xl bg-surface px-4 py-2.5 text-xs text-muted shadow-soft md:flex"><Keyboard size={15} />
          <span><kbd className="rounded bg-bg px-1.5 py-0.5 font-sans">P</kbd> נשארת</span><span><kbd className="rounded bg-bg px-1.5 py-0.5">X</kbd> יוצאת</span><span><kbd className="rounded bg-bg px-1.5 py-0.5">U</kbd> לבדיקה</span><span><kbd className="rounded bg-bg px-1.5 py-0.5">רווח</kbd> הגדלה</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {([['all', 'הכול', photos.length], ['keep', 'נשארות', sum.keep], ['maybe', 'לבדיקה', sum.maybe], ['reject', 'יוצאות', sum.reject], ['dups', 'כפולות', photos.filter((p) => p.groupId).length]] as [Filter, string, number][]).map(([k, l, n]) => (
          <button key={k} onClick={() => { setFilter(k); setFocus(0); }} className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${filter === k ? 'bg-brand text-brand-ink shadow-soft' : 'bg-ink/5 text-ink/70 hover:bg-ink/10'}`}>{l} <span className="opacity-70">{n}</span></button>
        ))}
        <button className="btn btn-outline btn-sm mr-auto" onClick={async () => { await cullClient(client.id, undefined, true); toast('ההמלצות חושבו מחדש'); }}>חישוב המלצות מחדש</button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        {shown.map((p, i) => (
          <div key={p.id} onClick={() => setFocus(i)} onDoubleClick={() => setBig(p.id)}
            className={`group relative cursor-pointer overflow-hidden rounded-2xl bg-surface ring-[3px] transition ${RING[p.cull]} ${focus === i ? 'scale-[1.02] shadow-lift' : 'shadow-soft'}`}>
            <div className="relative aspect-[4/5] overflow-hidden bg-bg">
              <img src={thumbUrl(p)} alt={p.name} loading="lazy" className={`h-full w-full object-cover transition ${p.cull === 'reject' ? 'opacity-45 saturate-50' : ''}`} />
              <span className={`absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full text-white shadow ${BADGE[p.cull].cls}`}>{BADGE[p.cull].icon}</span>
              {p.groupId && <span className="absolute left-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-surface/90 text-brand shadow"><Layers size={12} /></span>}
              {p.cullReason && <span className={`absolute inset-x-2 bottom-2 truncate rounded-full px-2.5 py-1 text-center text-[11px] font-medium text-white ${p.cull === 'keep' ? 'bg-good/90' : p.cull === 'maybe' ? 'bg-warn/90' : 'bg-ink/70'}`}>{p.cullReason}</span>}
            </div>
            <div className="flex items-center justify-between px-3 py-1.5 text-[11px] text-muted" dir="ltr"><span>{p.name}</span>
              <span className="flex gap-1" dir="rtl">
                <button className="rounded p-0.5 hover:bg-good/15 hover:text-good" onClick={(e) => { e.stopPropagation(); set(p, 'keep'); }} aria-label="להשאיר"><Check size={14} /></button>
                <button className="rounded p-0.5 hover:bg-bad/15 hover:text-bad" onClick={(e) => { e.stopPropagation(); set(p, 'reject'); }} aria-label="להוציא"><XIcon size={14} /></button>
              </span>
            </div>
          </div>
        ))}
      </div>
      {shown.length === 0 && <div className="py-16 text-center text-muted">אין תמונות בסינון הזה.</div>}

      <div className="fixed inset-x-0 bottom-[60px] z-30 px-4 lg:bottom-4">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 rounded-2xl bg-brand px-4 py-3 text-brand-ink shadow-lift">
          <span className="text-sm">{sum.keep + sum.maybe} נשארות · {sum.reject} יוצאות</span>
          <button className="btn bg-accent text-white" onClick={proceed}>לשלב הבא: שליחה לבחירה ←</button>
        </div>
      </div>

      {bigPhoto && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-ink/95 p-4" onClick={() => setBig(null)}>
          <div className="flex items-center justify-between text-white/90">
            <div className="text-sm" dir="ltr">{bigPhoto.name} · חדות {Math.round(bigPhoto.sharp)}{bigPhoto.cullReason ? ` · ${bigPhoto.cullReason}` : ''}</div>
            <button className="btn btn-ghost !text-white" onClick={() => setBig(null)}>סגירה</button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center gap-3 py-3" onClick={(e) => e.stopPropagation()}>
            {group.length > 1 ? group.map((g) => (
              <button key={g.id} onClick={() => pickGroupBest(g)} className={`relative h-full max-w-[32%] min-w-0 flex-1 overflow-hidden rounded-2xl ring-4 ${g.cull === 'keep' ? 'ring-good' : 'ring-bad/60'}`}>
                <img src={previewUrl(g)} className="h-full w-full bg-black/20 object-contain" />
                <span className="absolute inset-x-0 bottom-0 bg-black/60 py-2 text-center text-xs text-white" dir="ltr">{g.name} · {g.cull === 'keep' ? 'נשארת' : 'יוצאת'} · לחיצה לבחירה</span>
              </button>
            )) : <img src={previewUrl(bigPhoto)} className="max-h-full max-w-full rounded-2xl object-contain" />}
          </div>
          <div className="flex justify-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button className="btn bg-good text-white" onClick={() => set(bigPhoto, 'keep')}><Check size={16} /> להשאיר</button>
            <button className="btn bg-warn text-white" onClick={() => set(bigPhoto, 'maybe')}><HelpCircle size={16} /> לבדיקה</button>
            <button className="btn bg-bad text-white" onClick={() => set(bigPhoto, 'reject')}><XIcon size={16} /> להוציא</button>
          </div>
        </div>
      )}
    </div>
  );
}
