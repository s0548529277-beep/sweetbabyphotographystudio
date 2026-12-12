import { isImmediateOrder } from "@/lib/orderSummary";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { sendBookingPaymentReminder } from "@/lib/bookings.functions";
import { getVisitorJourneys } from "@/lib/visitor-tracking.functions";
import { VisitorJourneyPanel } from "@/components/VisitorJourneyPanel";
import type { VisitorJourney } from "@/lib/visitor-journey";
import { Target, Plus, MessageCircle, Mail, Phone, PhoneCall, ShoppingCart, Inbox, UserPlus, Search, ChevronDown, Clock, CheckCircle2, MessagesSquare, Trash2 } from "lucide-react";
import { AdminPageHeader, AdminCard, StatTile, EmptyState, AdminChips } from "@/components/admin/AdminUI";
import { LeadCard } from "@/components/admin/LeadCard";
import { OPEN_LEAD_STAGES } from "@/lib/lead-status";
import { isOwnerTestContact } from "@/lib/lead-exclusions";
import { LeadScoreBadge, LeadScoreCard, useLeadScoring } from "@/components/admin/LeadScore";
import { fromInquiryLead, scoreLead } from "@/lib/lead-score";
import { LEADS_SWEEP_LOG_KEY, type SweepLogEntry } from "@/lib/lead-hygiene";
import {
  LEAD_SECTIONS,
  SOURCE_GROUPS,
  SOURCE_LABEL,
  TOPIC_LABEL,
  closedThisMonth,
  isDueToday,
  isHotLead,
  isOverdueNew,
  matchesSearch,
  parseSweepLog,
  sectionOf,
  sortSection,
  sourceGroupOf,
  waLink,
  type LeadRow,
  type LeadSectionKey,
} from "@/lib/leads-view";
import { heError } from "@/lib/he-errors";

// Inquiry leads (table public.inquiry_leads — NOT public.leads, which is the
// older newsletter sign-up table). Filled automatically every hour by the
// scheduled email assistant (Claude) via the upsert_lead_from_assistant RPC
// — see drizzle/migrations/0023_inquiry_leads.sql — and editable here.
//
// The screen is built like the clients page (/admin/newborn-packages): a summary row, chip filters with counts,
// then one card per lead (components/admin/LeadCard.tsx) grouped in sections: who needs an answer now, follow-up /
// reminders, in conversation, and (collapsed) closed. The grouping / sorting / wording rules are in lib/leads-view.ts.

export const Route = createFileRoute("/_authenticated/admin/leads")({
  component: LeadsAdmin,
});

type Lead = LeadRow;

type DraftsStatus = {
  at?: string;
  account?: string;
  created?: number;
  skipped?: number;
  errors?: string[];
  reason?: string;
  pending?: number;
  lastDraftAt?: string;
};

const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString("he-IL") : "—");

const SECTION_DOT: Record<LeadSectionKey, string> = {
  now: "bg-rose-500",
  followup: "bg-amber-500",
  talk: "bg-violet-500",
  closed: "bg-emerald-500",
};

const PAGE = 20;

/** A grid of lead cards that shows 20 and offers "show more", so a long closed list does not slow the page. */
function PagedCards({ items, render }: { items: Lead[]; render: (l: Lead) => ReactNode }) {
  const [limit, setLimit] = useState(PAGE);
  return (
    <>
      <div className="grid items-start gap-3 xl:grid-cols-2">{items.slice(0, limit).map(render)}</div>
      {items.length > limit && (
        <div className="mt-3 flex justify-center">
          <Button variant="outline" className="h-10 rounded-full" onClick={() => setLimit((n) => n + PAGE)}>
            הצגת עוד {Math.min(PAGE, items.length - limit)} (נשארו {items.length - limit})
          </Button>
        </div>
      )}
    </>
  );
}

function SectionTitle({ section, count, children }: { section: LeadSectionKey; count: number; children?: ReactNode }) {
  const def = LEAD_SECTIONS.find((x) => x.key === section)!;
  return (
    <>
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${SECTION_DOT[section]}`} />
      <h3 className="font-display text-lg text-primary">{def.title}</h3>
      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary">{count}</span>
      {children}
      <span className="basis-full text-xs font-normal text-muted-foreground sm:basis-auto">{def.description}</span>
    </>
  );
}

function LeadsAdmin() {
  const qc = useQueryClient();
  // Hot / warm / cold badge (option "admin_lead_scoring", off by default).
  const scoring = useLeadScoring();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [closedOpen, setClosedOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", phone: "", email: "", topic: "newborn", source: "phone", message: "" });

  const leads = useQuery({
    queryKey: ["admin-inquiry-leads"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("inquiry_leads" as never)
        .select("*")
        .order("first_contact_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as unknown as Lead[];
    },
    refetchInterval: 60000,
  });

  const draftsStatus = useQuery({
    queryKey: ["admin-email-drafts-status"],
    queryFn: async (): Promise<DraftsStatus | null> => {
      const { data } = await (supabase as any)
        .from("app_settings")
        .select("value")
        .eq("key", "email_drafts_status")
        .maybeSingle();
      try {
        return data?.value ? (JSON.parse(data.value) as DraftsStatus) : null;
      } catch {
        return null;
      }
    },
    refetchInterval: 60000,
  });

  // Leads that the hygiene sweep removed because the person already closed an order (app_settings.leads_sweep_log, newest 200).
  const sweepLog = useQuery({
    queryKey: ["admin-leads-sweep-log"],
    queryFn: async (): Promise<SweepLogEntry[]> => {
      const { data } = await (supabase as any).from("app_settings").select("value").eq("key", LEADS_SWEEP_LOG_KEY).maybeSingle();
      return parseSweepLog(data?.value);
    },
    refetchInterval: 5 * 60000,
  });

  const stuck = useQuery({
    queryKey: ["admin-booking-drafts"],
    queryFn: async () => {
      const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
      const { data, error } = await (supabase as any)
        .from("booking_drafts")
        .select("*")
        .eq("completed", false)
        .eq("handled", false)
        .gte("updated_at", since)
        .order("updated_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as any[];
    },
    refetchInterval: 60000,
  });
  // Bookings created more than 12h ago whose deposit is still unpaid (session still ahead).
  const unpaid = useQuery({
    queryKey: ["admin-unpaid-bookings"],
    queryFn: async () => {
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
      const cutoff = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
      const { data } = await (supabase as any)
        .from("bookings")
        .select("id, contact_name, contact_phone, contact_email, session_date, start_time, price, created_at")
        .eq("deposit_status", "pending")
        .neq("status", "cancelled")
        .gte("session_date", today)
        .lt("created_at", cutoff)
        .order("created_at", { ascending: false })
        .limit(20);
      return (data ?? []) as any[];
    },
    refetchInterval: 120000,
  });
  // Carts with items nobody touched for 3h–7 days (mirror in customer_carts). Names/phones from the profile or her bookings/orders.
  const carts = useQuery({
    queryKey: ["admin-abandoned-carts"],
    queryFn: async () => {
      const db = supabase as any;
      const { data } = await db
        .from("customer_carts")
        .select("user_id, lines, item_count, subtotal, updated_at")
        .gt("item_count", 0)
        .lt("updated_at", new Date(Date.now() - 3 * 3600 * 1000).toISOString())
        .gt("updated_at", new Date(Date.now() - 7 * 86400000).toISOString())
        .order("updated_at", { ascending: false })
        .limit(12);
      const rows = (data ?? []) as any[];
      const ids = rows.map((r) => r.user_id);
      if (!ids.length) return [];
      const [pr, bk, od] = await Promise.all([
        db.from("profiles").select("id, full_name, phone").in("id", ids),
        db.from("bookings").select("user_id, contact_name, contact_phone").in("user_id", ids),
        db.from("orders").select("user_id, contact_name, contact_phone, created_at").in("user_id", ids),
      ]);
      const who = new Map<string, { name?: string; phone?: string }>();
      for (const r of [...(od.data ?? []), ...(bk.data ?? [])]) who.set(r.user_id, { name: r.contact_name, phone: r.contact_phone });
      for (const p of pr.data ?? []) who.set(p.id, { name: p.full_name || who.get(p.id)?.name, phone: p.phone || who.get(p.id)?.phone });
      // A customer who ordered after the cart was last changed already followed through.
      const ordered = new Map<string, string>();
      for (const o of od.data ?? []) if (!ordered.has(o.user_id) || o.created_at > ordered.get(o.user_id)!) ordered.set(o.user_id, o.created_at);
      return rows
        .filter((r) => !(ordered.get(r.user_id) && ordered.get(r.user_id)! > r.updated_at))
        .map((r) => ({ ...r, ...(who.get(r.user_id) ?? {}) }));
    },
    refetchInterval: 180000,
  });
  // Immediate orders (studio session or props pickup within ~24h): the studio phones the customer to make sure all is well.
  const immediate = useQuery({
    queryKey: ["admin-immediate-orders"],
    queryFn: async () => {
      const db = supabase as any;
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
      const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
      const [bk, od] = await Promise.all([
        db.from("bookings").select("id, contact_name, contact_phone, contact_email, deposit_status, session_date, start_time, created_at").neq("status", "cancelled").gte("session_date", today).lte("session_date", tomorrow).order("session_date").limit(30),
        db.from("orders").select("id, contact_name, contact_phone, session_date, created_at, status").neq("status", "cancelled").gte("session_date", today).lte("session_date", tomorrow).order("session_date").limit(30),
      ]);
      const rows = [
        ...(bk.data ?? []).map((r: any) => ({ ...r, kind: "סטודיו", at: r.start_time })),
        ...(od.data ?? []).map((r: any) => ({ ...r, kind: "אביזרים", at: "" })),
      ].filter((r: any) => isImmediateOrder(r.session_date, r.at));
      return rows as any[];
    },
    refetchInterval: 120000,
  });
  const remindPay = useServerFn(sendBookingPaymentReminder);
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const sendPayReminder = async (id: string) => {
    setRemindingId(id);
    try {
      const r: any = await remindPay({ data: { id } });
      if (r.sent) toast.success("תזכורת תשלום נשלחה במייל");
      else if (r.reason === "no_email") toast.error("אין אימייל להזמנה הזו — אפשר לשלוח בוואטסאפ");
      else toast.info("המקדמה כבר שולמה או שההזמנה בוטלה");
    } catch (e: any) {
      toast.error(heError(e, "השליחה נכשלה"));
    } finally {
      setRemindingId(null);
    }
  };
  const markStuckHandled = async (key: string) => {
    await (supabase as any).from("booking_drafts").update({ handled: true }).eq("client_key", key);
    qc.invalidateQueries({ queryKey: ["admin-booking-drafts"] });
  };

  // The owner and her husband try the site's forms — their rows are not leads (owner request 2026-11-26).
  const all = useMemo(() => (leads.data ?? []).filter((l) => !isOwnerTestContact(l)), [leads.data]);

  // Browsing history (visits, pages, time) of people who left a phone / email, matched through visitor_identities.
  const fetchJourneys = useServerFn(getVisitorJourneys);
  const journeys = useQuery({
    queryKey: ["admin-visitor-journeys", all.length, stuck.data?.length ?? 0],
    enabled: all.length > 0 || (stuck.data?.length ?? 0) > 0,
    queryFn: async (): Promise<Record<string, VisitorJourney>> => {
      const contacts = [
        ...all.slice(0, 250).map((l) => ({ key: `lead:${l.id}`, phone: l.phone, email: l.email })),
        ...(stuck.data ?? []).map((d: any) => ({ key: `draft:${d.client_key}`, phone: d.phone, email: d.email })),
      ].filter((c) => c.phone || c.email);
      if (contacts.length === 0) return {};
      try {
        return await fetchJourneys({ data: { contacts } });
      } catch {
        return {}; // history is a bonus, never break the page
      }
    },
    staleTime: 60_000,
  });
  const journeyOf = (key: string) => journeys.data?.[key];

  // "now" is refreshed together with the data (every minute), so the waiting times stay current.
  const now = useMemo(() => Date.now(), [leads.dataUpdatedAt]);

  const counts = useMemo(() => {
    const c = { new: 0, replied: 0, in_talk: 0, follow_up: 0, booked: 0, not_relevant: 0 } as Record<
      "new" | "replied" | "in_talk" | "follow_up" | "booked" | "not_relevant",
      number
    >;
    for (const l of all) if (l.status in c) c[l.status as keyof typeof c] += 1;
    return { ...c, total: all.length, open: all.filter((l) => OPEN_LEAD_STAGES.includes(l.status)).length, conversion: all.length ? Math.round((c.booked / all.length) * 100) : 0 };
  }, [all]);

  const stats = useMemo(
    () => ({
      overdue: all.filter((l) => isOverdueNew(l, now)).length,
      dueToday: all.filter((l) => isDueToday(l, now)).length,
      closedMonth: closedThisMonth(all, now),
    }),
    [all, now],
  );

  const sourceCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of all) c[sourceGroupOf(l.source)] = (c[sourceGroupOf(l.source)] ?? 0) + 1;
    return c;
  }, [all]);

  // hot = the notice marked her hot, the visitor tracker says so, or (when scoring is on) the score is "hot"
  const isHot = (l: Lead) =>
    OPEN_LEAD_STAGES.includes(l.status) &&
    (isHotLead(l) || !!journeyOf(`lead:${l.id}`)?.hot || (scoring.enabled && scoreLead(fromInquiryLead(l), scoring.weights, new Date(now)).tier === "hot"));

  const filtersActive = statusFilter !== "all" || sourceFilter !== "all" || topicFilter !== "all" || search.trim() !== "";
  const clearFilters = () => {
    setStatusFilter("all");
    setSourceFilter("all");
    setTopicFilter("all");
    setSearch("");
  };

  const visible = useMemo(
    () =>
      all.filter((l) => {
        if (statusFilter === "open" && !OPEN_LEAD_STAGES.includes(l.status)) return false;
        if (statusFilter !== "open" && statusFilter !== "all" && l.status !== statusFilter) return false;
        if (sourceFilter !== "all" && sourceGroupOf(l.source) !== sourceFilter) return false;
        if (topicFilter !== "all" && l.topic !== topicFilter) return false;
        return matchesSearch(l, search);
      }),
    [all, statusFilter, sourceFilter, topicFilter, search],
  );

  const sections = useMemo(
    () =>
      LEAD_SECTIONS.map((sec) => ({
        ...sec,
        leads: sortSection(
          sec.key,
          visible.filter((l) => sectionOf(l.status) === sec.key),
        ),
      })),
    [visible],
  );

  // One save for every card: updates the list at once (the card jumps to its new section), then writes to the database.
  const update = async (id: string, patch: Partial<Lead>, okMessage?: string) => {
    const stamp = new Date().toISOString();
    const full: Partial<Lead> = {
      ...patch,
      // remind_at ("תזכירי לי מחר") only lives while the lead is parked; any other stage clears it.
      ...(patch.status && patch.status !== "follow_up" ? { remind_at: null } : {}),
      // she just answered / talked to her: the "last contact" clock (waiting label, "quiet for 3 days" rule) starts now.
      ...(patch.status === "replied" || patch.status === "in_talk" ? { last_contact_at: stamp } : {}),
    };
    const key = ["admin-inquiry-leads"];
    const prev = qc.getQueryData<Lead[]>(key);
    if (prev) qc.setQueryData<Lead[]>(key, prev.map((l) => (l.id === id ? { ...l, ...full, updated_at: stamp } : l)));
    const { error } = await supabase
      .from("inquiry_leads" as never)
      .update({ ...full, updated_at: stamp } as never)
      .eq("id", id);
    if (error) {
      if (prev) qc.setQueryData(key, prev);
      toast.error(heError(error.message));
      return;
    }
    if (okMessage) toast.success(okMessage);
    qc.invalidateQueries({ queryKey: key });
  };

  const addLead = async () => {
    if (!draft.name.trim() && !draft.phone.trim() && !draft.email.trim()) return toast.error("צריך לפחות שם, טלפון או מייל");
    const { error } = await supabase.from("inquiry_leads" as never).insert({
      name: draft.name || null,
      phone: draft.phone || null,
      email: draft.email || null,
      topic: draft.topic,
      source: draft.source,
      message: draft.message || null,
    } as never);
    if (error) return toast.error(heError(error.message));
    toast.success("הליד נוסף");
    setDraft({ name: "", phone: "", email: "", topic: "newborn", source: "phone", message: "" });
    setAdding(false);
    qc.invalidateQueries({ queryKey: ["admin-inquiry-leads"] });
  };

  const draftsProblem = !!(draftsStatus.data && (draftsStatus.data.errors?.length || draftsStatus.data.reason === "no_gmail"));
  const draftsBar = draftsStatus.data ? (
      <div
        className={`rounded-3xl border px-5 py-3 text-sm flex flex-wrap items-center gap-x-4 gap-y-1 shadow-sm ${
          draftsStatus.data.errors?.length || draftsStatus.data.reason === "no_gmail"
            ? "border-rose-200 bg-rose-50 text-rose-900"
            : "border-primary/10 bg-card text-forest/80"
        }`}
      >
        <span className="font-medium">✍️ עוזר הטיוטות</span>
        <span>
          בדיקה אחרונה:{" "}
          {draftsStatus.data.at
            ? new Date(draftsStatus.data.at).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" })
            : "—"}
        </span>
        {draftsStatus.data.reason === "no_gmail" ? (
          <span>אין חשבון ג׳ימייל מחובר לאתר</span>
        ) : (
          <>
            <span>הוכנו בבדיקה הזו: {draftsStatus.data.created ?? 0}</span>
            {draftsStatus.data.lastDraftAt && (
              <span>
                טיוטה אחרונה:{" "}
                {new Date(draftsStatus.data.lastDraftAt).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" })}
              </span>
            )}
            {(draftsStatus.data.pending ?? 0) > 0 && <span>ממתינות לבדיקה הבאה: {draftsStatus.data.pending}</span>}
            {draftsStatus.data.errors?.length ? (
              <span title={draftsStatus.data.errors.join("\n")}>תקלות: {draftsStatus.data.errors.length}</span>
            ) : (
              <span>בלי תקלות</span>
            )}
          </>
        )}
      </div>
  ) : null;

  const sourceItems = [
    { key: "all", label: "הכל", count: all.length },
    ...SOURCE_GROUPS.filter((g) => (sourceCounts[g.key] ?? 0) > 0 || sourceFilter === g.key).map((g) => ({ key: g.key, label: g.label, count: sourceCounts[g.key] ?? 0 })),
  ];
  const statusItems = [
    { key: "all", label: "הכל", count: counts.total },
    { key: "open", label: "פתוחות", count: counts.open },
    { key: "new", label: "חדש", count: counts.new },
    { key: "replied", label: "נענתה", count: counts.replied },
    { key: "in_talk", label: "בשיחה", count: counts.in_talk },
    { key: "follow_up", label: "מעקב", count: counts.follow_up },
    { key: "booked", label: "סגרה ✓", count: counts.booked },
    { key: "not_relevant", label: "לא רלוונטי", count: counts.not_relevant },
  ];
  const closedForced = statusFilter === "booked" || statusFilter === "not_relevant";
  const closedShown = closedForced || closedOpen;
  const sweep = sweepLog.data ?? [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={Target}
        title="לידים ופניות"
        description="כל פנייה שמגיעה במייל, בטופס באתר, בשאלון או דרך שולמית נרשמת כאן אוטומטית. כל ליד בכרטיס משלו: אפשר לסמן שענית, להעביר לשיחה, לקבוע תזכורת או לסגור."
        actions={
          <Button size="sm" className="h-10 rounded-full" onClick={() => setAdding((v) => !v)}>
            <Plus className="h-4 w-4 ml-1" /> ליד ידני
          </Button>
        }
      />

      {/* A problem with the e-mail assistant is shown on top; otherwise its status is a quiet line at the bottom */}
      {draftsProblem && draftsBar}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={Inbox}
          label="דורשות מענה"
          value={counts.new}
          tone={counts.new > 0 ? "warn" : "default"}
          hint={stats.overdue > 0 ? `${stats.overdue} מחכות מעל יום` : `מתוך ${counts.total} פניות`}
        />
        <StatTile icon={Clock} label="במעקב היום" value={stats.dueToday} tone={stats.dueToday > 0 ? "warn" : "default"} hint="תזכורות שהגיע זמנן ושקטות 3+ ימים" />
        <StatTile icon={MessagesSquare} label="בשיחה" value={counts.in_talk} />
        <StatTile icon={CheckCircle2} label="נסגרו החודש" value={stats.closedMonth} tone="good" hint={`${counts.conversion}% מכלל הפניות`} />
      </div>

      {/* Who to get back to today */}
      {((unpaid.data?.length ?? 0) > 0 || (carts.data?.length ?? 0) > 0 || (immediate.data?.length ?? 0) > 0) && (
        <AdminCard icon={PhoneCall} title="הזמנות ועגלות שמחכות לך" description="הזמנות מיידיות, עגלות ושריונים בלי מקדמה. הלידים עצמם בסעיפים למטה." className="space-y-4">
          {(immediate.data?.length ?? 0) > 0 && (
            <div>
              <div className="text-xs text-red-700 font-medium mb-1.5">📞 הזמנות מיידיות (בתוך 24 שעות) — ביקשנו מהן להתקשר אלייך; אם לא התקשרו, אפשר ליזום ({immediate.data!.length})</div>
              <ul className="flex flex-wrap gap-2">
                {immediate.data!.map((r: any) => (
                  <li key={`${r.kind}-${r.id}`} className="bg-cream/50 rounded-2xl border border-red-300 px-3 py-1.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-1 max-w-full">
                    <span className="font-medium">{r.contact_name || r.contact_phone || "ללא שם"}</span>
                    <span className="text-forest/60">{r.kind} · {fmt(r.session_date)} {String(r.at ?? "").slice(0, 5)}</span>
                    {r.kind === "סטודיו" && r.deposit_status === "pending" && (
                      <>
                        <span className="rounded-full bg-red-100 text-red-800 px-2 py-0.5">מקדמה לא שולמה</span>
                        <button type="button" disabled={remindingId === r.id} onClick={() => sendPayReminder(r.id)} className="text-red-700 underline disabled:opacity-50">
                          שלחי תזכורת תשלום
                        </button>
                      </>
                    )}
                    {r.kind === "סטודיו" && !r.contact_email && <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5">חסר אימייל</span>}
                    {r.contact_phone && (
                      <>
                        <a href={`tel:${String(r.contact_phone).replace(/[^\d+]/g, "")}`} className="text-red-700 font-medium">התקשרי</a>
                        <a href={waLink(r.contact_phone)} target="_blank" rel="noreferrer" className="text-emerald-700" aria-label="וואטסאפ">
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(carts.data?.length ?? 0) > 0 && (
            <div>
              <div className="text-xs font-medium text-forest mb-1.5">🛒 השאירו עגלה ולא הזמינו ({carts.data!.length})</div>
              <ul className="flex flex-wrap gap-2">
                {carts.data!.slice(0, 8).map((c: any) => (
                  <li key={c.user_id} className="bg-cream/50 rounded-2xl border border-primary/10 px-3 py-1.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-1 max-w-full">
                    <span className="font-medium">{c.name || "אורחת (בלי פרטים)"}</span>
                    <span className="text-forest/60">
                      {c.item_count} פריטים · ₪{c.subtotal} · {fmt(c.updated_at)}
                    </span>
                    {c.phone && (
                      <a href={waLink(c.phone)} target="_blank" rel="noreferrer" className="text-emerald-700" aria-label="וואטסאפ">
                        <MessageCircle className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(unpaid.data?.length ?? 0) > 0 && (
            <div>
              <div className="text-xs font-medium text-forest mb-1.5">שריון בלי מקדמה יותר מ־12 שעות ({unpaid.data!.length})</div>
              <ul className="flex flex-wrap gap-2">
                {unpaid.data!.slice(0, 8).map((b: any) => (
                  <li key={b.id} className="bg-cream/50 rounded-2xl border border-primary/10 px-3 py-1.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-1 max-w-full">
                    <span className="font-medium">{b.contact_name || b.contact_phone || "ללא שם"}</span>
                    <span className="text-forest/60">{fmt(b.session_date)} {String(b.start_time ?? "").slice(0, 5)}</span>
                    <button type="button" disabled={remindingId === b.id} onClick={() => sendPayReminder(b.id)} className="text-primary underline disabled:opacity-50">
                      שלחי תזכורת תשלום
                    </button>
                    {!b.contact_email && <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5">חסר אימייל</span>}
                    {b.contact_phone && (
                      <a href={waLink(b.contact_phone)} target="_blank" rel="noreferrer" className="text-emerald-700" aria-label="וואטסאפ">
                        <MessageCircle className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </AdminCard>
      )}

      {scoring.enabled && <LeadScoreCard leads={all.map(fromInquiryLead)} />}

      {adding && (
        <AdminCard icon={UserPlus} title="ליד ידני" description="הוספת פנייה שהגיעה בטלפון או בכל דרך אחרת.">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input placeholder="שם" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <Input placeholder="טלפון" dir="ltr" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
          <Input placeholder="מייל" dir="ltr" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
          <select className="border rounded-md h-10 px-2 bg-background text-base" value={draft.topic} onChange={(e) => setDraft({ ...draft, topic: e.target.value })}>
            {Object.entries(TOPIC_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <select className="border rounded-md h-10 px-2 bg-background text-base" value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })}>
            {Object.entries(SOURCE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <Input placeholder="מה ביקשה" value={draft.message} onChange={(e) => setDraft({ ...draft, message: e.target.value })} />
          <div className="sm:col-span-3 flex gap-2">
            <Button onClick={addLead}>שמירה</Button>
            <Button variant="outline" onClick={() => setAdding(false)}>ביטול</Button>
          </div>
          </div>
        </AdminCard>
      )}

      {/* Filters */}
      <AdminCard
        title="כל הפניות"
        description={filtersActive ? `מוצגות ${visible.length} מתוך ${all.length} פניות` : `${all.length} פניות. סננות לפי מקור ושלב, או חפשי שם, טלפון או מייל.`}
        actions={
          filtersActive ? (
            <Button variant="ghost" size="sm" className="h-10 rounded-full" onClick={clearFilters}>
              ניקוי סינון
            </Button>
          ) : undefined
        }
      >
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground">מקור</p>
            <AdminChips value={sourceFilter} onChange={setSourceFilter} items={sourceItems} />
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground">שלב</p>
            <AdminChips value={statusFilter} onChange={setStatusFilter} items={statusItems} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 basis-full sm:max-w-sm sm:flex-1 sm:basis-auto">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                className="h-10 rounded-xl pr-9 text-base sm:text-sm"
                placeholder="חיפוש שם / טלפון / מייל / הודעה"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="חיפוש בלידים"
              />
            </div>
            <select
              className="h-10 w-full rounded-xl border bg-background px-3 text-base sm:w-auto sm:text-sm"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              aria-label="סינון לפי נושא"
            >
              <option value="all">כל הנושאים</option>
              {Object.entries(TOPIC_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
      </AdminCard>

      {/* Sections of lead cards */}
      {leads.isLoading ? (
        <div className="py-10 text-center text-sm text-muted-foreground">טוען…</div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="אין לידים בסינון הזה"
          text="אפשר לשנות את המקור, השלב או הנושא, או להוסיף ליד ידני."
          action={
            filtersActive ? (
              <Button variant="outline" className="h-10 rounded-full" onClick={clearFilters}>
                ניקוי סינון
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-8">
          {sections.map((sec) => {
            const renderCard = (l: Lead) => (
              <LeadCard
                key={l.id}
                lead={l}
                now={now}
                hot={isHot(l)}
                scoreBadge={scoring.enabled ? <LeadScoreBadge lead={fromInquiryLead(l)} weights={scoring.weights} /> : null}
                journey={<VisitorJourneyPanel journey={journeyOf(`lead:${l.id}`)} />}
                onUpdate={(patch, okMessage) => update(l.id, patch, okMessage)}
              />
            );
            if (sec.key === "closed") {
              if (statusFilter === "open" || sec.leads.length === 0) return null;
              return (
                <section key={sec.key}>
                  <button
                    type="button"
                    disabled={closedForced}
                    onClick={() => setClosedOpen((v) => !v)}
                    aria-expanded={closedShown}
                    className="mb-3 flex min-h-10 w-full flex-wrap items-center gap-2 rounded-xl text-right disabled:cursor-default"
                  >
                    <SectionTitle section="closed" count={sec.leads.length}>
                      {!closedForced && <ChevronDown className={`mr-auto h-4 w-4 text-muted-foreground transition-transform ${closedShown ? "rotate-180" : ""}`} aria-hidden />}
                    </SectionTitle>
                  </button>
                  {closedShown && <PagedCards items={sec.leads} render={renderCard} />}
                </section>
              );
            }
            if (sec.leads.length === 0) {
              const calm = sec.key === "now" && (statusFilter === "all" || statusFilter === "open") && sourceFilter === "all" && topicFilter === "all" && !search.trim();
              return calm ? (
                <section key={sec.key}>
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <SectionTitle section="now" count={0} />
                  </div>
                  <div className="rounded-2xl border border-dashed border-forest/30 bg-forest/5 px-4 py-4 text-sm text-forest">אין פניות שממתינות למענה כרגע.</div>
                </section>
              ) : null;
            }
            return (
              <section key={sec.key}>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <SectionTitle section={sec.key} count={sec.leads.length} />
                </div>
                <PagedCards items={sec.leads} render={renderCard} />
              </section>
            );
          })}
        </div>
      )}

      {/* Visitors who started a studio booking and stopped */}
      {(stuck.data?.length ?? 0) > 0 && (
        <AdminCard icon={ShoppingCart} title={`התחילו להזמין סטודיו ולא סיימו (${stuck.data!.length})`} description="נעצרו באמצע ההזמנה באתר. כדאי ליצור קשר.">
          <ul className="space-y-2">
            {stuck.data!.map((d: any) => {
              const pr = d.progress ?? {};
              const stepName = ["בחירת מועד", "שאלון", "פרטים ותנאים", "תשלום"][Number(d.step)] ?? "";
              const slot = pr.date && pr.time ? `${pr.date} ${pr.time}${pr.hours ? ` (${pr.hours} ש׳)` : ""}` : "לא נבחר מועד";
              return (
                <li key={d.client_key} className="bg-cream/40 rounded-2xl border border-primary/10 px-4 py-3 text-xs flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="font-medium text-sm">{d.name || d.email || d.phone}</span>
                  <span className="text-forest/70">{slot}</span>
                  {pr.sessionType && <span className="text-forest/70">{pr.sessionType}</span>}
                  <span className="text-forest/60">נעצרה ב: {stepName} · {fmt(d.updated_at)}</span>
                  <span className="flex items-center gap-2 mr-auto">
                    {d.phone && (
                      <>
                        <a href={waLink(d.phone)} target="_blank" rel="noreferrer" className="text-emerald-700" aria-label="וואטסאפ">
                          <MessageCircle className="h-4 w-4" />
                        </a>
                        <a href={`tel:${d.phone}`} className="text-forest" aria-label="חיוג">
                          <Phone className="h-4 w-4" />
                        </a>
                      </>
                    )}
                    {d.email && (
                      <a href={`mailto:${d.email}`} className="text-forest" aria-label="מייל">
                        <Mail className="h-4 w-4" />
                      </a>
                    )}
                    <button type="button" className="text-forest/60 underline" onClick={() => markStuckHandled(d.client_key)}>
                      טופל
                    </button>
                  </span>
                  <div className="basis-full">
                    <VisitorJourneyPanel journey={journeyOf(`draft:${d.client_key}`)} />
                  </div>
                </li>
              );
            })}
          </ul>
        </AdminCard>
      )}

      {!draftsProblem && draftsBar}

      {/* Leads the hygiene sweep removed because the person already closed an order */}
      <section className="rounded-2xl border border-primary/10 bg-card/60 text-sm">
        {sweep.length === 0 ? (
          <div className="flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground">
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> הוסרו אוטומטית — סגרו הזמנה: אין
          </div>
        ) : (
          <details className="group">
            <summary className="flex min-h-10 cursor-pointer list-none select-none items-center gap-2 px-4 py-3 text-xs text-forest/80 [&::-webkit-details-marker]:hidden">
              <Trash2 className="h-3.5 w-3.5" aria-hidden /> הוסרו אוטומטית — סגרו הזמנה ({sweep.length})
              <ChevronDown className="mr-auto h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="border-t border-primary/10 px-4 pt-2.5 text-[11px] text-muted-foreground">
              פניות של מי שכבר סגרה הזמנה באתר או בהתכתבות נמחקות מהרשימה אוטומטית. כאן מופיעות עד 50 האחרונות.
            </p>
            <ul className="max-h-80 divide-y divide-primary/5 overflow-y-auto">
              {sweep.slice(0, 50).map((e, i) => (
                <li key={`${e.t}-${i}`} className="px-4 py-2.5 text-xs">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="break-words font-medium text-primary [overflow-wrap:anywhere]">{e.name || e.email || e.phone || "ללא שם"}</span>
                    {e.source && <span className="text-muted-foreground">{SOURCE_LABEL[e.source] ?? e.source}</span>}
                    <span className="mr-auto whitespace-nowrap text-muted-foreground">
                      {new Date(e.t).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  {(e.phone || e.email) && (
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-muted-foreground" dir="ltr">
                      {e.phone && <span>{e.phone}</span>}
                      {e.email && <span className="break-all">{e.email}</span>}
                    </div>
                  )}
                  {e.reason && <div className="mt-0.5 break-words text-forest/80 [overflow-wrap:anywhere]">{e.reason}</div>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}
