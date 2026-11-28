import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Sun, Flame, ShoppingBag, CalendarClock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { isOwnerTestContact } from "@/lib/lead-exclusions";

// "הבוקר שלך" — the admin-home card of what is waiting for Michal right now (owner, 2026-11-29):
//  1. urgent inquiries / leads nobody answered yet (longest-waiting first, "דחוף" after 24h),
//  2. new orders and studio bookings that are still OPEN (pending, date not passed).
// Only what is open is shown; handled / cancelled / past items never appear here.
const SHOW = 5;
const LEAD_WINDOW_DAYS = 10;
const ORDER_WINDOW_DAYS = 14;
const URGENT_AFTER_MS = 24 * 3600000;

const LEAD_SOURCE: Record<string, string> = {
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
};

type OpenItem = {
  key: string;
  kind: "order" | "booking";
  name: string;
  detail: string;
  createdAt: number;
};

function waited(ts: number): string {
  const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (m < 60) return `ממתינה ${m} דק׳`;
  const h = Math.round(m / 60);
  if (h < 24) return `ממתינה ${h} שעות`;
  const d = Math.floor(h / 24);
  return d === 1 ? "ממתינה יום" : `ממתינה ${d} ימים`;
}

function shortDate(d?: string | null): string {
  if (!d) return "";
  const dt = new Date(`${String(d).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString("he-IL", { day: "numeric", month: "numeric", timeZone: "Asia/Jerusalem" });
}

export function AdminMorningCard() {
  const q = useQuery({
    queryKey: ["admin-morning"],
    refetchInterval: 60000,
    queryFn: async () => {
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
      const leadSince = new Date(Date.now() - LEAD_WINDOW_DAYS * 86400000).toISOString();
      const orderSince = new Date(Date.now() - ORDER_WINDOW_DAYS * 86400000).toISOString();
      const [leads, orders, bookings] = await Promise.all([
        supabase
          .from("inquiry_leads")
          .select("id,name,phone,email,source,topic,created_at,status")
          .eq("status", "new")
          .gte("created_at", leadSince)
          .order("created_at", { ascending: true })
          .limit(60),
        supabase
          .from("orders")
          .select("id,contact_name,status,created_at,pickup_at,scheduled_date,return_date,session_date,total")
          .eq("status", "pending")
          .gte("created_at", orderSince)
          .order("created_at", { ascending: true })
          .limit(60),
        supabase
          .from("bookings")
          .select("id,contact_name,status,created_at,session_date,start_time,price,package")
          .eq("status", "pending")
          .gte("created_at", orderSince)
          .gte("session_date", today)
          .order("created_at", { ascending: true })
          .limit(60),
      ]);

      const leadRows = ((leads.data ?? []) as any[])
        .filter((l) => !isOwnerTestContact({ name: l.name, phone: l.phone, email: l.email }))
        .map((l) => ({
          id: String(l.id),
          name: String(l.name || l.email || l.phone || "פנייה"),
          source: LEAD_SOURCE[l.source] ?? "פנייה",
          createdAt: new Date(l.created_at).getTime(),
        }));

      const orderRows: OpenItem[] = ((orders.data ?? []) as any[])
        // still open = the rental has not ended yet (return date, else the chosen date)
        .filter((o) => {
          const end = String(o.return_date || o.scheduled_date || o.session_date || String(o.pickup_at ?? "").slice(0, 10) || "").slice(0, 10);
          return !end || end >= today;
        })
        .map((o) => {
          const start = o.scheduled_date || o.session_date || String(o.pickup_at ?? "").slice(0, 10);
          const bits = ["אביזרים", shortDate(start), o.total ? `₪${Math.round(Number(o.total))}` : ""].filter(Boolean);
          return {
            key: `o-${o.id}`,
            kind: "order" as const,
            name: String(o.contact_name || "הזמנה חדשה"),
            detail: bits.join(" · "),
            createdAt: new Date(o.created_at).getTime(),
          };
        });

      const bookingRows: OpenItem[] = ((bookings.data ?? []) as any[]).map((b) => {
        const time = b.start_time ? String(b.start_time).slice(0, 5) : "";
        const bits = ["סטודיו", [shortDate(b.session_date), time].filter(Boolean).join(" "), b.price ? `₪${Math.round(Number(b.price))}` : ""].filter(Boolean);
        return {
          key: `b-${b.id}`,
          kind: "booking" as const,
          name: String(b.contact_name || "שריון סטודיו"),
          detail: bits.join(" · "),
          createdAt: new Date(b.created_at).getTime(),
        };
      });

      const open = [...orderRows, ...bookingRows].sort((a, b) => a.createdAt - b.createdAt);
      return { leads: leadRows, open };
    },
  });

  const leads = q.data?.leads ?? [];
  const open = q.data?.open ?? [];
  const urgentLeads = leads.filter((l) => Date.now() - l.createdAt >= URGENT_AFTER_MS).length;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="font-display text-lg flex items-center gap-2 mb-3"><Sun className="h-5 w-5" /> הבוקר שלך</h2>
      {q.isLoading ? (
        <p className="text-sm text-muted-foreground">טוען…</p>
      ) : leads.length + open.length === 0 ? (
        <p className="text-sm text-muted-foreground">אין כרגע מי שמחכה לך 🌿</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {/* urgent inquiries */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-sm font-medium flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-primary" /> פניות שלא נענו
                {leads.length > 0 && <span className="text-muted-foreground font-normal">({leads.length})</span>}
              </h3>
              {urgentLeads > 0 && (
                <span className="text-[11px] rounded-full bg-destructive/10 text-destructive px-2 py-0.5">{urgentLeads} דחופות</span>
              )}
            </div>
            {leads.length === 0 ? (
              <p className="text-sm text-muted-foreground px-1">אין פניות שמחכות 👌</p>
            ) : (
              <div className="space-y-1">
                {leads.slice(0, SHOW).map((l) => {
                  const urgent = Date.now() - l.createdAt >= URGENT_AFTER_MS;
                  return (
                    <Link
                      key={l.id}
                      to="/admin/leads"
                      className="flex items-center gap-2 rounded-lg bg-muted/40 hover:bg-muted px-3 py-2 text-sm"
                    >
                      {urgent && <span className="text-[10px] rounded bg-destructive text-destructive-foreground px-1.5 py-0.5 shrink-0">דחוף</span>}
                      <span className="truncate flex-1 min-w-0">
                        {l.name}
                        <span className="text-muted-foreground"> · {l.source}</span>
                      </span>
                      <span className="text-[11px] text-muted-foreground shrink-0">{waited(l.createdAt)}</span>
                    </Link>
                  );
                })}
                {leads.length > SHOW && (
                  <Link to="/admin/leads" className="block text-xs text-forest hover:text-primary underline underline-offset-4 px-1 pt-0.5">
                    ועוד {leads.length - SHOW} פניות
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* open orders / bookings */}
          <div>
            <h3 className="text-sm font-medium flex items-center gap-1.5 mb-1.5">
              <ShoppingBag className="h-4 w-4 text-primary" /> הזמנות פתוחות
              {open.length > 0 && <span className="text-muted-foreground font-normal">({open.length})</span>}
            </h3>
            {open.length === 0 ? (
              <p className="text-sm text-muted-foreground px-1">אין הזמנות שמחכות לאישור 👌</p>
            ) : (
              <div className="space-y-1">
                {open.slice(0, SHOW).map((o) => (
                  <Link
                    key={o.key}
                    to="/admin/orders"
                    className="flex items-center gap-2 rounded-lg bg-muted/40 hover:bg-muted px-3 py-2 text-sm"
                  >
                    {o.kind === "booking" ? <CalendarClock className="h-3.5 w-3.5 text-muted-foreground shrink-0" /> : <ShoppingBag className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
                    <span className="truncate flex-1 min-w-0">
                      {o.name}
                      {o.detail && <span className="text-muted-foreground"> · {o.detail}</span>}
                    </span>
                    <span className="text-[11px] text-muted-foreground shrink-0">{waited(o.createdAt)}</span>
                  </Link>
                ))}
                {open.length > SHOW && (
                  <Link to="/admin/orders" className="block text-xs text-forest hover:text-primary underline underline-offset-4 px-1 pt-0.5">
                    ועוד {open.length - SHOW} הזמנות
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
