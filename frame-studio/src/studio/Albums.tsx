import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Plus } from 'lucide-react';
import { db } from '../lib/db';
import { ensureAlbum } from '../lib/ops';
import { thumbUrl } from '../lib/images';
import { niceHebrewDay } from '../lib/hebrew';
import { ALBUM_SIZES } from '../lib/types';
import { Chip, Empty } from '../components/ui';
import { useNavigate } from 'react-router-dom';

const STATUS = {
  draft: { label: 'בעריכה', tone: 'muted' },
  sent: { label: 'נשלח לאישור', tone: 'warn' },
  changes: { label: 'ממתין לתיקונים', tone: 'bad' },
  approved: { label: 'אושר להדפסה', tone: 'good' },
} as const;

export default function Albums() {
  const nav = useNavigate();
  const clients = useLiveQuery(() => db.clients.filter((c) => !c.lead).toArray(), []);
  const albums = useLiveQuery(() => db.albums.toArray(), []);
  const photos = useLiveQuery(() => db.photos.toArray(), []);
  if (!clients || !albums || !photos) return <div className="p-10 text-center text-muted">טוענת…</div>;

  const byClient = new Map(albums.map((a) => [a.clientId, a]));
  const withAlbum = clients.filter((c) => byClient.has(c.id));
  // לקוחות שהגיעו לעריכה או לעיצוב ועדיין אין להן אלבום
  const ready = clients.filter((c) => !byClient.has(c.id) && !c.done && c.stage >= 7);
  const order = { changes: 0, draft: 1, sent: 2, approved: 3 } as const;
  const rows = withAlbum.map((c) => { const a = byClient.get(c.id)!; return { c, a, v: a.versions[a.versions.length - 1] }; }).sort((x, y) => order[x.v.status] - order[y.v.status]);

  return (
    <div>
      <div className="mb-5">
        <h1 className="h-display text-3xl font-semibold">אלבומים</h1>
        <p className="mt-1 text-sm text-muted">כל האלבומים במקום אחד: מי ממתין לעיצוב, מי ממתין לתגובה ומי אושר.</p>
      </div>

      {rows.length === 0 && ready.length === 0 && <Empty icon={<BookOpen />} title="עוד אין אלבומים" sub="כשלקוחה מסיימת לבחור תמונות, אפשר לבנות לה אלבום אוטומטי בלחיצה." />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(({ c, a, v }) => {
          const cover = photos.find((p) => p.id === a.coverPhotoId) ?? photos.find((p) => p.clientId === c.id && p.heart);
          const st = STATUS[v.status];
          return (
            <Link key={a.id} to={`/albums/${c.id}`} className="card flex gap-4 p-4 transition hover:shadow-lift">
              <div className="h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-ink/5">{cover && <img src={thumbUrl(cover)} alt="" className="h-full w-full object-cover" />}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2"><div className="h-display truncate text-lg font-semibold">{c.name}</div><Chip tone={st.tone}>{st.label}</Chip></div>
                <div className="mt-1 text-xs text-muted">{ALBUM_SIZES[a.sizeKey].label} · {v.spreads.length * 2} עמודים · גרסה {v.n}</div>
                {c.albumDueDate && !c.albumApprovedAt && <div className="mt-1 text-xs text-muted">להגשה עד {niceHebrewDay(c.albumDueDate)}</div>}
                {c.corrections.filter((k) => k.status === 'open').length > 0 && <div className="mt-2 text-xs font-medium text-bad">{c.corrections.filter((k) => k.status === 'open').length} תיקונים פתוחים</div>}
              </div>
            </Link>
          );
        })}
      </div>

      {ready.length > 0 && (
        <div className="mt-8">
          <h2 className="h-display mb-3 text-lg font-semibold">מחכות לאלבום</h2>
          <div className="space-y-2">
            {ready.map((c) => (
              <div key={c.id} className="card flex items-center gap-3 p-3.5">
                <div className="flex-1"><div className="font-medium">{c.name}</div><div className="text-xs text-muted">שלב {c.stage}</div></div>
                <button className="btn btn-primary btn-sm" onClick={async () => { await ensureAlbum(c); nav(`/albums/${c.id}`); }}><Plus size={15} /> בניית אלבום</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
