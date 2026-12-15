import { useState } from "react";
import { createFileRoute, Outlet, Link, redirect, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { countUnreadAdminNotifications } from "@/lib/admin-notifications.functions";
import { countPendingOrders } from "@/lib/admin-orders.functions";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { InstallAppButton } from "@/components/InstallAppButton";
import { useSiteOptions } from "@/lib/use-site-options";
import { useWhatsAppInbox } from "@/lib/use-whatsapp-inbox";
import { useWhatsAppDesktopAlerts } from "@/lib/use-whatsapp-desktop-alerts";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Package,
  Users,
  CalendarDays,
  ShoppingBag,
  LayoutDashboard,
  Images,
  Camera,
  Wallet,
  Cloud,
  Ticket,
  Bot,
  MessageCircleQuestion,
  Mail,
  CreditCard,
  MessageCircle,
  Sliders,
  Wand2,
  BookHeart,
  Sparkles,
  Bell,
  Mic,
  ChevronDown,
  Gift,
  Inbox,
  BrainCircuit,
  Phone,
  BarChart3,
  Droplets,
  FileText,
  MessageSquare,
  Menu,
  BellRing,
  Disc3,
  ContactRound,
  Target,
  SlidersHorizontal,
  MessageSquareHeart,
  Smartphone,
  BookOpen,
  Type,
  Aperture,
  House,
  Calculator,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", data.user.id);
    if (!roles?.some((r) => r.role === "admin")) throw redirect({ to: "/account" });
  },
  component: AdminLayout,
});

// optionKey: the entry is shown only while that switch is on in /admin/options (hides the menu link only, never the page).
type NavLink = { to: string; label: string; icon: typeof LayoutDashboard; exact?: boolean; alsoActive?: string[]; optionKey?: string };
type NavGroup = { key: string; label: string; icon: typeof LayoutDashboard; items: NavLink[]; optionKey?: string };
type NavEntry = NavLink | NavGroup;

function isGroup(entry: NavEntry): entry is NavGroup {
  return "items" in entry;
}

// The sidebar keeps to 8 top-level rows; every other admin page is a sub-row inside one of the groups
// (click a group to expand/collapse its pages). New pages go into an existing group, not a new top-level row.
// WhatsApp is the one page that has its own top-level row (owner request 2026-12-09), with a live "waiting for a reply" badge.
const links: NavEntry[] = [
  { to: "/admin", label: "סקירה", icon: LayoutDashboard, exact: true },
  { to: "/admin/whatsapp", label: "וואטסאפ", icon: MessageSquare },
  {
    key: "work",
    label: "הזמנות ולקוחות",
    icon: ShoppingBag,
    items: [
      { to: "/admin/orders", label: "הזמנות", icon: ShoppingBag },
      { to: "/admin/calendar", label: "יומן", icon: CalendarDays },
      { to: "/admin/items", label: "אביזרים", icon: Package },
      { to: "/admin/lifestyle-home", label: "סטודיו לייפסטייל", icon: House, optionKey: "lifestyle_house" },
      { to: "/admin/newborn-packages", label: "ניהול לקוחות", icon: ContactRound, alsoActive: ["/admin/outdoor-packages", "/admin/photo-clients"] },
      { to: "/admin/clients", label: "לקוחות", icon: Users },
      { to: "/admin/leads", label: "לידים ופניות", icon: Target },
      { to: "/admin/funnel-leads", label: "לידים מהמשפכים והפעלה", icon: Sparkles, optionKey: "admin_funnels" },
      { to: "/admin/funnel-editor", label: "עורך משפכים", icon: Sparkles, optionKey: "admin_funnels" },
      { to: "/admin/feedback", label: "חוות דעת מלקוחות", icon: MessageSquareHeart, optionKey: "site_feedback" },
    ],
  },
  {
    key: "comms",
    label: "תקשורת ושיווק",
    icon: Mail,
    items: [
      { to: "/admin/mail-chat", label: "מייל עסקי", icon: Mail },
      { to: "/admin/email-design", label: "עיצוב מיילים", icon: Sparkles },
      { to: "/admin/email-photos", label: "תמונות למחירונים", icon: Images },
      { to: "/admin/birth-basket-calc", label: "מחשבון סל לידה", icon: Calculator },
      { to: "/admin/status-designer", label: "עיצוב סטטוסים", icon: Smartphone, optionKey: "admin_status_designer" },
      { to: "/admin/coupons", label: "קופונים", icon: Ticket, optionKey: "admin_club" },
      { to: "/admin/subscriptions", label: "מנויים (כרטיסיות)", icon: CreditCard, optionKey: "admin_club" },
      { to: "/admin/newsletter", label: "ניוזלטר", icon: Mail, optionKey: "admin_club" },
      { to: "/admin/waitlist", label: "רשימת המתנה", icon: BellRing, optionKey: "admin_club" },
    ],
  },
  {
    key: "bots",
    label: "בוטים",
    icon: Bot,
    optionKey: "admin_bots",
    items: [
      { to: "/admin/site-bot", label: "בוט עריכה", icon: Bot },
      { to: "/admin/site-bot-ask", label: "בוט מידע כללי", icon: MessageCircleQuestion },
      { to: "/admin/chat-logs", label: "שיחות בוט (צ'אט וטלפון)", icon: MessageCircle },
      { to: "/admin/voice-bot-text", label: "מלל בוט הטלפון", icon: Mic },
      { to: "/admin/voice-bot", label: "קול בוט הטלפון (Twilio)", icon: Phone },
      { to: "/admin/email-assistant", label: "בוט ניהול מייל", icon: Inbox },
      { to: "/admin/bot-knowledge", label: "מידע לבוט", icon: BrainCircuit },
    ],
  },
  {
    key: "photos",
    label: "תמונות וגלריות",
    icon: Images,
    items: [
      { to: "/admin/gallery", label: "גלריות", icon: Images },
      { to: "/admin/inspiration", label: "השראה למק״ט", icon: Camera, optionKey: "site_inspiration" },
      { to: "/admin/photo-editor", label: "עריכת תמונות (AI)", icon: Wand2, optionKey: "admin_photo_editor" },
      { to: "/admin/photo-batch", label: "כיוונון תמונות (כמות גדולה)", icon: Sliders, optionKey: "admin_photo_tools" },
      { to: "/admin/photo-resize", label: "הקטנת תמונות וסימן מים", icon: Droplets, optionKey: "admin_photo_tools" },
      { to: "/admin/albums", label: "אלבומים מותאמים אישית", icon: BookHeart, optionKey: "site_albums" },
      { to: "/admin/retouch-presets", label: "עיבוד AI ללקוחות (פריסטים)", icon: Sparkles, optionKey: "admin_photo_tools" },
      { to: "/admin/catalog", label: "קטלוג אביזרים להדפסה", icon: BookOpen, optionKey: "admin_catalog" },
      { to: "/admin/frame", label: "פריים — לקוחות, בחירה ואלבומים", icon: Aperture, optionKey: "admin_frame" },
      { to: "/admin/album-captions", label: "כיתובים לאלבום (PNG)", icon: Type, optionKey: "admin_album_captions" },
    ],
  },
  {
    key: "money",
    label: "כספים, חוזים ונתונים",
    icon: Wallet,
    items: [
      { to: "/admin/finance", label: "הכנסות והוצאות", icon: Wallet },
      { to: "/admin/quotes", label: "הצעות מחיר", icon: FileText, optionKey: "admin_quotes" },
      { to: "/admin/analytics", label: "אנליטיקס", icon: BarChart3, optionKey: "admin_analytics" },
      { to: "/admin/newborn-contract-text", label: "מלל הכנה+חוזה ניו-בורן", icon: FileText },
      { to: "/admin/contract-text", label: "נוסח חוזים — חוץ וצילום כללי", icon: FileText },
      { to: "/admin/outdoor-contract-text", label: "חוזה צילומי חוץ", icon: FileText },
      { to: "/admin/birth-basket-text", label: "מלל מימוש סל לידה", icon: Gift },
      { to: "/admin/backup", label: "גיבוי נתונים", icon: Cloud },
    ],
  },
  { to: "/admin/options", label: "מרכז אפשרויות", icon: SlidersHorizontal },
];

const FULLSCREEN_PATHS = ["/admin/newborn-packages"];

function isLinkActive(path: string, l: NavLink) {
  const on = (to: string) => path === to || path.startsWith(`${to}/`);
  return l.exact ? path === l.to : on(l.to) || !!l.alsoActive?.some(on);
}

function NavLinkRow({
  l,
  active,
  indent,
  onNavigate,
}: {
  l: NavLink;
  active: boolean;
  indent?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      to={l.to}
      onClick={onNavigate}
      className={`flex items-center gap-3 h-10 rounded-xl text-sm transition-colors ${indent ? "px-3 mr-2" : "px-4"} ${
        active ? "bg-primary text-primary-foreground font-medium shadow-sm" : "hover:bg-cream text-foreground/85"
      }`}
    >
      <l.icon className={`h-4 w-4 shrink-0 ${active ? "" : "text-forest"}`} /> <span className="truncate flex-1">{l.label}</span>
      {l.to === "/admin/whatsapp" && <WhatsAppWaitingBadge />}
    </Link>
  );
}

/** Red count of WhatsApp conversations still waiting for a human answer (nothing shown at 0). */
function WhatsAppWaitingBadge() {
  const q = useWhatsAppInbox();
  const waiting = q.data?.waiting ?? 0;
  if (waiting <= 0) return null;
  return (
    <span
      className="min-w-[20px] h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[11px] font-semibold flex items-center justify-center shrink-0"
      aria-label={`${waiting} שיחות וואטסאפ ממתינות לתשובה`}
    >
      {waiting > 99 ? "99+" : waiting}
    </span>
  );
}

/** Phone app bar / desktop top bar button: opens WhatsApp, with the same waiting count. */
function WhatsAppBell() {
  const q = useWhatsAppInbox();
  const waiting = q.data?.waiting ?? 0;
  return (
    <Link
      to="/admin/whatsapp"
      className="relative inline-flex items-center justify-center h-9 w-9 rounded-full bg-card border border-primary/10 text-primary hover:bg-cream transition-colors shrink-0"
      aria-label={waiting > 0 ? `וואטסאפ — ${waiting} ממתינות לתשובה` : "וואטסאפ"}
    >
      <MessageSquare className="h-4 w-4" />
      {waiting > 0 && (
        <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold flex items-center justify-center">
          {waiting > 99 ? "99+" : waiting}
        </span>
      )}
    </Link>
  );
}

/** The currently-active link's own label (incl. sub-items inside a group) — shown on the mobile menu toggle so it's clear which admin page is open. */
function currentPageLabel(path: string): string {
  for (const entry of links) {
    if (!isGroup(entry)) {
      if (isLinkActive(path, entry)) return entry.label;
      continue;
    }
    const match = entry.items.find((l) => isLinkActive(path, l));
    if (match) return match.label;
  }
  return "ניהול";
}

/**
 * Persistent bell button shown at the top of every admin page (not buried
 * in the nav list anymore, see the removed "הודעות מערכת" link above) —
 * per direct report that it was too easy to forget the notifications page
 * existed. Polls every 15s, same interval as the notifications page itself.
 */
function NotificationBell() {
  const fetchCount = useServerFn(countUnreadAdminNotifications);
  const q = useQuery({
    queryKey: ["admin-unread-notifications-count"],
    queryFn: () => fetchCount({}),
    refetchInterval: 15000,
  });
  const unread = q.data?.count ?? 0;
  return (
    <Link
      to="/admin/notifications"
      className="relative inline-flex items-center justify-center h-9 w-9 rounded-full bg-card border border-primary/10 text-primary hover:bg-cream transition-colors shrink-0"
      aria-label={unread > 0 ? `הודעות מערכת — ${unread} לא נקראו` : "הודעות מערכת"}
    >
      <Bell className="h-4 w-4" />
      {unread > 0 && (
        <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold flex items-center justify-center">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}

/**
 * Second bell next to NotificationBell, specifically for orders awaiting
 * confirmation — per explicit request, since the dashboard's old dedicated
 * "recent orders" section was replaced by the general notifications feed
 * (admin.index.tsx) and orders needed their own always-visible indicator
 * again, separate from the general notifications bell.
 */
function OrdersBell() {
  const fetchCount = useServerFn(countPendingOrders);
  const q = useQuery({
    queryKey: ["admin-pending-orders-count"],
    queryFn: () => fetchCount({}),
    refetchInterval: 15000,
  });
  const pending = q.data?.count ?? 0;
  return (
    <Link
      to="/admin/orders"
      className="relative inline-flex items-center justify-center h-9 w-9 rounded-full bg-card border border-primary/10 text-primary hover:bg-cream transition-colors shrink-0"
      aria-label={pending > 0 ? `הזמנות ממתינות — ${pending}` : "הזמנות"}
    >
      <ShoppingBag className="h-4 w-4" />
      {pending > 0 && (
        <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-semibold flex items-center justify-center">
          {pending > 99 ? "99+" : pending}
        </span>
      )}
    </Link>
  );
}

function AdminLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const entry of links) {
      if (isGroup(entry) && entry.items.some((l) => isLinkActive(path, l)))
        initial[entry.key] = true;
    }
    return initial;
  });
  // On a phone the admin is a compact app-like screen: a sticky top bar
  // (menu button + current page + the two bells) and the page list in a
  // slide-in drawer, instead of a tall list pushing the page down. The
  // site header/footer are hidden there (always shown on lg: and up).
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const closeMobileNav = () => setMobileNavOpen(false);
  const { on: rawOptionOn } = useSiteOptions();
  // screen alert for every new customer WhatsApp message, on any admin page
  useWhatsAppDesktopAlerts();
  // The lifestyle-house parts are on only while the master switch AND their own switch are on (see lifestyle-home.ts).
  const optionOn = (key: string) =>
    key.startsWith("lifestyle_") && key !== "lifestyle_master" ? rawOptionOn("lifestyle_master") && rawOptionOn(key) : rawOptionOn(key);

  // Pages designed as a standalone screen (their own header + back button):
  // rendered full-width, without the site header, sidebar or footer.
  if (FULLSCREEN_PATHS.includes(path.replace(/\/$/, ""))) {
    return <Outlet />;
  }

  // Entries switched off in /admin/options are left out of the menu (the pages themselves stay reachable).
  const visibleLinks: NavEntry[] = links
    .filter((e) => !e.optionKey || optionOn(e.optionKey))
    .map((e) => (isGroup(e) ? { ...e, items: e.items.filter((l) => !l.optionKey || optionOn(l.optionKey)) } : e))
    .filter((e) => !isGroup(e) || e.items.length > 0);

  const navList = (onNavigate?: () => void) => (
    <nav className="flex flex-col gap-1">
      {visibleLinks.map((entry) => {
        if (!isGroup(entry)) {
          return (
            <NavLinkRow
              key={entry.to}
              l={entry}
              active={isLinkActive(path, entry)}
              onNavigate={onNavigate}
            />
          );
        }
        const isOpen = !!openGroups[entry.key];
        const hasActiveChild = entry.items.some((l) => isLinkActive(path, l));
        return (
          <div key={entry.key}>
            <button
              type="button"
              onClick={() => setOpenGroups((prev) => ({ ...prev, [entry.key]: !prev[entry.key] }))}
              className={`w-full flex items-center gap-3 px-4 h-11 rounded-xl text-sm transition-colors ${
                hasActiveChild ? "bg-primary/10 text-primary font-medium" : "hover:bg-cream text-foreground"
              }`}
            >
              <entry.icon className="h-4 w-4 shrink-0 text-forest" />
              <span className="flex-1 text-right">{entry.label}</span>
              <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>
            {isOpen && (
              <div className="flex flex-col gap-1 mt-1 mb-1 border-r-2 border-primary/10 mr-5 pr-0">
                {entry.items.map((l) => (
                  <NavLinkRow
                    key={l.to}
                    l={l}
                    active={isLinkActive(path, l)}
                    indent
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col bg-cream/40">
      <div className="hidden lg:block">
        <Header />
      </div>

      {/* Phone: sticky app bar */}
      <div className="lg:hidden sticky top-0 z-40 flex items-center gap-2 border-b border-primary/10 bg-card/95 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="פתיחת תפריט ניהול"
          className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl bg-cream/70 px-3 text-sm font-medium text-primary"
        >
          <Menu className="h-5 w-5 shrink-0" />
          <span className="truncate">{currentPageLabel(path)}</span>
        </button>
        <WhatsAppBell />
        <OrdersBell />
        <NotificationBell />
      </div>

      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="right" className="w-[85vw] max-w-sm overflow-y-auto p-3 lg:hidden" dir="rtl">
          <SheetTitle className="px-2 pb-3 pt-2 font-display text-xl text-primary">ניהול סטודיו</SheetTitle>
          {navList(closeMobileNav)}
          <div className="mt-4 flex flex-col gap-2 border-t border-primary/10 pt-4">
            <Link
              to="/"
              onClick={closeMobileNav}
              className="flex h-11 items-center justify-center rounded-xl border border-primary/15 text-sm text-primary"
            >
              חזרה לאתר
            </Link>
            <InstallAppButton className="text-primary" />
          </div>
        </SheetContent>
      </Sheet>

      <section className="container-page flex-1 py-4 lg:py-10">
        <div className="hidden lg:flex items-start justify-between gap-3 mb-3">
          <div className="text-xs tracking-[0.3em] uppercase text-forest/70">Admin</div>
          <div className="flex items-center gap-2">
            <WhatsAppBell />
            <OrdersBell />
            <NotificationBell />
          </div>
        </div>
        <h1 className="hidden lg:block font-display text-3xl text-primary mb-6">ניהול סטודיו</h1>

        <div className="grid lg:grid-cols-[220px_1fr] gap-4 lg:gap-8">
          <aside className="hidden lg:block bg-card rounded-3xl p-3 border border-primary/10 shadow-sm h-fit sticky top-24">
            {navList()}
            <div className="mt-3 border-t border-primary/10 pt-3 flex justify-center text-primary">
              <InstallAppButton />
            </div>
          </aside>
          {/* min-w-0 + overflow-x-auto: wide tables scroll inside the page instead of stretching it sideways on a phone */}
          <div className="min-w-0 overflow-x-auto [&_button]:min-h-9 [&_input]:text-base [&_select]:text-base [&_textarea]:text-base max-lg:[&_table]:min-w-max">
            <Outlet />
          </div>
        </div>
      </section>
      <div className="hidden lg:block">
        <Footer />
      </div>
    </div>
  );
}
