import { createFileRoute, Link } from "@tanstack/react-router";
import { isPropsOrderDone } from "@/lib/income-done";
import { buildIncome, sumIncome, INCOME_LINE_LABELS, type IncomeLine, type IncomePeriod } from "@/lib/income-summary";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { AdminMailPanel } from "@/components/AdminMailPanel";
import { OptionGate } from "@/components/OptionGate";
import { AdminMorningCard } from "@/components/AdminMorningCard";
import { AdminWhatsAppNewCard } from "@/components/AdminWhatsAppNewCard";
import { DraftsStatusTile } from "@/components/DraftsStatusTile";
import { SevereIssuesTile } from "@/components/SevereIssuesTile";
import { SchedulerStatusTile } from "@/components/SchedulerStatusTile";
import { AdminCard, AdminChips, EmptyState } from "@/components/admin/AdminUI";
import { IncomeBreakdownDialog } from "@/components/admin/IncomeBreakdownDialog";
import { Package, ShoppingBag, CalendarDays, CalendarClock, ChevronLeft, TrendingUp, Bell, Sun, PackageOpen, PackageCheck, Wallet, Baby, Home } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: Overview,
});

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "ממתין לאישור",
  confirmed: "אושר",
  active: "בהשכרה",
  returned: "הוחזר",
  completed: "התקיים",
  cancelled: "בוטל",
};

type RecentOrderRow = {
  id: string;
  kind: "order" | "booking";
  createdAt: string;
  name: string;
  total: number;
  status: string;
};

function Overview() {
  const stats = useQuery({
    queryKey: ["admin-stats"],
    queryFn: async () => {
      const [items, orders, pending, revenue] = await Promise.all([
        supabase.from("items").select("id", { count: "exact", head: true }),
        // Owner, 2026-11-29: "הזמנות" shows only what is still OPEN (not returned / completed / cancelled).
        supabase.from("orders").select("id", { count: "exact", head: true }).in("status", ["pending", "confirmed", "active"]),
        supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("orders").select("total,status,scheduled_date,session_date,return_date,return_at"),
      ]);
      // Only props orders that were actually done (returned / return date passed) and not cancelled count as income.
      const now = new Date();
      const total = (revenue.data ?? []).reduce((s, o: any) => s + (o.status !== "cancelled" && isPropsOrderDone(o, now) ? Number(o.total ?? 0) : 0), 0);
      return {
        items: items.count ?? 0,
        orders: orders.count ?? 0,
        pending: pending.count ?? 0,
        revenue: total,
      };
    },
  });

  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
  const today = useQuery({
    queryKey: ["admin-today", todayKey],
    queryFn: async () => {
      const [sessionsRes, pickupsRes, returnsRes] = await Promise.all([
        supabase
          .from("bookings")
          .select("id, contact_name, start_time, end_time, package, status")
          .eq("session_date", todayKey)
          .neq("status", "cancelled")
          .order("start_time", { ascending: true }),
        supabase
          .from("orders")
          .select("id, contact_name, pickup_at, status")
          .eq("session_date", todayKey)
          .neq("status", "cancelled"),
        supabase
          .from("orders")
          .select("id, contact_name, return_at, status")
          .eq("return_date", todayKey)
          .neq("status", "cancelled"),
      ]);
      return {
        sessions: sessionsRes.data ?? [],
        pickups: pickupsRes.data ?? [],
        returns: returnsRes.data ?? [],
      };
    },
    refetchInterval: 60000,
  });

  const cards = [
    { icon: Package, label: "אביזרים בקטלוג", value: stats.data?.items ?? 0, to: "/admin/items" },
    { icon: ShoppingBag, label: "הזמנות פתוחות", value: stats.data?.orders ?? 0, to: "/admin/orders" },
    { icon: CalendarDays, label: "ממתין לאישור", value: stats.data?.pending ?? 0, to: "/admin/orders" },
    { icon: TrendingUp, label: "הכנסות (₪)", value: `₪${(stats.data?.revenue ?? 0).toFixed(0)}`, to: "/admin/orders" },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* "תקלות חמורות" — empty (hidden) unless something is wrong */}
      <div className="space-y-2 empty:hidden">
        <SchedulerStatusTile />
        <DraftsStatusTile />
        <SevereIssuesTile />
      </div>
      <IncomeSummary />

      {/* "הודעות חדשות" — WhatsApp conversations waiting for a reply / answered by the bot (owner 2026-12-09, next to the income figure;
          options center "admin_whatsapp_card", on by default, whileLoading keeps it visible until the settings arrive). */}
      <OptionGate option="admin_whatsapp_card" whileLoading>
        <AdminWhatsAppNewCard />
      </OptionGate>

      {/* "הבוקר שלך" — the part that matters most, right under the income figure */}
      <AdminMorningCard />

      {/* Owner, 2026-11-29: the four big stat cards became ONE small tile ("לא כל כך חשוב") */}
      <div className="rounded-3xl border border-primary/10 bg-card p-3 shadow-sm sm:p-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {cards.map((c) => (
            <Link key={c.label} to={c.to} className="flex items-center gap-2.5 rounded-2xl bg-cream/50 hover:bg-cream px-3 py-2.5 transition-colors">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                <c.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="font-display text-lg leading-none text-primary">{c.value}</div>
                <div className="text-[11px] text-muted-foreground truncate mt-1">{c.label}</div>
              </div>
            </Link>
          ))}
        </div>
      </div>

      <AdminCard title="היום במבט אחד" icon={Sun}>
        {today.isLoading ? (
          <div className="text-muted-foreground text-sm py-6 text-center">טוען…</div>
        ) : !today.data?.sessions.length && !today.data?.pickups.length && !today.data?.returns.length ? (
          <EmptyState icon={Sun} title="אין שום דבר מתוכנן היום." />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="min-w-0 rounded-2xl bg-cream/40 p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-medium text-forest">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-primary/10 text-primary"><CalendarDays className="h-3.5 w-3.5" /></span>
                צילומים בסטודיו ({today.data?.sessions.length ?? 0})
              </div>
              {today.data?.sessions.length ? (
                <ul className="space-y-2 text-sm">
                  {today.data.sessions.map((s: any) => (
                    <li key={s.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{s.contact_name || "—"}</span>
                      <span className="text-muted-foreground shrink-0" dir="ltr">{s.start_time?.slice(0, 5)}–{s.end_time?.slice(0, 5)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-xs text-muted-foreground">אין צילומים היום</div>
              )}
            </div>
            <div className="min-w-0 rounded-2xl bg-cream/40 p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-medium text-forest">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-primary/10 text-primary"><PackageOpen className="h-3.5 w-3.5" /></span>
                איסוף אביזרים ({today.data?.pickups.length ?? 0})
              </div>
              {today.data?.pickups.length ? (
                <ul className="space-y-2 text-sm">
                  {today.data.pickups.map((o: any) => (
                    <li key={o.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{o.contact_name || "—"}</span>
                      <span className="text-muted-foreground shrink-0" dir="ltr">
                        {o.pickup_at ? String(o.pickup_at).slice(11, 16) : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-xs text-muted-foreground">אין איסופים היום</div>
              )}
            </div>
            <div className="min-w-0 rounded-2xl bg-cream/40 p-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-medium text-forest">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-primary/10 text-primary"><PackageCheck className="h-3.5 w-3.5" /></span>
                החזרת אביזרים ({today.data?.returns.length ?? 0})
              </div>
              {today.data?.returns.length ? (
                <ul className="space-y-2 text-sm">
                  {today.data.returns.map((o: any) => (
                    <li key={o.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{o.contact_name || "—"}</span>
                      <span className="text-muted-foreground shrink-0" dir="ltr">
                        {o.return_at ? String(o.return_at).slice(11, 16) : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-xs text-muted-foreground">אין החזרות היום</div>
              )}
            </div>
          </div>
        )}
      </AdminCard>

      {/* Options center "admin_mail_panel" (on by default; whileLoading keeps the panel exactly as before until the settings arrive). */}
      <OptionGate option="admin_mail_panel" whileLoading>
        <AdminMailPanel />
      </OptionGate>
    </div>
  );
}

// ── Income summary (top of the main admin page) ─────────────────────────────
// Requested 2026-10-25: one big "how much came in" figure + small figures for
// newborn / props / studio. Same sources and rules as /admin/finance
// (non-cancelled orders/bookings, by session date), plus newborn-package
// orders (total_price, by session date) and manual income. The big total is
// everything; the three small ones are the business lines she asked to see.
// Since 2026-11-26 only work that was already DONE is counted (see src/lib/income-done.ts).
// Since 2026-12-15 the figures are summed from ROWS (src/lib/income-summary.ts): tapping a figure opens the list of clients that
// make it up, and a line under the big number shows what is reserved but did not happen yet ("צפוי עד סוף החודש").
type Period = IncomePeriod;

const ils = (n: number) => `₪${Math.round(n).toLocaleString("he-IL")}`;

type IncomeView = { kind: "line"; line: IncomeLine } | { kind: "upcoming" };

/** The page behind each line, offered at the bottom of its client list. */
const LINE_PAGES: Record<IncomeLine, { to: string; label: string }> = {
  packages: { to: "/admin/newborn-packages", label: "לעמוד חבילות הצילום" },
  props: { to: "/admin/orders", label: "לעמוד ההזמנות" },
  studio: { to: "/admin/calendar", label: "ליומן הסטודיו" },
  other: { to: "/admin/finance", label: "לעמוד ההכנסות וההוצאות" },
};

function IncomeSummary() {
  const [period, setPeriod] = useState<Period>("month");
  // The open list is kept apart from "is it open", so the content does not blink empty while the window closes.
  const [view, setView] = useState<IncomeView>({ kind: "upcoming" });
  const [viewOpen, setViewOpen] = useState(false);
  const openView = (v: IncomeView) => {
    setView(v);
    setViewOpen(true);
  };

  const q = useQuery({
    queryKey: ["admin-income-summary"],
    queryFn: async () => {
      const [ordersRes, bookingsRes, newbornRes, manualRes, outdoorRes, studioCustomRes] = await Promise.all([
        supabase.from("orders").select("id,contact_name,total,status,created_at,scheduled_date,session_date,return_date,return_at"),
        supabase.from("bookings").select("id,contact_name,price,status,package,session_date,end_time,created_at"),
        (supabase as any).from("newborn_package_orders").select("id,contact_name,total_price,amount_paid,session_date,session_time,shoot_done_at,created_at"),
        supabase.from("manual_income").select("id,title,notes,amount,received_on"),
        // Outdoor shoots + custom-studio packages share the clients page with
        // newborn orders, so they count in the same "חבילות צילום" tile.
        (supabase as any).from("outdoor_package_orders").select("id,contact_name,package_name,total_price,amount_paid,session_date,session_time,shoot_done_at,created_at"),
        (supabase as any).from("studio_custom_orders").select("id,contact_name,package_name,total_price,amount_paid,session_date,session_time,duration_hours,shoot_done_at,created_at"),
      ]);
      return {
        orders: (ordersRes.data ?? []) as any[],
        bookings: (bookingsRes.data ?? []) as any[],
        newborn: (newbornRes.data ?? []) as any[],
        manual: (manualRes.data ?? []) as any[],
        outdoor: (outdoorRes.data ?? []) as any[],
        studioCustom: (studioCustomRes.data ?? []) as any[],
      };
    },
    refetchInterval: 60000,
  });

  // Only work that was DONE counts (owner, 2026-11-26): props returned, studio hours over, shoot taken.
  // `upcoming` = booked in the same period but not done yet (never part of the big number).
  const { done, upcoming, undated } = buildIncome(q.data, period, new Date());
  const t = sumIncome(done);
  const up = sumIncome(upcoming);
  const { packages: newborn, props, studio, other, total } = t;
  const periodLabel = period === "month" ? "החודש" : period === "year" ? "השנה" : "מאז ומעולם";
  const endLabel = period === "month" ? "עד סוף החודש" : "עד סוף השנה";

  const dialog = (() => {
    if (view.kind === "line") {
      const rows = done.filter((r) => r.line === view.line);
      return {
        title: `${INCOME_LINE_LABELS[view.line]} · ${periodLabel}`,
        description: "הלקוחות שנספרו בסכום הזה. נספרת רק עבודה שכבר בוצעה, ולכן שריונים עתידיים לא מופיעים כאן.",
        rows,
        mode: "byClient" as const,
        link: LINE_PAGES[view.line],
      };
    }
    return {
      title: `צפוי ${endLabel}`,
      description: "עבודות ששוריינו ועוד לא התקיימו, לפי תאריך. הן לא נכללות ב״כמה נכנס״ עד שהעבודה מתבצעת.",
      rows: upcoming,
      mode: "byDate" as const,
      link: { to: "/admin/calendar", label: "ליומן" },
      summaryNote: `נכנס עד היום ${ils(total)} · אם הכל יתקיים ${ils(total + up.total)}`,
      footnote:
        undated.count > 0
          ? undated.count === 1
            ? `הזמנה אחת בלי תאריך עבודה מוגדר (${ils(undated.amount)}) לא נכללה כאן. ברגע שייקבע לה תאריך היא תופיע.`
            : `${undated.count} הזמנות בלי תאריך עבודה מוגדר (${ils(undated.amount)}) לא נכללו כאן. ברגע שייקבע להן תאריך הן יופיעו.`
          : undefined,
    };
  })();

  return (
    <div className="rounded-3xl bg-primary p-5 text-primary-foreground shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm text-primary-foreground/80">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-foreground/15 text-primary-foreground">
            <Wallet className="h-4 w-4" />
          </span>
          כמה נכנס {periodLabel}
        </div>
        <AdminChips
          items={[
            { key: "month" as Period, label: "החודש" },
            { key: "year" as Period, label: "השנה" },
            { key: "all" as Period, label: "הכל" },
          ]}
          value={period}
          onChange={setPeriod}
          onDark
        />
      </div>
      <Link to="/admin/finance" className="mt-4 block font-display text-5xl leading-none text-primary-foreground hover:opacity-80">
        {q.isLoading ? "…" : ils(total)}
      </Link>

      {/* "צפוי עד סוף החודש": reserved but not done yet. Tap = who and when. */}
      {period !== "all" && !q.isLoading &&
        (upcoming.length > 0 ? (
          <button
            type="button"
            onClick={() => openView({ kind: "upcoming" })}
            className="mt-3 flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-full bg-primary-foreground/10 px-3 py-1.5 text-right text-[13px] text-primary-foreground/90 transition-colors hover:bg-primary-foreground/20"
          >
            <CalendarClock className="h-3.5 w-3.5 shrink-0" />
            <span>
              צפוי {endLabel}: <strong className="font-semibold text-primary-foreground">{ils(up.total)}</strong>
            </span>
            <span className="text-primary-foreground/70">
              · {upcoming.length} {upcoming.length === 1 ? "שריון" : "שריונים"}
            </span>
            <ChevronLeft className="h-3.5 w-3.5 shrink-0 opacity-70" />
          </button>
        ) : (
          <div className="mt-3 text-[13px] text-primary-foreground/70">אין שריונים שממתינים {endLabel}</div>
        ))}

      <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { icon: Baby, label: "חבילות צילום", value: newborn, line: "packages" as IncomeLine },
          { icon: Package, label: "אביזרים", value: props, line: "props" as IncomeLine },
          { icon: Home, label: "סטודיו", value: studio, line: "studio" as IncomeLine },
        ].map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => openView({ kind: "line", line: s.line })}
            className="min-w-0 rounded-2xl border border-primary-foreground/10 bg-primary-foreground/10 p-2.5 text-right transition-colors hover:bg-primary-foreground/20 sm:p-3"
            aria-label={`${s.label}: פירוט הלקוחות`}
          >
            <div className="flex items-center gap-1.5 text-[11px] text-primary-foreground/75 sm:text-xs">
              <s.icon className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{s.label}</span>
              <ChevronLeft className="mr-auto hidden h-3 w-3 shrink-0 opacity-60 sm:block" />
            </div>
            <div className="mt-1.5 truncate font-display text-lg text-primary-foreground">{q.isLoading ? "…" : ils(s.value)}</div>
          </button>
        ))}
      </div>
      {other > 0 && (
        <button
          type="button"
          onClick={() => openView({ kind: "line", line: "other" })}
          className="mt-4 block text-right text-[11px] text-primary-foreground/70 underline-offset-2 hover:text-primary-foreground hover:underline"
        >
          הסכום הגדול כולל גם {ils(other)} מצילומים אחרים והכנסות ידניות · לפירוט
        </button>
      )}

      <IncomeBreakdownDialog
        open={viewOpen}
        onOpenChange={setViewOpen}
        title={dialog.title}
        description={dialog.description}
        rows={dialog.rows}
        mode={dialog.mode}
        summaryNote={"summaryNote" in dialog ? dialog.summaryNote : undefined}
        footnote={"footnote" in dialog ? dialog.footnote : undefined}
        link={dialog.link}
      />
    </div>
  );
}
