import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CalendarRange, Plus, Send, Bell, CalendarDays, BookOpen, Wallet, Gift } from 'lucide-react';
import { db } from '../lib/db';
import { useBrand } from '../brand';
import { Chip, Modal, SectionTitle, Empty } from '../components/ui';
import NewClientModal from './NewClient';
import { buildReminders, daysSince, dueTotal, lifecycle, money, paidTotal, photoStats, stageLabel } from '../lib/logic';
import { checkDay, diffDays, hebDay, niceHebrewDay, shortGreg, todayISO, addDaysISO } from '../lib/hebrew';
import { SHOOT_TYPES, type Client } from '../lib/types';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';
}

const SEV = {
  urgent: 'border-bad/40 bg-bad/[.06]',
  soon: 'border-warn/40 bg-warn/[.06]',
  info: 'border-line bg-surface',
};

export default function Today() {
  const { brand, policy } = useBrand();
  const nav = useNavigate();
  const [newOpen, setNewOpen] = useState(false);
  const [weekOpen, setWeekOpen] = useState(false);
  const clients = useLiveQuery(() => db.clients.filter((c) => !c.lead).toArray(), []) ?? [];
  const photos = useLiveQuery(() => db.photos.toArray(), []) ?? [];
  const stats = useMemo(() => photoStats(photos), [photos]);
  const reminders = useMemo(() => buildReminders(clients, stats, policy, brand), [clients, stats, policy, brand]);
  const lifecycleList = useMemo(() => lifecycle(clients), [clients]);
  const today = todayISO();

  const upcoming = useMemo(() => clients
    .filter((c) => !c.done && c.shootDate && diffDays(c.shootDate, today) >= 0 && diffDays(c.shootDate, today) <= 21)
    .sort((a, b) => (a.shootDate! + (a.shootTime ?? '')).localeCompare(b.shootDate! + (b.shootTime ?? ''))), [clients, today]);
  const albums = clients.filter((c) => !c.done && c.stage >= 7);
  const month = new Date().getMonth(), year = new Date().getFullYear();
  const paidMonth = clients.flatMap((c) => c.payments).filter((p) => p.status === 'paid' && p.paidAt && new Date(p.paidAt).getMonth() === month && new Date(p.paidAt).getFullYear() === year).reduce((s, p) => s + p.amount, 0);
  const dueAll = clients.filter((c) => !c.done || dueTotal(c) > 0).reduce((s, c) => s + dueTotal(c), 0);
  const shootsMonth = clients.filter((c) => c.shootDate && new Date(c.shootDate).getMonth() === month && new Date(c.shootDate).getFullYear() === year).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-display text-3xl font-semibold">{greeting()}, {brand.ownerName.split(' ')[0]}</h1>
          <p className="mt-1 text-sm text-muted">{niceHebrewDay(new Date())} · {shortGreg(new Date())} · {clients.filter((c) => !c.done).length} לקוחות פעילות</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-outline" onClick={() => setWeekOpen(true)}><CalendarRange size={16} /> מה יש לנו השבוע</button>
          <button className="btn btn-primary" onClick={() => setNewOpen(true)}><Plus size={16} /> לקוחה חדשה</button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-3">
          <SectionTitle icon={<Bell size={17} className="text-accent" />} right={<Chip tone={reminders.some((r) => r.severity === 'urgent') ? 'bad' : 'muted'}>{reminders.length} דחופים</Chip>}>מה מחכה לך</SectionTitle>
          {reminders.length === 0 ? <Empty icon="🌿" title="הכול מטופל" sub="אין כרגע משימות פתוחות. זה זמן טוב להתחיל לקוחה חדשה." /> : (
            <ul className="space-y-2">
              {reminders.slice(0, 9).map((r) => (
                <li key={r.id}>
                  <button onClick={() => nav(r.action)} className={`group flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-right transition hover:shadow-soft ${SEV[r.severity]}`}>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface text-lg shadow-soft">{r.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{r.title}</span>
                      <span className="block truncate text-xs text-muted">{r.sub}</span>
                    </span>
                    <ArrowLeft size={16} className="shrink-0 text-muted transition group-hover:-translate-x-1" />
                  </button>
                </li>
              ))}
              {reminders.length > 9 && <li className="pt-1 text-center text-xs text-muted">ועוד {reminders.length - 9} משימות</li>}
            </ul>
          )}
        </section>

        <div className="space-y-5 lg:col-span-2">
          <section className="card p-5">
            <SectionTitle icon={<CalendarDays size={17} className="text-accent" />} right={<Link to="/clients" className="text-xs text-accent underline">לכל הלקוחות</Link>}>ביומן</SectionTitle>
            {upcoming.length === 0 ? <p className="py-3 text-sm text-muted">אין צילומים בשלושת השבועות הקרובים.</p> : (
              <ul className="space-y-2">
                {upcoming.slice(0, 5).map((c) => {
                  const d = diffDays(c.shootDate!, today);
                  const chk = checkDay(c.shootDate!, c.shootTime, brand.lat, brand.lon, brand.tz);
                  return (
                    <li key={c.id}>
                      <Link to={`/clients/${c.id}`} className="flex items-center gap-3 rounded-2xl border border-line/70 bg-bg/60 px-3.5 py-2.5 hover:bg-bg">
                        <span className="grid h-10 w-10 place-items-center rounded-xl bg-surface text-lg shadow-soft">{SHOOT_TYPES[c.type].emoji}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{d === 0 ? 'היום' : d === 1 ? 'מחר' : hebDay(c.shootDate!)}{c.shootTime ? ` · ${c.shootTime}` : ''} · {c.name}</span>
                          <span className="block truncate text-xs text-muted">{SHOOT_TYPES[c.type].label}{c.location ? ` · ${c.location}` : ''}</span>
                        </span>
                        {chk.conflict && <Chip tone="bad">🕯️ {chk.conflict.split('(')[0]}</Chip>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="card p-5">
            <SectionTitle icon={<BookOpen size={17} className="text-accent" />}>אלבומים בדרך</SectionTitle>
            {albums.length === 0 ? <p className="py-3 text-sm text-muted">אין כרגע אלבומים בעבודה.</p> : (
              <ul className="space-y-2">
                {albums.map((c) => (
                  <li key={c.id}>
                    <Link to={`/clients/${c.id}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line/70 bg-bg/60 px-3.5 py-2.5 hover:bg-bg">
                      <span className="min-w-0"><span className="block truncate text-sm font-medium">{c.name}</span>
                        <span className="block truncate text-xs text-muted">{stageLabel(c.stage)}{c.albumDueDate ? ` · להגשה עד ${shortGreg(c.albumDueDate)}` : ''}</span></span>
                      {c.albumDueDate && <Chip tone={diffDays(c.albumDueDate, today) <= 3 ? 'bad' : 'muted'}>עוד {diffDays(c.albumDueDate, today)} ימים</Chip>}
                      {c.stage === 9 && c.albumSentAt && <Chip tone="brand">נשלח לפני {daysSince(c.albumSentAt)} ימים</Chip>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-2">
          <SectionTitle icon={<Wallet size={17} className="text-accent" />}>החודש</SectionTitle>
          <div className="grid grid-cols-3 gap-3 text-center">
            <Stat label="התקבל" value={money(paidMonth)} tone="good" />
            <Stat label="ממתין לתשלום" value={money(dueAll)} tone="warn" />
            <Stat label="צילומים" value={String(shootsMonth)} />
          </div>
        </section>
        <section className="card p-5 lg:col-span-3">
          <SectionTitle icon={<Gift size={17} className="text-accent" />}>הזדמנויות ללקוחות חוזרות</SectionTitle>
          {lifecycleList.length === 0 ? <p className="py-3 text-sm text-muted">כשיהיו תינוקות שמתקרבים ליום הולדת ראשון או לחלאקה, יופיעו כאן הצעות.</p> : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {lifecycleList.slice(0, 4).map((l) => (
                <li key={l.clientId + l.kind}>
                  <Link to={`/clients/${l.clientId}?msg=${l.kind === 'halaka' ? 'm_halaka' : 'm_smash'}`} className="flex items-center gap-3 rounded-2xl border border-line/70 bg-bg/60 px-3.5 py-2.5 hover:bg-bg">
                    <span className="text-xl">{l.kind === 'halaka' ? '✂️' : '🎂'}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{l.name} · {l.label}</span>
                      <span className="block truncate text-xs text-muted">{l.ageLabel}{l.inMonths ? ` · בעוד כ-${l.inMonths} חודשים` : ' · עכשיו'}</span></span>
                    <Send size={15} className="text-accent" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <WeekModal open={weekOpen} onClose={() => setWeekOpen(false)} clients={clients} />
      <NewClientModal open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'warn' }) {
  return (
    <div className="rounded-2xl bg-bg p-3">
      <div className={`h-display text-xl font-semibold ${tone === 'good' ? 'text-good' : tone === 'warn' ? 'text-warn' : ''}`}>{value}</div>
      <div className="mt-0.5 text-[11px] text-muted">{label}</div>
    </div>
  );
}

function WeekModal({ open, onClose, clients }: { open: boolean; onClose: () => void; clients: Client[] }) {
  const today = todayISO();
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(today, i));
  const items = (d: string) => {
    const out: { icon: string; text: string; time?: string }[] = [];
    for (const c of clients) {
      if (c.done) continue;
      if (c.shootDate === d) out.push({ icon: '📷', text: `צילום · ${c.name}`, time: c.shootTime });
      if (c.stage === 6 && c.selectionDeadline === d) out.push({ icon: '⏳', text: `מועד אחרון לבחירה · ${c.name}` });
      if (c.stage === 8 && c.albumDueDate === d) out.push({ icon: '▦', text: `להגיש אלבום · ${c.name}` });
      if (c.stage === 9 && c.albumSentAt) {
        const due = addDaysISO(new Date(c.albumSentAt).toISOString().slice(0, 10), c.pkg.albumApprovalDays);
        if (due === d) out.push({ icon: '📖', text: `מועד אישור האלבום · ${c.name}` });
      }
    }
    return out.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  };
  return (
    <Modal open={open} onClose={onClose} title="מה יש לנו השבוע">
      <ul className="space-y-4">
        {days.map((d, i) => {
          const list = items(d);
          const chk = checkDay(d);
          return (
            <li key={d}>
              <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
                {i === 0 ? 'היום' : i === 1 ? 'מחר' : niceHebrewDay(d)}
                <span className="text-xs font-normal text-muted">{shortGreg(d)}</span>
                {chk.shabbat && <Chip tone="brand">שבת</Chip>}
                {chk.holiday && <Chip tone="brand">{chk.holiday}</Chip>}
                {chk.candleLighting && <Chip tone="muted">🕯️ {chk.candleLighting}</Chip>}
              </div>
              {list.length === 0 ? <div className="pr-1 text-xs text-muted">פנוי</div> : (
                <ul className="space-y-1.5">{list.map((x, j) => (
                  <li key={j} className="flex items-center gap-2 rounded-xl bg-bg px-3 py-2 text-sm"><span>{x.icon}</span><span className="flex-1">{x.text}</span>{x.time && <span className="text-xs text-muted">{x.time}</span>}</li>
                ))}</ul>
              )}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

export { paidTotal };
