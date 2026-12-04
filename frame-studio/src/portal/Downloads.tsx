import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Lock } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { download, thumbUrl } from '../lib/images';
import { dueTotal, money } from '../lib/logic';
import type { Client, Photo } from '../lib/types';
import { PortalFrame } from './PortalApp';

export default function Downloads({ client: c }: { client: Client }) {
  const { brand, policy } = useBrand();
  const photos = useLiveQuery(() => db.photos.where('clientId').equals(c.id).sortBy('order'), [c.id]);
  const [busy, setBusy] = useState(false);
  const due = dueTotal(c);
  const locked = policy.lockDownloadsUntilPaid && due > 0;
  const list = (photos ?? []).filter((p) => p.heart || p.edited);
  const blobOf = (p: Photo) => p.editedBlob ?? p.original ?? p.preview;

  async function all() {
    setBusy(true);
    for (const p of list) { download(blobOf(p), p.name); await new Promise((r) => setTimeout(r, 250)); }
    setBusy(false);
  }

  return (
    <PortalFrame title="התמונות שלי" back="">
      {locked ? (
        <div className="mt-8 rounded-2xl bg-surface p-5 text-center shadow-soft">
          <Lock className="mx-auto text-accent" />
          <h2 className="h-display mt-2 text-lg font-semibold">ההורדה נפתחת אחרי התשלום</h2>
          <p className="mt-1 text-sm leading-6 text-muted">נשארה יתרה של <b>{money(due)}</b>. ברגע שהיא מסומנת כשולמת, התמונות הערוכות נפתחות כאן להורדה. לתשלום אפשר לפנות ל{brand.ownerName}: {brand.phone}.</p>
          <div className="mt-4 grid grid-cols-3 gap-1.5 opacity-60 blur-[2px]">{list.slice(0, 6).map((p) => <img key={p.id} src={thumbUrl(p)} className="aspect-square rounded-lg object-cover" alt="" />)}</div>
        </div>
      ) : list.length === 0 ? (
        <p className="mt-16 text-center text-muted">התמונות הערוכות יופיעו כאן כשהעריכה תסתיים.</p>
      ) : (
        <>
          <button className="btn btn-accent btn-lg w-full" disabled={busy} onClick={all}><Download size={18} /> {busy ? 'מוריד…' : `הורדת כל התמונות (${list.length})`}</button>
          <div className="mt-4 grid grid-cols-3 gap-1.5">
            {list.map((p) => (
              <button key={p.id} className="relative aspect-square overflow-hidden rounded-lg" onClick={() => download(blobOf(p), p.name)} aria-label={`הורדת ${p.name}`}>
                <img src={thumbUrl(p)} alt="" className="h-full w-full object-cover" loading="lazy" />
                <span className="absolute bottom-1 left-1 grid h-6 w-6 place-items-center rounded-full bg-black/50 text-white"><Download size={12} /></span>
              </button>
            ))}
          </div>
        </>
      )}
    </PortalFrame>
  );
}
