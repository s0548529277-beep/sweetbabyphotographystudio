import { isImmediateOrder } from "@/lib/orderSummary";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { sendBookingPaymentReminder } from "@/lib/bookings.functions";
import { getVisitorJourneys } from "@/lib/visitor-tracking.functions";
import { VisitorJourneyPanel } from "@/components/VisitorJourneyPanel";
import type { VisitorJourney } from "@/lib/visitor-journey";
import { Target, Plus, MessageCircle, Mail, Phone, PhoneCall, ShoppingCart, Inbox, Users, CheckCircle2, Percent, UserPlus, PenLine } from "lucide-react";
import { AdminPageHeader, AdminCard, StatTile, EmptyState, AdminChips } from "@/components/admin/AdminUI";
import { LEAD_STAGES, LEAD_STATUS_KEYS, OPEN_LEAD_STAGES } from "@/lib/lead-status";
import { isOwnerTestContact } from "@/lib/lead-exclusions";
import { LeadScoreBadge, LeadScoreCard, useLeadScoring } from "@/components/admin/LeadScore";
import { fromInquiryLead } from "@/lib/lead-score";
import { heError } from "@/lib/he-errors";

// Inquiry leads (table public.inquiry_leads — NOT public.leads, which is the
// older newsletter sign-up table). Filled automatically every hour by the
// scheduled email assistant (Claude) via the upsert_lead_from_assistant RPC
// — see drizzle/migrations/0023_inquiry_leads.sql — and editable here.

export const Route = createFileRoute("/_authenticated/admin/leads")({
  component: LeadsAdmin,
});

type Lead = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  source: string;
  topic: string;
  message: string | null;
  status: string;
  referred_to_shulamit: boolean;
  remind_at: string | null;
  first_contact_at: string;
  last_contact_at: string | null;
  follow_up_sent_at: string | null;
  gmail_thread_id: string | null;
  notes: string | null;
  created_at: string;
};

const STATUS: Record<string, { label: string; cls: string }> = Object.fromEntries(LEAD_STAGES.map((x) => [x.key, { label: x.label, cls: x.cls }]));

const TOPIC: Record<string, string> = {
  newborn: "ניו בורן",
  birth_basket: "סל לידה",
  upsherin: "חלאקה",
  family: "משפחה / ילדים",
  outdoor: "צילומי חוץ",
  studio: "השכרת סטודיו",
  props: "השכרת אביזרים",
  other: "אחר",
};

const SOURCE: Record<string, string> = {
  email: "מייל",
  site_form: "טופס באתר",
  whatsapp: "וואטסאפ",
  phone: "טלפון",
  photography_request: "בקשת צילום",
  funnel: "שאלון באתר",
  booking_draft: "הזמנה שלא הושלמה",
  booking: "שריון סטודיו",
  quiz_photographer: "שאלון אתר הצלמת",
  site_inquiry: "פנייה מהאתר",
  shulamit: "דרך שולמית",
  other: "אחר",
};

// Written into notes by email-drafts.server.ts (DRAFT_READY_NOTE) when the
// assistant prepared a Gmail draft that she hasn't sent yet.
const DRAFT_READY_NOTE = "✍️ הוכנה טיוטה (לא נשלחה)";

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

function waLink(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const intl = digits.startsWith("0") ? `972${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
}

function LeadsAdmin() {
  const qc = useQueryClient();
  // Hot / warm / cold badge (option "admin_lead_scoring", off by default).
  const scoring = useLeadScoring();
  const [statusFilter, setStatusFilter] = useState<string>("open");
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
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

  const counts = useMemo(() => {
    const c = { new: 0, replied: 0, in_talk: 0, follow_up: 0, booked: 0, not_relevant: 0 } as Record<
      "new" | "replied" | "in_talk" | "follow_up" | "booked" | "not_relevant",
      number
    >;
    for (const l of all) if (l.status in c) c[l.status as keyof typeof c] += 1;
    return { ...c, total: all.length, conversion: all.length ? Math.round((c.booked / all.length) * 100) : 0 };
  }, [all]);

  // "למי לחזור היום": new inquiries unanswered for over a day, and answered
  // ones that went quiet 3+ days with no follow-up yet.
  const callBack = useMemo(() => {
    const now = Date.now();
    const DAY = 86_400_000;
    const since = (d: string | null) => (d ? now - Date.parse(d) : 0);
    const unanswered = all
      .filter((l) => l.status === "new" && since(l.first_contact_at) > DAY)
      .sort((a, b) => Date.parse(a.first_contact_at) - Date.parse(b.first_contact_at));
    const quiet = all
      .filter(
        (l) => l.status === "replied" && !l.follow_up_sent_at && since(l.last_contact_at ?? l.first_contact_at) > 3 * DAY,
      )
      .sort(
        (a, b) =>
          Date.parse(a.last_contact_at ?? a.first_contact_at) - Date.parse(b.last_contact_at ?? b.first_contact_at),
      );
    return { unanswered, quiet };
  }, [all]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter((l) => {
      if (statusFilter === "open" && !OPEN_LEAD_STAGES.includes(l.status)) return false;
      if (statusFilter !== "open" && statusFilter !== "all" && l.status !== statusFilter) return false;
      if (topicFilter !== "all" && l.topic !== topicFilter) return false;
      if (q && !`${l.name ?? ""} ${l.email ?? ""} ${l.phone ?? ""} ${l.message ?? ""} ${l.notes ?? ""}`.toLowerCase().includes(q))
        return false;
      return true;
    }).sort((a, b) => {
      // several stages on screen: group by stage (open first, then closed, then not relevant), newest first inside a stage
      const ia = LEAD_STATUS_KEYS.indexOf(a.status), ib = LEAD_STATUS_KEYS.indexOf(b.status);
      if (ia !== ib) return ia - ib;
      return Date.parse(b.first_contact_at) - Date.parse(a.first_contact_at);
    });
  }, [all, statusFilter, topicFilter, search]);

  const update = async (id: string, patch: Partial<Lead>) => {
    const { error } = await supabase
      .from("inquiry_leads" as never)
      // remind_at ("תזכירי לי מחר") only lives while the lead is parked; any other stage clears it.
      .update({ ...patch, ...(patch.status && patch.status !== "follow_up" ? { remind_at: null } : {}), updated_at: new Date().toISOString() } as never)
      .eq("id", id);
    if (error) return toast.error(heError(error.message));
    qc.invalidateQueries({ queryKey: ["admin-inquiry-leads"] });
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

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={Target}
        title="לידים ופניות"
        description="כל פנייה שמגיעה במייל, בטופס באתר או דרך שולמית נרשמת כאן אוטומטית, ואפשר לעדכן סטטוס ולהוסיף הערות."
        actions={
          <Button size="sm" className="rounded-full" onClick={() => setAdding((v) => !v)}>
            <Plus className="h-4 w-4 ml-1" /> ליד ידני
          </Button>
        }
      />

      {/* Email drafts assistant — last run */}
      {draftsStatus.data && (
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

      {/* Who to get back to today */}
      {(callBack.unanswered.length > 0 || callBack.quiet.length > 0 || (unpaid.data?.length ?? 0) > 0 || (carts.data?.length ?? 0) > 0 || (immediate.data?.length ?? 0) > 0) && (
        <AdminCard icon={PhoneCall} title="למי לחזור היום" description="מי מחכה לתשובה, ואיפה כדאי ליזום קשר." className="space-y-4">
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
          {[
            { title: "לא נענו יותר מיום", list: callBack.unanswered, date: (l: Lead) => l.first_contact_at },
            { title: "נענו ושקטות 3+ ימים, בלי מעקב", list: callBack.quiet, date: (l: Lead) => l.last_contact_at ?? l.first_contact_at },
          ]
            .filter((g) => g.list.length)
            .map((g) => (
              <div key={g.title}>
                <div className="text-xs font-medium text-forest mb-1.5">
                  {g.title} ({g.list.length})
                </div>
                <ul className="flex flex-wrap gap-2">
                  {g.list.slice(0, 8).map((l) => (
                    <li key={l.id} className="bg-cream/50 rounded-2xl border border-primary/10 px-3 py-1.5 text-xs flex flex-wrap items-center gap-x-2 gap-y-1 max-w-full">
                      <span className="font-medium">{l.name || l.email || l.phone || "ללא שם"}</span>
                      <span className="text-forest/60">{TOPIC[l.topic] ?? l.topic} · {fmt(g.date(l))}</span>
                      {l.phone && (
                        <a href={waLink(l.phone)} target="_blank" rel="noreferrer" className="text-emerald-700" aria-label="וואטסאפ">
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {l.email && (
                        <a href={`mailto:${l.email}`} className="text-sky-700" aria-label="מייל">
                          <Mail className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </li>
                  ))}
                  {g.list.length > 8 && <li className="text-xs text-forest/60 self-center">ועוד {g.list.length - 8}</li>}
                </ul>
              </div>
            ))}
        </AdminCard>
      )}

      {/* Summary */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatTile icon={Users} label="סה״כ פניות" value={counts.total} />
        <StatTile icon={Inbox} label="לא נענו" value={counts.new} tone={counts.new > 0 ? "warn" : "default"} />
        <StatTile icon={CheckCircle2} label="סגרו" value={counts.booked} tone="good" />
        <StatTile icon={Percent} label="אחוז סגירה" value={`${counts.conversion}%`} />
      </div>

      {scoring.enabled && <LeadScoreCard leads={all.map(fromInquiryLead)} />}

      {adding && (
        <AdminCard icon={UserPlus} title="ליד ידני" description="הוספת פנייה שהגיעה בטלפון או בכל דרך אחרת.">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input placeholder="שם" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <Input placeholder="טלפון" dir="ltr" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
          <Input placeholder="מייל" dir="ltr" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
          <select className="border rounded-md h-10 px-2 bg-background text-base" value={draft.topic} onChange={(e) => setDraft({ ...draft, topic: e.target.value })}>
            {Object.entries(TOPIC).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <select className="border rounded-md h-10 px-2 bg-background text-base" value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })}>
            {Object.entries(SOURCE).map(([k, v]) => (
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

      {/* Filters + list */}
      <AdminCard title="כל הפניות" description="סננות לפי שלב, נושא או חיפוש חופשי. אפשר לעדכן סטטוס והערות ישירות בשורה.">
        <div className="mb-4 space-y-3">
          <AdminChips
            value={statusFilter}
            onChange={setStatusFilter}
            items={[
              { key: "open", label: "פתוחות (בטיפול)", count: all.filter((l) => OPEN_LEAD_STAGES.includes(l.status)).length },
              { key: "all", label: "הכל", count: counts.total },
              { key: "new", label: "לא נענו", count: counts.new },
              { key: "replied", label: "נענו", count: counts.replied },
              { key: "in_talk", label: "בשיחה", count: counts.in_talk },
              { key: "follow_up", label: "נשלח מעקב", count: counts.follow_up },
              { key: "booked", label: "סגרו ✓", count: counts.booked },
              { key: "not_relevant", label: "לא רלוונטי", count: counts.not_relevant },
            ]}
          />
          <div className="flex flex-wrap gap-2 items-center">
            <select className="border rounded-xl h-10 px-3 bg-background text-base sm:text-sm" value={topicFilter} onChange={(e) => setTopicFilter(e.target.value)}>
              <option value="all">כל הנושאים</option>
              {Object.entries(TOPIC).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <Input className="h-10 w-full rounded-xl sm:max-w-xs" placeholder="חיפוש שם / טלפון / מייל" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        {rows.length === 0 ? (
          leads.isLoading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">טוען…</div>
          ) : (
            <EmptyState icon={Inbox} title="אין לידים בסינון הזה" text="אפשר לשנות את השלב או הנושא, או להוסיף ליד ידני." />
          )
        ) : (
      <div className="overflow-x-auto rounded-2xl border border-primary/10">
        <table className="w-full text-sm">
          <thead className="bg-cream/60 text-right">
            <tr>
              <th className="p-3 font-medium">פנתה</th>
              <th className="p-3 font-medium">שם וקשר</th>
              <th className="p-3 font-medium">נושא</th>
              <th className="p-3 font-medium">מקור</th>
              <th className="p-3 font-medium min-w-[220px]">מה ביקשה</th>
              <th className="p-3 font-medium">סטטוס</th>
              <th className="p-3 font-medium">קשר אחרון / מעקב</th>
              <th className="p-3 font-medium min-w-[200px]">הערות</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id} className="border-t border-primary/5 align-top">
                <td className="p-3 whitespace-nowrap text-forest/70">{fmt(l.first_contact_at)}</td>
                <td className="p-3">
                  <div className="font-medium text-primary">{l.name || "—"}</div>
                  {scoring.enabled && (
                    <div className="mt-1">
                      <LeadScoreBadge lead={fromInquiryLead(l)} weights={scoring.weights} />
                    </div>
                  )}
                  <div className="flex gap-2 mt-1 text-forest/70">
                    {l.phone && (
                      <a href={waLink(l.phone)} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-primary" dir="ltr">
                        <MessageCircle className="h-3.5 w-3.5" /> {l.phone}
                      </a>
                    )}
                    {!l.phone && <Phone className="h-3.5 w-3.5 opacity-30" />}
                  </div>
                  {l.email && (
                    <a href={`mailto:${l.email}`} className="flex items-center gap-1 text-xs text-forest/60 hover:text-primary mt-1" dir="ltr">
                      <Mail className="h-3 w-3" /> {l.email}
                    </a>
                  )}
                  <VisitorJourneyPanel journey={journeyOf(`lead:${l.id}`)} />
                </td>
                <td className="p-3">
                  <select
                    className="border rounded-md h-8 px-1 bg-background text-xs"
                    value={l.topic}
                    onChange={(e) => update(l.id, { topic: e.target.value })}
                  >
                    {Object.entries(TOPIC).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  {l.referred_to_shulamit && <div className="text-[11px] text-forest/60 mt-1">הועברה לשולמית</div>}
                </td>
                <td className="p-3 text-forest/70 whitespace-nowrap">{SOURCE[l.source] ?? l.source}</td>
                <td className="p-3 text-forest/80 text-xs leading-relaxed">{l.message || "—"}</td>
                <td className="p-3">
                  <select
                    className={`rounded-full h-8 px-2 text-xs border-0 ${STATUS[l.status]?.cls ?? ""}`}
                    value={l.status}
                    onChange={(e) => update(l.id, { status: e.target.value })}
                  >
                    {Object.entries(STATUS).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                  {l.status === "follow_up" && l.remind_at && (
                    <div className="text-[11px] text-amber-700 mt-1">⏰ תזכורת: {new Date(l.remind_at).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}</div>
                  )}
                  {l.status === "booked" && (
                    <Link to="/admin/newborn-packages" search={{ fromLead: l.id } as never} className="text-[11px] text-emerald-700 underline mt-1 inline-block">פתיחת כרטיס לקוח</Link>
                  )}
                  {l.status === "new" && l.notes?.includes(DRAFT_READY_NOTE) && (
                    <div className="text-[11px] text-amber-700 mt-1">טיוטה מחכה בג׳ימייל – עוד לא נשלחה</div>
                  )}
                </td>
                <td className="p-3 text-xs text-forest/70 whitespace-nowrap">
                  <div>{fmt(l.last_contact_at)}</div>
                  {l.follow_up_sent_at && <div className="text-amber-700">מעקב: {fmt(l.follow_up_sent_at)}</div>}
                </td>
                <td className="p-3">
                  <textarea
                    defaultValue={l.notes ?? ""}
                    rows={2}
                    className="w-full border rounded-md p-1.5 text-xs bg-background"
                    onBlur={(e) => {
                      if ((e.target.value || null) !== (l.notes || null)) update(l.id, { notes: e.target.value || null });
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        )}
      </AdminCard>
    </div>
  );
}
