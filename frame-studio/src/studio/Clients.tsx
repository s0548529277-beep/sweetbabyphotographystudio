import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { LayoutGrid, List, Plus, Search } from 'lucide-react';
import { db } from '../lib/db';
import { Chip, Empty } from '../components/ui';
import NewClientModal from './NewClient';
import { daysSince, dueTotal, money, stageLabel } from '../lib/logic';
import { niceHebrewDay } from '../lib/hebrew';
import { SHOOT_TYPES, STAGES, type Client } from '../lib/types';

export function StageDots({ stage, done }: { stage: number; done?: boolean }) {
  return (
    <span className="flex items-center gap-[3px]" title={stageLabel(stage)}>
      {STAGES.map((s) => (
        <span key={s.no} className={`h-1.5 w-3.5 rounded-full ${done || s.no < stage ? 'bg-good' : s.no === stage ? 'bg-accent' : 'bg-ink/10'}`} />
      ))}
    </span>
  );
}

export function lastTouch(c: Client) { return c.activity[0]?.at ?? c.createdAt; }

export default function Clients() {
  const clients = useLiveQuery(() => db.clients.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const [q, setQ] = useState('');
  const [view, setView] = useState<'list' | 'board'>('list');
  const [filter, setFilter] = useState<'active' | 'done' | 'leads' | 'all'>('active');
  const [open, setOpen] = useState(false);

  const list = useMemo(() => clients.filter((c) => {
    if (filter === 'active' && (c.done || c.lead)) return false;
    if (filter === 'done' && (!c.done || c.lead)) return false;
    if (filter === 'leads' && !c.lead) return false;
    return !q || c.name.includes(q) || c.phone.includes(q) || (c.email ?? '').toLowerCase().includes(q.toLowerCase()) || c.code.toLowerCase().includes(q.toLowerCase());
  }), [clients, q, filter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h-display text-3xl font-semibold">ניהול לקוחות</h1>
          <p className="mt-1 max-w-xl text-sm text-muted">כל לקוחה מהרגע שנסגר העניין: חוזה, תכנון, העלאה, סינון, בחירה, עריכה ואלבום. הכול במקום אחד.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> לקוחה חדשה</button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input !pr-9" placeholder="חיפוש לפי שם, טלפון או קוד" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex rounded-full bg-ink/5 p-1 text-sm">
          {([['active', 'פעילות'], ['done', 'הסתיימו'], ['leads', 'פניות'], ['all', 'הכול']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3.5 py-1.5 font-medium transition ${filter === k ? 'bg-surface shadow-soft' : 'text-ink/60'}`}>{l}</button>
          ))}
        </div>
        <div className="mr-auto flex rounded-full bg-ink/5 p-1">
          <button aria-label="רשימה" onClick={() => setView('list')} className={`rounded-full p-2 ${view === 'list' ? 'bg-surface shadow-soft' : 'text-ink/60'}`}><List size={16} /></button>
          <button aria-label="לוח" onClick={() => setView('board')} className={`rounded-full p-2 ${view === 'board' ? 'bg-surface shadow-soft' : 'text-ink/60'}`}><LayoutGrid size={16} /></button>
        </div>
      </div>

      {list.length === 0 ? <Empty icon="📷" title="אין לקוחות להצגה" sub="כדאי להתחיל בלקוחה חדשה, או לשנות את הסינון." action={<button className="btn btn-primary" onClick={() => setOpen(true)}>לקוחה חדשה</button>} /> :
        view === 'list' ? (
          <div className="card divide-y divide-line/70 overflow-hidden">
            {list.map((c) => {
              const stuck = daysSince(lastTouch(c));
              const due = dueTotal(c);
              return (
                <Link key={c.id} to={`/clients/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 transition hover:bg-bg/70">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-bg text-xl">{SHOOT_TYPES[c.type].emoji}</span>
                  <span className="min-w-[150px] flex-1">
                    <span className="block text-[15px] font-semibold">{c.name}</span>
                    <span className="block text-xs text-muted">{SHOOT_TYPES[c.type].label}{c.shootDate ? ` · ${niceHebrewDay(c.shootDate)}` : ''}{c.statusLabel ? ` · ${c.statusLabel}` : ''}</span>
                  </span>
                  <span className="hidden w-44 sm:block"><StageDots stage={c.stage} done={c.done} /><span className="mt-1 block text-[11px] text-muted">{c.done ? 'הסתיים' : `שלב ${c.stage}: ${stageLabel(c.stage)}`}</span></span>
                  <span className="flex items-center gap-2">
                    {c.lead && <Chip tone="accent">פנייה</Chip>}
                    {!!c.flags?.length && !c.flagsReviewedAt && <Chip tone="warn">⚠ לבדוק</Chip>}
                    {!c.done && !c.lead && stuck >= 5 && <Chip tone="warn">{stuck} ימים בלי תנועה</Chip>}
                    {!c.lead && (due > 0 ? <Chip tone={c.stage >= 8 ? 'warn' : 'muted'}>יתרה {money(due)}</Chip> : <Chip tone="good">שולם</Chip>)}
                  </span>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="scroll-thin -mx-4 overflow-x-auto px-4 pb-2">
            <div className="flex min-w-max gap-3">
              {STAGES.map((s) => {
                const col = list.filter((c) => !c.done && !c.lead && c.stage === s.no);
                return (
                  <div key={s.no} className="w-56 shrink-0 rounded-2xl bg-ink/[.04] p-2.5">
                    <div className="mb-2 flex items-center justify-between px-1.5 text-xs font-semibold"><span>{s.no}. {s.label}</span><span className="text-muted">{col.length}</span></div>
                    <div className="space-y-2">
                      {col.map((c) => (
                        <Link key={c.id} to={`/clients/${c.id}`} className="block rounded-xl border border-line/70 bg-surface p-3 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift">
                          <div className="text-sm font-semibold">{SHOOT_TYPES[c.type].emoji} {c.name}</div>
                          <div className="mt-0.5 text-[11px] text-muted">{c.shootDate ? niceHebrewDay(c.shootDate) : 'ללא תאריך'}</div>
                        </Link>
                      ))}
                      {col.length === 0 && <div className="px-1.5 py-3 text-center text-[11px] text-muted">ריק</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      <NewClientModal open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
