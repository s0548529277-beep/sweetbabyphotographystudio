import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, CalendarDays, Camera, Users, Type, MessageSquareText, BarChart3, Settings as Cog, Wand2, Sparkles, Palette } from 'lucide-react';
import { useBrand } from '../brand';
import { db, getKV } from '../lib/db';
import { buildReminders, photoStats } from '../lib/logic';
import { HOST, useHostState } from '../lib/host';

const NAV = [
  { to: '/', label: 'היום שלי', icon: CalendarDays, end: true },
  { to: '/clients', label: 'לקוחות', icon: Users },
  { to: '/albums', label: 'אלבומים', icon: BookOpen },
  { to: '/create', label: 'סטודיו יצירה', icon: Palette },
  { to: '/names', label: 'שמות וכיתובים', icon: Wand2 },
  { to: '/fonts', label: 'פונטים', icon: Type },
  { to: '/messages', label: 'מה כותבים', icon: MessageSquareText },
  { to: '/insights', label: 'תובנות', icon: BarChart3 },
  { to: '/settings', label: 'הגדרות', icon: Cog },
];

export default function Shell() {
  const { brand, policy } = useBrand();
  const loc = useLocation();
  const urgent = useLiveQuery(async () => {
    const [clients, photos] = await Promise.all([db.clients.filter((c) => !c.lead).toArray(), db.photos.toArray()]);
    return buildReminders(clients, photoStats(photos), policy, brand).filter((r) => r.severity === 'urgent').length;
  }, [policy, brand.lat]);
  const demo = useLiveQuery(() => getKV<boolean>('demo', false), []);
  const host = useHostState();

  return (
    <div className="flex min-h-full flex-col">
      {demo && (
        <div className="no-print bg-accent/15 px-4 py-1.5 text-center text-xs text-brand">
          <Sparkles size={13} className="ml-1 inline" /> מצב הדגמה: הלקוחות והתמונות כאן לדוגמה. אפשר לנקות אותם בהגדרות ולהתחיל לעבוד.
        </div>
      )}
      <header className="no-print sticky top-0 z-40 border-b border-line/70 bg-bg/85 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] items-center gap-4 px-4 py-3">
          <NavLink to="/" className="flex items-center gap-2.5">
            {brand.logo
              ? <img src={brand.logo} alt="" className="h-9 w-9 rounded-xl object-contain" />
              : <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand text-brand-ink"><Camera size={18} /></span>}
            <span className="leading-tight">
              <span className="h-display block text-[15px] font-semibold">{brand.name}</span>
              <span className="block text-[10px] text-muted">{brand.tagline}</span>
            </span>
          </NavLink>
          <nav className="scroll-thin hidden flex-1 items-center justify-end gap-1 overflow-x-auto lg:flex">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => `relative flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition ${isActive ? 'bg-brand text-brand-ink shadow-soft' : 'text-ink/70 hover:bg-ink/5'}`}>
                <n.icon size={15} />{n.label}
                {n.to === '/' && !!urgent && <span className="grid h-4 min-w-4 place-items-center rounded-full bg-bad px-1 text-[10px] text-white">{urgent}</span>}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      {HOST && host.status !== 'online' && host.status !== 'off' && (
        <div className={`no-print px-4 py-1.5 text-center text-xs ${host.status === 'saving' ? 'bg-accent/15 text-brand' : 'bg-bad/15 text-bad'}`} role="status">
          {host.status === 'saving' && 'שומרת באתר…'}
          {host.status === 'connecting' && 'מתחברת לאתר…'}
          {host.status === 'error' && `השמירה באתר נכשלה, אנסה שוב אוטומטית. ${host.msg}`}
          {host.status === 'local' && `לא מחוברת לאתר כרגע (${host.msg}). מה שתעשי כאן נשמר רק בדפדפן הזה. אפשר לטעון מחדש את העמוד.`}
        </div>
      )}
      <main key={loc.pathname.split('/')[1]} className="animate-rise mx-auto w-full max-w-[1280px] flex-1 px-4 pb-28 pt-6 lg:pb-10">
        <Outlet />
      </main>
      {/* ניווט תחתון בטלפון וטאבלט */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 flex justify-around border-t border-line/70 bg-bg/95 px-1 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 backdrop-blur lg:hidden">
        {NAV.slice(0, 5).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium ${isActive ? 'text-brand' : 'text-muted'}`}>
            <n.icon size={20} />{n.label.split(' ')[0]}
          </NavLink>
        ))}
        <NavLink to="/settings" className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium ${isActive ? 'text-brand' : 'text-muted'}`}><Cog size={20} />עוד</NavLink>
      </nav>
    </div>
  );
}
