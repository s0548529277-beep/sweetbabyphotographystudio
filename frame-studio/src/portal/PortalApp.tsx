import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, CheckCircle2, ChevronLeft, Download, FileSignature, Heart, Hourglass, ImageIcon, ListChecks } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { dueTotal, money } from '../lib/logic';
import { niceHebrewDay, hebDay } from '../lib/hebrew';
import { STAGES, type Client } from '../lib/types';
import ContractSign from './ContractSign';
import Questionnaire from './Questionnaire';
import Selection from './Selection';
import AlbumProof from './AlbumProof';
import Downloads from './Downloads';

export function usePortalClient() {
  const { code } = useParams();
  const client = useLiveQuery(async () => {
    const all = await db.clients.toArray();
    return all.find((c) => c.code.toLowerCase() === decodeURIComponent(code ?? '').toLowerCase()) ?? null;
  }, [code]);
  return { client, code: code ?? '' };
}

export function PortalFrame({ children, title, back }: { children: React.ReactNode; title?: string; back?: string }) {
  const { brand } = useBrand();
  const { code } = useParams();
  return (
    <div className="mx-auto flex min-h-full max-w-[520px] flex-col bg-bg">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line/70 bg-bg/90 px-4 py-3 pt-9 backdrop-blur">
        {back !== undefined ? <Link to={`/c/${code}${back}`} className="grid h-9 w-9 place-items-center rounded-full bg-ink/5" aria-label="חזרה"><ChevronLeft size={18} className="rotate-180" /></Link> : null}
        {brand.logo ? <img src={brand.logo} className="h-8 w-8 rounded-lg object-contain" alt="" /> : null}
        <div className="min-w-0 flex-1 leading-tight"><div className="h-display truncate text-[15px] font-semibold">{title ?? brand.name}</div>{title && <div className="truncate text-[11px] text-muted">{brand.name}</div>}</div>
      </header>
      <div className="flex-1 px-4 pb-10 pt-4">{children}</div>
    </div>
  );
}

export default function PortalApp() {
  const { client } = usePortalClient();
  if (client === undefined) return <div className="grid h-full place-items-center text-muted">טוענת…</div>;
  if (client === null) return (
    <PortalFrame><div className="mt-20 text-center"><div className="text-4xl">🔒</div><h1 className="h-display mt-3 text-xl font-semibold">הקישור לא נמצא</h1><p className="mt-1 text-sm text-muted">כדאי לבדוק שהקישור או הקוד האישי הועתקו במלואם.</p></div></PortalFrame>
  );
  return (
    <Routes>
      <Route index element={<Home client={client} />} />
      <Route path="contract" element={<ContractSign client={client} />} />
      <Route path="questionnaire" element={<Questionnaire client={client} />} />
      <Route path="select" element={<Selection client={client} />} />
      <Route path="album" element={<AlbumProof client={client} />} />
      <Route path="downloads" element={<Downloads client={client} />} />
      <Route path="*" element={<Navigate to="" replace />} />
    </Routes>
  );
}

// שלבים בשפה של הלקוחה
const CLIENT_STEPS = [
  { key: 'contract', label: 'חוזה', stages: [1] },
  { key: 'plan', label: 'צילום', stages: [2, 3] },
  { key: 'select', label: 'בחירה', stages: [4, 5, 6] },
  { key: 'edit', label: 'עריכה ועיצוב', stages: [7, 8] },
  { key: 'album', label: 'אישור אלבום', stages: [9] },
];

function Home({ client: c }: { client: Client }) {
  const { policy } = useBrand();
  const album = useLiveQuery(() => db.albums.where('clientId').equals(c.id).first(), [c.id]);
  const lastV = album?.versions[album.versions.length - 1];
  const needsQ = c.contract.signedAt && !c.questionnaireDoneAt && ['newborn', 'halaka', 'smash'].includes(c.type) && c.stage <= 3;
  const tasks: { to: string; icon: React.ReactNode; title: string; sub: string; primary?: boolean }[] = [];
  if (!c.contract.signedAt) tasks.push({ to: 'contract', icon: <FileSignature size={22} />, title: 'חתימה על החוזה', sub: 'חותמים באצבע, ב-2 דקות', primary: true });
  if (needsQ) tasks.push({ to: 'questionnaire', icon: <ListChecks size={22} />, title: 'פרטים לקראת הצילום', sub: 'שם, תאריך לידה ועוד, כדי שהכול יהיה מוכן באלבום', primary: tasks.length === 0 });
  if (c.stage === 6 && !c.selectionDoneAt) tasks.push({ to: 'select', icon: <Heart size={22} />, title: 'בחירת התמונות', sub: c.selectionDeadline ? `עד ${niceHebrewDay(c.selectionDeadline)}` : 'מסמנים לב על האהובות', primary: true });
  if (c.stage === 9 && c.albumSentAt && !c.albumApprovedAt && lastV?.status === 'sent') tasks.push({ to: 'album', icon: <BookOpen size={22} />, title: 'האלבום שלך מוכן לאישור', sub: 'מדפדפים, כותבים הערה אם צריך, ומאשרים', primary: true });
  const due = dueTotal(c);
  const canDownload = c.albumApprovedAt || c.stage >= 7;
  const stepIdx = CLIENT_STEPS.findIndex((s) => s.stages.includes(c.stage));

  return (
    <PortalFrame>
      <div className="animate-rise">
        <h1 className="h-display text-[26px] font-semibold leading-tight">היי {c.name} 🤍</h1>
        <p className="mt-1 text-sm text-muted">{c.done || c.albumApprovedAt ? 'האלבום שלכם אושר. תודה שבחרתם בנו!' : 'כאן מתעדכנים בכל שלב, בלי אפליקציה ובלי סיסמה.'}</p>

        <ol className="mt-5 flex items-center gap-1">
          {CLIENT_STEPS.map((s, i) => {
            const done = c.done || c.albumApprovedAt ? true : i < stepIdx;
            const cur = !c.done && i === stepIdx;
            return (
              <li key={s.key} className="flex flex-1 flex-col items-center gap-1.5 text-center">
                <span className={`grid h-8 w-8 place-items-center rounded-full text-xs font-semibold ${done ? 'bg-good text-white' : cur ? 'bg-accent text-white ring-4 ring-accent/20' : 'bg-ink/8 text-muted'}`} style={!done && !cur ? { background: 'rgb(var(--ink) / .08)' } : undefined}>{done ? '✓' : i + 1}</span>
                <span className={`text-[10px] leading-tight ${cur ? 'font-semibold text-ink' : 'text-muted'}`}>{s.label}</span>
              </li>
            );
          })}
        </ol>

        {c.shootDate && c.stage <= 3 && (
          <div className="mt-5 rounded-2xl bg-surface p-4 shadow-soft">
            <div className="text-xs text-muted">מועד הצילום</div>
            <div className="h-display mt-0.5 text-lg font-semibold">{niceHebrewDay(c.shootDate)}{c.shootTime ? ` · ${c.shootTime}` : ''}</div>
            <div className="text-sm text-muted">{c.location}</div>
          </div>
        )}

        <div className="mt-5 space-y-3">
          {tasks.length === 0 ? (
            <div className="rounded-2xl bg-surface p-5 text-center shadow-soft">
              <Hourglass className="mx-auto text-accent" />
              <div className="h-display mt-2 font-semibold">{c.albumApprovedAt ? 'הכול מוכן' : 'כרגע אין מה לעשות'}</div>
              <p className="mt-1 text-sm text-muted">{c.albumApprovedAt ? 'האלבום בדרך להדפסה.' : c.stage >= 7 ? 'אנחנו עובדות על העריכה והאלבום, ונעדכן ברגע שיש חדש.' : 'נעדכן אותך כאן כשיהיה שלב הבא.'}</p>
            </div>
          ) : tasks.map((t) => (
            <Link key={t.to} to={t.to} className={`flex items-center gap-3.5 rounded-2xl p-4 shadow-soft transition active:scale-[.99] ${t.primary ? 'bg-brand text-brand-ink' : 'bg-surface'}`}>
              <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl ${t.primary ? 'bg-white/15' : 'bg-bg text-accent'}`}>{t.icon}</span>
              <span className="min-w-0 flex-1"><span className="block font-semibold">{t.title}</span><span className={`block text-xs ${t.primary ? 'text-white/75' : 'text-muted'}`}>{t.sub}</span></span>
              <ChevronLeft size={18} className="opacity-60" />
            </Link>
          ))}
          {canDownload && (
            <Link to="downloads" className="flex items-center gap-3.5 rounded-2xl bg-surface p-4 shadow-soft">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-bg text-accent"><ImageIcon size={22} /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold">התמונות שלי</span><span className="block text-xs text-muted">{policy.lockDownloadsUntilPaid && due > 0 ? `ההורדה נפתחת אחרי תשלום היתרה (${money(due)})` : 'הורדה של התמונות הערוכות'}</span></span>
              <Download size={18} className="opacity-60" />
            </Link>
          )}
          {c.contract.signedAt && (
            <div className="flex items-center gap-2 px-1 text-xs text-muted"><CheckCircle2 size={14} className="text-good" /> החוזה נחתם בתאריך {hebDay(new Date(c.contract.signedAt))}</div>
          )}
        </div>
        <p className="mt-8 text-center text-[11px] text-muted">שלב {c.stage} מתוך {STAGES.length} · {STAGES[c.stage - 1].label}</p>
      </div>
    </PortalFrame>
  );
}
