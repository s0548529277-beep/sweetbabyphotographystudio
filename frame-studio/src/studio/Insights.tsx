import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { billedTotal, daysSince, dueTotal, money, paidTotal } from '../lib/logic';
import { SHOOT_TYPES, STAGES, type Client } from '../lib/types';
import { Empty } from '../components/ui';

const DAY = 86400000;
const monthKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const monthLabel = (k: string) => new Date(k + '-15').toLocaleDateString('he-IL', { month: 'short' });

function avg(xs: number[]) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; }

export default function Insights() {
  const { policy } = useBrand();
  const clients = useLiveQuery(() => db.clients.filter((c) => !c.lead).toArray(), []);
  const m = useMemo(() => {
    if (!clients) return null;
    const active = clients.filter((c) => !c.done);
    const done = clients.filter((c) => c.done || c.albumApprovedAt);
    const turn = done.filter((c) => c.shootDate && c.albumApprovedAt).map((c) => (c.albumApprovedAt! - new Date(c.shootDate + 'T12:00:00').getTime()) / DAY).filter((d) => d > 0);
    const selection = clients.filter((c) => c.selectionSentAt && c.selectionDoneAt).map((c) => (c.selectionDoneAt! - c.selectionSentAt!) / DAY);
    const approve = clients.filter((c) => c.albumSentAt && c.albumApprovedAt).map((c) => (c.albumApprovedAt! - c.albumSentAt!) / DAY);

    // הכנסות לפי חודש (מה ששולם)
    const rev = new Map<string, number>();
    const now = new Date();
    for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 15); rev.set(monthKey(d.getTime()), 0); }
    clients.forEach((c) => c.payments.filter((p) => p.status === 'paid' && p.paidAt).forEach((p) => { const k = monthKey(p.paidAt!); if (rev.has(k)) rev.set(k, rev.get(k)! + p.amount); }));

    const byType = new Map<string, number>();
    clients.forEach((c) => byType.set(c.type, (byType.get(c.type) ?? 0) + billedTotal(c)));

    const stageCount = STAGES.map((s) => {
      const here = active.filter((c) => c.stage === s.no);
      const wait = avg(here.map((c) => daysSince(c.activity[0]?.at ?? c.createdAt)));
      return { s, n: here.length, wait, names: here.map((c) => c.name) };
    });
    const bottleneck = [...stageCount].filter((x) => x.n > 0 && x.s.no >= 3).sort((a, b) => b.n * (b.wait + 1) - a.n * (a.wait + 1))[0];

    const upsell = clients.reduce((s, c) => s + c.payments.filter((p) => p.kind === 'upsell' || p.kind === 'extra').reduce((a, p) => a + p.amount, 0), 0);
    const corrPaid = clients.reduce((s, c) => s + c.corrections.filter((k) => k.chargeable).reduce((a, k) => a + k.price, 0), 0);
    const albums = clients.filter((c) => c.corrections.length || c.albumApprovedAt);
    const corrAvg = avg(albums.map((c) => c.corrections.length));
    const returning = clients.filter((c) => c.returning).length;

    return {
      active, done, turn: avg(turn), selection: avg(selection), approve: avg(approve), rev: [...rev.entries()], byType: [...byType.entries()].sort((a, b) => b[1] - a[1]),
      stageCount, bottleneck, upsell, corrPaid, corrAvg, returning,
      due: active.reduce((s, c) => s + dueTotal(c), 0), paid: clients.reduce((s, c) => s + paidTotal(c), 0),
      thisMonth: rev.get(monthKey(Date.now())) ?? 0,
    };
  }, [clients]);

  if (!clients || !m) return <div className="p-10 text-center text-muted">טוענת…</div>;
  if (!clients.length) return <Empty title="עוד אין נתונים" sub="כשיהיו לקוחות, התובנות יתחילו להתמלא לבד." />;
  const maxRev = Math.max(1, ...m.rev.map(([, v]) => v));
  const maxStage = Math.max(1, ...m.stageCount.map((x) => x.n));
  const maxType = Math.max(1, ...m.byType.map(([, v]) => v));
  const tiles: [string, string, string?][] = [
    ['נכנס החודש', money(m.thisMonth)],
    ['מחכה לתשלום', money(m.due), m.due ? 'יתרות פתוחות של לקוחות פעילות' : undefined],
    ['לקוחות פעילות', String(m.active.length), `${m.done.length} הסתיימו`],
    ['מהצילום עד אישור אלבום', m.turn ? `${Math.round(m.turn)} ימים` : '—', 'ממוצע לתיקים שהסתיימו'],
  ];

  return (
    <div>
      <div className="mb-5">
        <h1 className="h-display text-3xl font-semibold">תובנות</h1>
        <p className="mt-1 text-sm text-muted">איפה העבודה נתקעת, כמה זה לוקח וכמה נכנס. מתעדכן לבד מהנתונים.</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([l, v, sub]) => (
          <div key={l} className="card p-5"><div className="text-xs text-muted">{l}</div><div className="h-display mt-1 text-3xl font-semibold">{v}</div>{sub && <div className="mt-1 text-xs text-muted">{sub}</div>}</div>
        ))}
      </div>

      {m.bottleneck && (
        <div className="mt-4 rounded-3xl bg-accent/12 p-5">
          <div className="text-xs font-semibold text-accent">צוואר בקבוק כרגע</div>
          <div className="h-display mt-1 text-xl font-semibold">{m.bottleneck.n} לקוחות בשלב &quot;{m.bottleneck.s.label}&quot;, בממוצע {Math.round(m.bottleneck.wait)} ימים בלי תזוזה</div>
          <div className="mt-1 text-sm text-ink/70">{m.bottleneck.names.join(', ')}. <Link className="underline" to="/clients">לרשימת הלקוחות</Link></div>
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="h-display mb-4 font-semibold">איפה הלקוחות נמצאות</h3>
          <div className="space-y-2.5">
            {m.stageCount.map(({ s, n }) => (
              <div key={s.no} className="flex items-center gap-3 text-sm">
                <span className="w-24 shrink-0 text-muted">{s.no}. {s.short}</span>
                <div className="h-6 flex-1 overflow-hidden rounded-full bg-ink/5"><div className="h-full rounded-full bg-brand/80" style={{ width: `${(n / maxStage) * 100}%` }} /></div>
                <span className="w-6 text-left font-medium">{n}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="h-display mb-4 font-semibold">כמה זמן לוקח</h3>
          <div className="space-y-3 text-sm">
            <Row l="מהשליחה לבחירה ועד שהלקוחה בחרה" v={m.selection ? `${m.selection.toFixed(1)} ימים` : '—'} />
            <Row l="מהשליחה של האלבום ועד אישור" v={m.approve ? `${m.approve.toFixed(1)} ימים` : '—'} />
            <Row l="מהצילום ועד אישור האלבום" v={m.turn ? `${Math.round(m.turn)} ימים` : '—'} />
            <Row l="תיקוני אלבום ממוצעים לתיק" v={m.corrAvg.toFixed(1)} />
            <Row l="תיקונים בתשלום" v={money(m.corrPaid)} />
            <Row l={`תוספות ותמונות נוספות`} v={money(m.upsell)} />
            <Row l="לקוחות חוזרות" v={String(m.returning)} />
          </div>
          <p className="mt-4 text-xs leading-5 text-muted">מדיניות נוכחית: {policy.albumCorrection} ₪ לתיקון אלבום, {policy.photoReality} ₪ לתיקון מציאות בתמונה.</p>
        </div>

        <div className="card p-5">
          <h3 className="h-display mb-4 font-semibold">הכנסות ב-6 החודשים האחרונים (מה ששולם)</h3>
          <svg viewBox="0 0 360 170" className="w-full">
            {m.rev.map(([k, v], i) => {
              const h = (v / maxRev) * 110;
              return (
                <g key={k} transform={`translate(${300 - i * 58}, 0)`}>
                  <rect x="0" y={130 - h} width="40" height={Math.max(h, 2)} rx="6" fill="rgb(var(--accent))" opacity={i === 5 ? 0.55 : 0.9} />
                  <text x="20" y="150" textAnchor="middle" fontSize="12" fill="rgb(var(--muted))">{monthLabel(k)}</text>
                  <text x="20" y={Math.max(122 - h, 14)} textAnchor="middle" fontSize="11" fill="rgb(var(--ink))">{v ? Math.round(v / 100) / 10 + 'K' : ''}</text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="card p-5">
          <h3 className="h-display mb-4 font-semibold">הכנסות לפי סוג צילום</h3>
          <div className="space-y-2.5">
            {m.byType.map(([t, v]) => (
              <div key={t} className="flex items-center gap-3 text-sm">
                <span className="w-24 shrink-0">{SHOOT_TYPES[t as Client['type']]?.emoji} {SHOOT_TYPES[t as Client['type']]?.label}</span>
                <div className="h-6 flex-1 overflow-hidden rounded-full bg-ink/5"><div className="h-full rounded-full bg-accent/80" style={{ width: `${(v / maxType) * 100}%` }} /></div>
                <span className="w-20 text-left font-medium">{money(v)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
function Row({ l, v }: { l: string; v: string }) {
  return <div className="flex items-center justify-between gap-3 border-b border-line/60 pb-2 last:border-0"><span className="text-muted">{l}</span><span className="font-semibold">{v}</span></div>;
}
