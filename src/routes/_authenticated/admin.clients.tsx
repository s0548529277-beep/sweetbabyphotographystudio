import { heError } from "@/lib/he-errors";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { listClientEmails, setClientPassword, updateClientProfile, setCustomerLoyalty, grantManualCredit, setCustomerBlocked } from "@/lib/admin-clients.functions";
import { startManualPhotoWorkflow } from "@/lib/photo-clients.functions";
import { Camera, Package, Pencil, Gift, Tag, Wand2, ImagePlus, Ticket, FileSpreadsheet, Users, Phone, Mail, MapPin, Search, Wallet, UserRound, Ban, UserPlus } from "lucide-react";
import { AdminPageHeader, AdminCard, StatTile, EmptyState } from "@/components/admin/AdminUI";
import { toCSV, downloadCSV } from "@/lib/csv";

export const Route = createFileRoute("/_authenticated/admin/clients")({
  component: ClientsAdmin,
});

function ClientsAdmin() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<{ id: string; view: "order" | "booking" | "edit" } | null>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const startPhotoWorkflow = useServerFn(startManualPhotoWorkflow);
  const [startingWorkflowFor, setStartingWorkflowFor] = useState<string | null>(null);
  const fetchEmails = useServerFn(listClientEmails);
  const emailsQ = useQuery({ queryKey: ["admin-client-emails"], queryFn: () => fetchEmails({ data: {} } as any) });
  const emails: Record<string, string> = (emailsQ.data as any) ?? {};

  const clients = useQuery({
    queryKey: ["admin-clients"],
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const [profilesRes, ordersRes, bookingsRes, photoWorkflowsRes, loyaltyRes] = await Promise.all([
        supabase.from("profiles").select("*").order("created_at", { ascending: false }),
        supabase.from("orders").select("id, user_id, total, status, scheduled_date, session_date, created_at, cashback_awarded"),
        supabase.from("bookings").select("id, user_id, price, status, session_date, start_time, end_time, package, created_at, cashback_awarded"),
        // photo_client_workflows — new table, cast until types.ts picks it up.
        (supabase as any).from("photo_client_workflows").select("id, user_id, stage, created_at"),
        supabase.from("customer_loyalty").select("user_id, credit_balance"),
      ]);
      const balanceByUser = new Map<string, number>(
        (loyaltyRes.data ?? []).map((l: any) => [l.user_id, Number(l.credit_balance ?? 0)]),
      );
      return (profilesRes.data ?? []).map((p: any) => ({
        ...p,
        orders: (ordersRes.data ?? []).filter((o: any) => o.user_id === p.id),
        bookings: (bookingsRes.data ?? []).filter((b: any) => b.user_id === p.id),
        creditBalance: balanceByUser.get(p.id) ?? 0,
        // Most recent workflow first, so "פתיחת תהליך תמונות" opens the
        // one the admin most likely wants when a client has more than one.
        photoWorkflows: (photoWorkflowsRes.data ?? [])
          .filter((w: any) => w.user_id === p.id)
          .sort((a: any, b: any) => (a.created_at < b.created_at ? 1 : -1)),
      }));
    },
  });

  const openPhotoWorkflow = async (client: any) => {
    const existing = client.photoWorkflows?.[0];
    if (existing) {
      navigate({ to: "/admin/photo-clients/$bookingId", params: { bookingId: existing.id } });
      return;
    }
    setStartingWorkflowFor(client.id);
    try {
      const { workflowId } = await startPhotoWorkflow({ data: { userId: client.id } });
      qc.invalidateQueries({ queryKey: ["admin-clients"] });
      qc.invalidateQueries({ queryKey: ["photo-clients"] });
      navigate({ to: "/admin/photo-clients/$bookingId", params: { bookingId: workflowId } });
    } catch (e: any) {
      // Raw message on purpose (not heError) — this is an admin action, and
      // the real DB/PostgREST error (e.g. a schema-cache mismatch from a
      // migration that hasn't deployed yet) is what's actually diagnosable,
      // not a generic Hebrew fallback.
      toast.error(e?.message || "פתיחת תהליך התמונות נכשלה", { duration: 10000 });
    } finally {
      setStartingWorkflowFor(null);
    }
  };


  const filtered = (clients.data ?? []).filter((c: any) =>
    !q ||
    (c.full_name ?? "").toLowerCase().includes(q.toLowerCase()) ||
    (c.phone ?? "").includes(q) ||
    (emails[c.id] ?? "").toLowerCase().includes(q.toLowerCase()),
  );

  const exportClientsCSV = () => {
    const csv = toCSV(
      filtered.map((c: any) => {
        const total =
          (c.orders ?? []).reduce((s: number, o: any) => s + Number(o.total ?? 0), 0) +
          (c.bookings ?? []).reduce((s: number, b: any) => s + Number(b.price ?? 0), 0);
        return {
          name: c.full_name || "",
          phone: c.phone || "",
          email: emails[c.id] || "",
          address: c.address || "",
          total,
          creditBalance: c.creditBalance ?? 0,
          joined: new Date(c.created_at).toLocaleDateString("he-IL"),
        };
      }),
      [
        { key: "name", label: "שם" },
        { key: "phone", label: "טלפון" },
        { key: "email", label: "אימייל" },
        { key: "address", label: "כתובת" },
        { key: "total", label: "סה״כ צריכה" },
        { key: "creditBalance", label: "יתרת קרדיט" },
        { key: "joined", label: "הצטרפות" },
      ],
    );
    downloadCSV(`לקוחות-${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" })}.csv`, csv);
  };

  // Display-only summary numbers for the tiles (all clients, not the filtered list).
  const allClients: any[] = clients.data ?? [];
  const spendOf = (c: any) =>
    (c.orders ?? []).reduce((s: number, o: any) => s + Number(o.total ?? 0), 0) +
    (c.bookings ?? []).reduce((s: number, b: any) => s + Number(b.price ?? 0), 0);
  const totalSpend = allClients.reduce((s, c) => s + spendOf(c), 0);
  const totalCredit = allClients.reduce((s, c) => s + Number(c.creditBalance ?? 0), 0);
  const recentCount = allClients.filter((c) => Date.now() - Date.parse(c.created_at) < 30 * 86_400_000).length;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        icon={Users}
        title="לקוחות"
        description="כל הלקוחות הרשומות באתר: הזמנות, שריוני סטודיו, תמונות וקרדיט, והגדרות אישיות לכל אחת."
        actions={
          <Button variant="outline" size="sm" className="rounded-full gap-1.5" onClick={exportClientsCSV} disabled={filtered.length === 0}>
            <FileSpreadsheet className="h-3.5 w-3.5" /> ייצוא לאקסל
          </Button>
        }
      />

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatTile icon={Users} label="לקוחות רשומות" value={allClients.length} />
        <StatTile icon={UserPlus} label="הצטרפו ב-30 הימים האחרונים" value={recentCount} tone="good" />
        <StatTile icon={Wallet} label="סה״כ צריכה" value={`₪${totalSpend.toFixed(0)}`} />
        <StatTile icon={Gift} label="קרדיט פתוח ללקוחות" value={`₪${totalCredit.toFixed(0)}`} tone="good" />
      </div>

      <AdminCard
        icon={Users}
        title="רשימת הלקוחות"
        description={q ? `${filtered.length} תוצאות לחיפוש` : `${filtered.length} לקוחות`}
        actions={
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="חיפוש שם, טלפון או אימייל…" value={q} onChange={(e) => setQ(e.target.value)} className="h-10 rounded-full pr-9" />
          </div>
        }
      >
        {clients.isLoading ? (
          <div className="py-10 text-center text-sm text-muted-foreground">טוענת…</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title={q ? "לא נמצאו לקוחות לחיפוש הזה" : "אין לקוחות עדיין."}
            text={q ? "אפשר לנסות שם, טלפון או אימייל אחר." : "לקוחות שנרשמות באתר יופיעו כאן."}
          />
        ) : (
          <ul className="space-y-3">
            {filtered.map((c: any) => {
              const orders = c.orders ?? [];
              const bookings = c.bookings ?? [];
              const total =
                orders.reduce((s: number, o: any) => s + Number(o.total ?? 0), 0) +
                bookings.reduce((s: number, b: any) => s + Number(b.price ?? 0), 0);
              const isOpen = open?.id === c.id;
              const list = isOpen ? (open!.view === "order" ? orders : bookings) : [];
              return (
                <li key={c.id} className="rounded-2xl border border-primary/10 bg-card p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                        <UserRound className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-display text-lg leading-tight text-primary">{c.full_name || "—"}</div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5" dir="ltr"><Phone className="h-3.5 w-3.5 shrink-0" /> {c.phone || "—"}</span>
                          <span className="inline-flex min-w-0 items-center gap-1.5 break-all" dir="ltr"><Mail className="h-3.5 w-3.5 shrink-0" /> {emails[c.id] || "—"}</span>
                          <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 shrink-0" /> {c.address || "—"}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <div className="rounded-xl bg-cream/60 px-3 py-1.5">
                        <div className="text-[11px] text-muted-foreground">סה״כ צריכה</div>
                        <div className="font-display text-peach-deep">₪{total.toFixed(0)}</div>
                      </div>
                      <div className="rounded-xl bg-cream/60 px-3 py-1.5">
                        <div className="text-[11px] text-muted-foreground">יתרת קרדיט</div>
                        <div className="font-display text-forest">₪{Number(c.creditBalance ?? 0).toFixed(0)}</div>
                      </div>
                      <div className="rounded-xl bg-cream/60 px-3 py-1.5">
                        <div className="text-[11px] text-muted-foreground">הצטרפות</div>
                        <div className="text-sm text-foreground">{new Date(c.created_at).toLocaleDateString("he-IL")}</div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 border-t border-primary/10 pt-3">
                    <Button
                      size="sm"
                      variant={isOpen && open!.view === "order" ? "default" : "outline"}
                      className="rounded-full gap-1.5 h-8"
                      onClick={() => setOpen(isOpen && open!.view === "order" ? null : { id: c.id, view: "order" })}
                    >
                      <Package className="h-3.5 w-3.5" /> הזמנות ({orders.length})
                    </Button>
                    <Button
                      size="sm"
                      variant={isOpen && open!.view === "booking" ? "default" : "outline"}
                      className="rounded-full gap-1.5 h-8"
                      onClick={() => setOpen(isOpen && open!.view === "booking" ? null : { id: c.id, view: "booking" })}
                    >
                      <Camera className="h-3.5 w-3.5" /> סטודיו ({bookings.length})
                    </Button>
                    <Button
                      size="sm"
                      variant={isOpen && open!.view === "edit" ? "default" : "outline"}
                      className="rounded-full gap-1.5 h-8"
                      onClick={() => setOpen(isOpen && open!.view === "edit" ? null : { id: c.id, view: "edit" })}
                    >
                      <Pencil className="h-3.5 w-3.5" /> עריכה
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-full gap-1.5 h-8"
                      disabled={startingWorkflowFor === c.id}
                      onClick={() => openPhotoWorkflow(c)}
                      title={
                        c.photoWorkflows?.length
                          ? "פתיחת תהליך התמונות הקיים"
                          : "התחלת תהליך מסירת תמונות ללקוחה הזו, גם בלי הזמנת צילום"
                      }
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      {c.photoWorkflows?.length ? `תמונות (${c.photoWorkflows.length})` : "התחלת תהליך תמונות"}
                    </Button>
                  </div>

                  {isOpen && (
                    <div className="mt-3 rounded-2xl bg-cream/40 p-3 sm:p-4">
                      {open!.view === "edit" ? (
                        <ClientEditor client={c} email={emails[c.id] ?? ""} onSaved={() => clients.refetch()} />
                      ) : list.length === 0 ? (
                        <div className="text-muted-foreground text-sm">
                          {open!.view === "order" ? "אין הזמנות אביזרים" : "אין השכרות סטודיו"}
                        </div>
                      ) : (
                        <ul className="space-y-2">
                          {list.map((r: any) => (
                            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card px-3 py-2">
                              <div className="flex flex-wrap items-center gap-2">
                                {open!.view === "order" ? <Package className="h-4 w-4 text-blush-deep" /> : <Camera className="h-4 w-4 text-forest" />}
                                <span>
                                  {(r.session_date ?? r.scheduled_date)
                                    ? new Date(r.session_date ?? r.scheduled_date).toLocaleDateString("he-IL")
                                    : new Date(r.created_at).toLocaleDateString("he-IL")}
                                </span>
                                {r.start_time && <span className="text-xs text-muted-foreground" dir="ltr">{r.start_time}–{r.end_time}</span>}
                                {r.package && <span className="text-xs text-muted-foreground">{r.package}</span>}
                              </div>
                              <div className="flex items-center gap-3">
                                <Badge variant="secondary" className="text-[10px]">{r.status}</Badge>
                                {Number(r.cashback_awarded ?? 0) > 0 && (
                                  <span className="text-[10px] text-forest flex items-center gap-1" title="קרדיט קאשבק שנצבר מההזמנה הזו">
                                    <Gift className="h-3 w-3" /> +₪{Number(r.cashback_awarded).toFixed(0)}
                                  </span>
                                )}
                                <span className="font-display text-peach-deep">₪{Number(r.total ?? r.price ?? 0).toFixed(0)}</span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </AdminCard>
    </div>
  );
}

/** Admin editing of a client's details + password (email itself is immutable). */
function ClientEditor({ client, email, onSaved }: { client: any; email: string; onSaved: () => void }) {
  const [f, setF] = useState({
    full_name: client.full_name ?? "",
    phone: client.phone ?? "",
    address: client.address ?? "",
    city: client.city ?? "",
    discount_code: client.discount_code ?? "",
    notes: client.notes ?? "",
  });
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const saveProfile = useServerFn(updateClientProfile);
  const savePassword = useServerFn(setClientPassword);
  const saveLoyalty = useServerFn(setCustomerLoyalty);
  const grantCredit = useServerFn(grantManualCredit);

  const loyalty = useQuery({
    queryKey: ["admin-client-loyalty", client.id],
    queryFn: async () => {
      const { data } = await supabase.from("customer_loyalty").select("*").eq("user_id", client.id).maybeSingle();
      return data;
    },
  });

  // retouch_allowed_clients is keyed by email (not user_id) so the admin
  // can also grant access to someone with no site account yet — see the
  // "לקוחות מורשות" section on /admin/retouch-presets. This toggle is just
  // a shortcut for clients who already have a known email here. New table
  // — cast until the generated Database type (types.ts) picks it up.
  const normalizedEmail = email.trim().toLowerCase();
  const retouchAccess = useQuery({
    queryKey: ["admin-client-retouch-access", normalizedEmail],
    enabled: !!normalizedEmail,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("retouch_allowed_clients")
        .select("email")
        .eq("email", normalizedEmail)
        .maybeSingle();
      return !!data;
    },
  });
  const saveBlocked = useServerFn(setCustomerBlocked);
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockNote, setBlockNote] = useState("");
  const toggleBlocked = async (blocked: boolean) => {
    setBlockBusy(true);
    try {
      await saveBlocked({ data: { user_id: client.id, blocked, note: blocked ? blockNote || null : null } });
      toast.success(blocked ? "הלקוחה נחסמה — תראה רק הודעת תקלה" : "החסימה הוסרה");
      loyalty.refetch();
    } catch (e) {
      toast.error(heError(e, "עדכון החסימה נכשל"));
    } finally {
      setBlockBusy(false);
    }
  };
  const [retouchBusy, setRetouchBusy] = useState(false);
  const toggleRetouchAccess = async (enabled: boolean) => {
    if (!normalizedEmail) return toast.error("ללקוחה הזו אין אימייל רשום");
    setRetouchBusy(true);
    try {
      const { error } = enabled
        ? await (supabase as any).from("retouch_allowed_clients").insert({ email: normalizedEmail })
        : await (supabase as any).from("retouch_allowed_clients").delete().eq("email", normalizedEmail);
      if (error) throw error;
      retouchAccess.refetch();
    } catch (e) {
      toast.error(heError(e, "עדכון הגישה נכשל"));
    } finally {
      setRetouchBusy(false);
    }
  };
  const [lf, setLf] = useState({ cashback_percent: "0", cashback_expires_at: "", custom_hourly_rate: "", can_book_recurring: false, fixed_discount_percent: "0" });
  const [manualAmount, setManualAmount] = useState("");
  const [grantBusy, setGrantBusy] = useState(false);
  useEffect(() => {
    if (loyalty.data) {
      setLf({
        cashback_percent: String(loyalty.data.cashback_percent ?? 0),
        cashback_expires_at: loyalty.data.cashback_expires_at ? String(loyalty.data.cashback_expires_at).slice(0, 10) : "",
        custom_hourly_rate: (loyalty.data as any).custom_hourly_rate ? String((loyalty.data as any).custom_hourly_rate) : "",
        can_book_recurring: !!(loyalty.data as any).can_book_recurring,
        fixed_discount_percent: String((loyalty.data as any).fixed_discount_percent ?? 0),
      });
    }
  }, [loyalty.data]);

  const submit = async () => {
    setBusy(true);
    try {
      await saveProfile({ data: { user_id: client.id, ...f } });
      await saveLoyalty({
        data: {
          user_id: client.id,
          cashback_percent: Math.max(0, Math.min(100, Math.floor(Number(lf.cashback_percent) || 0))),
          cashback_expires_at: lf.cashback_expires_at || null,
          custom_hourly_rate: lf.custom_hourly_rate.trim() ? Math.max(0, Number(lf.custom_hourly_rate)) : null,
          can_book_recurring: lf.can_book_recurring,
          fixed_discount_percent: Math.max(0, Math.min(100, Math.floor(Number(lf.fixed_discount_percent) || 0))),
        },
      });
      if (pw.trim()) {
        await savePassword({ data: { user_id: client.id, password: pw.trim().length >= 6 ? pw.trim() : pw.trim() + ".Sb1" } });
        setPw("");
      }
      toast.success("פרטי הלקוח עודכנו");
      loyalty.refetch();
      onSaved();
    } catch (e) {
      toast.error(heError(e, "העדכון נכשל"));
    } finally {
      setBusy(false);
    }
  };

  /** Immediate credit adjustment — independent of the profile/cashback-% form above, applied instantly on click (not on "שמירת שינויים"). */
  const handleGrant = async (sign: 1 | -1) => {
    const amount = Math.abs(Number(manualAmount));
    if (!amount) return toast.error("להזין סכום");
    setGrantBusy(true);
    try {
      const res = await grantCredit({ data: { user_id: client.id, amount: sign * amount } });
      toast.success(sign === 1 ? `נוספו ₪${amount} ליתרה` : `נוכו ₪${amount} מהיתרה`);
      setManualAmount("");
      loyalty.refetch();
    } catch (e) {
      toast.error(heError(e, "הפעולה נכשלה"));
    } finally {
      setGrantBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-primary/10 bg-card p-4 space-y-3">
        <div className="flex items-center gap-1.5 text-sm font-medium text-forest">
          <UserRound className="h-4 w-4" /> פרטים אישיים
        </div>
        <div className="text-xs text-muted-foreground break-all">אימייל (לא ניתן לשינוי): <span dir="ltr">{email || "—"}</span></div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="space-y-1"><Label className="text-xs text-muted-foreground">שם מלא</Label><Input placeholder="שם מלא" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
          <div className="space-y-1"><Label className="text-xs text-muted-foreground">טלפון</Label><Input placeholder="טלפון" dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
          <div className="space-y-1"><Label className="text-xs text-muted-foreground">כתובת</Label><Input placeholder="כתובת" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
          <div className="space-y-1"><Label className="text-xs text-muted-foreground">עיר</Label><Input placeholder="עיר" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></div>
          <div className="space-y-1"><Label className="text-xs text-muted-foreground">קוד הנחה</Label><Input placeholder="קוד הנחה" dir="ltr" value={f.discount_code} onChange={(e) => setF({ ...f, discount_code: e.target.value })} /></div>
          <div className="space-y-1"><Label className="text-xs text-muted-foreground">הערות</Label><Input placeholder="הערות" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
          <div className="space-y-1"><Label className="text-xs text-muted-foreground">סיסמה חדשה / קוד סודי</Label><Input placeholder="סיסמה חדשה / קוד סודי" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        </div>
      </div>

      <div className="rounded-2xl border border-primary/10 bg-card p-4 space-y-2">
        <div className="flex items-center gap-1.5 text-sm font-medium text-forest">
          <Tag className="h-4 w-4" /> תעריף אישי לשעת סטודיו
        </div>
        <p className="text-xs text-muted-foreground">
          אם מוגדר, מחליף לגמרי את מחירון השעות הרגיל (וגם את מבצע ניו-בורן 3 שעות) בכל שריון סטודיו שהלקוחה הזו תעשה — כולל בסדרות שבועיות חוזרות. השאירי ריק לחזרה למחירון הרגיל.
        </p>
        <div className="max-w-[200px]">
          <Label className="text-xs text-muted-foreground">תעריף (₪ לשעה)</Label>
          <Input
            type="number"
            min={0}
            dir="ltr"
            placeholder="ריק = מחירון רגיל"
            value={lf.custom_hourly_rate}
            onChange={(e) => setLf({ ...lf, custom_hourly_rate: e.target.value })}
          />
        </div>
        <div className="pt-2 border-t border-border flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium">מאושרת לסדרה שבועית חוזרת</div>
            <div className="text-[11px] text-muted-foreground">רק לקוחות מאושרות יכולות לקבוע סדרת שריונים שבועית (עד 3 חודשים קדימה) ב-/booking.</div>
          </div>
          <Switch checked={lf.can_book_recurring} onCheckedChange={(v) => setLf({ ...lf, can_book_recurring: v })} />
        </div>
      </div>

      <div className="rounded-2xl border border-primary/10 bg-card p-4 space-y-2">
        <div className="flex items-center gap-1.5 text-sm font-medium text-forest">
          <Ticket className="h-4 w-4" /> הנחה קבועה (קופון קבוע)
        </div>
        <p className="text-xs text-muted-foreground">
          אחוז הנחה שחל אוטומטית על כל שריון סטודיו/הזמנת אביזרים של הלקוחה הזו — בלי שהיא צריכה להזין שום קוד.
          לא חל על מבצע ניו-בורן 3 שעות, על מנוי/כרטיסייה, ולא משולב עם קוד קופון שהיא מזינה בעצמה (אם הזינה קוד, הוא גובר). השאירי 0 לביטול.
        </p>
        <div className="max-w-[200px]">
          <Label className="text-xs text-muted-foreground">הנחה (%)</Label>
          <Input
            type="number"
            min={0}
            max={100}
            dir="ltr"
            value={lf.fixed_discount_percent}
            onChange={(e) => setLf({ ...lf, fixed_discount_percent: e.target.value })}
          />
        </div>
      </div>

      <div className="rounded-2xl border border-primary/10 bg-card p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <Wand2 className="h-4 w-4 text-forest shrink-0" />
          <div>
            <div className="text-xs font-medium">גישה לעיבוד תמונות AI</div>
            <div className="text-[11px] text-muted-foreground">מאפשר ללקוחה להשתמש בעמוד /photo-retouch (עריכת תמונות אוטומטית לפני/אחרי).</div>
          </div>
        </div>
        <Switch
          checked={!!retouchAccess.data}
          disabled={!normalizedEmail || retouchAccess.isLoading || retouchBusy}
          onCheckedChange={toggleRetouchAccess}
        />
      </div>

      <div className={`rounded-2xl p-4 space-y-2 ${(loyalty.data as any)?.blocked ? "bg-red-50 border border-red-300" : "border border-primary/10 bg-card"}`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-medium"><Ban className="h-4 w-4 shrink-0" /> חסימת לקוחה (אביזרים + סטודיו)</div>
            <div className="text-[11px] text-muted-foreground">לקוחה חסומה לא יכולה להזמין אביזרים או סטודיו (גם דרך הבוט והטלפון, וגם מחשבון נוסף עם אותו טלפון) ורואה רק "יש תקלה כרגע".</div>
          </div>
          <Switch checked={!!(loyalty.data as any)?.blocked} disabled={blockBusy || loyalty.isLoading} onCheckedChange={toggleBlocked} />
        </div>
        {!(loyalty.data as any)?.blocked ? (
          <Input placeholder="הערה פנימית (למשל: לא החזירה אביזרים)" value={blockNote} onChange={(e) => setBlockNote(e.target.value)} />
        ) : (
          <div className="text-xs text-red-700">חסומה{(loyalty.data as any)?.blocked_note ? ` — ${(loyalty.data as any).blocked_note}` : ""}</div>
        )}
      </div>

      <div className="rounded-2xl border border-primary/10 bg-card p-4 space-y-2">
        <div className="flex items-center gap-1.5 text-sm font-medium text-forest">
          <Gift className="h-4 w-4" /> צבירת קרדיט (Cashback)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label className="text-xs text-muted-foreground">אחוז צבירה (%)</Label>
            <Input
              type="number"
              min={0}
              max={100}
              dir="ltr"
              value={lf.cashback_percent}
              onChange={(e) => setLf({ ...lf, cashback_percent: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">תוקף הצבירה (ריק = ללא הגבלה)</Label>
            <Input
              type="date"
              value={lf.cashback_expires_at}
              onChange={(e) => setLf({ ...lf, cashback_expires_at: e.target.value })}
            />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground">יתרת קרדיט נוכחית</Label>
            <div className="h-10 flex items-center font-display text-lg text-peach-deep">
              ₪{Number(loyalty.data?.credit_balance ?? 0).toFixed(0)}
            </div>
            <div className="text-[11px] text-muted-foreground flex flex-wrap gap-x-3 -mt-1">
              <span>מ-Cashback: ₪{Number(loyalty.data?.cashback_credit_balance ?? 0).toFixed(0)}</span>
              <span>ידני: ₪{Number(loyalty.data?.manual_credit_balance ?? 0).toFixed(0)}</span>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-border">
          <Label className="text-xs text-muted-foreground">הענקת קרדיט ידנית (מיידי, לא תלוי תשלום)</Label>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <Input
              type="number"
              min={0}
              dir="ltr"
              placeholder="₪ סכום"
              value={manualAmount}
              onChange={(e) => setManualAmount(e.target.value)}
              className="max-w-[140px]"
            />
            <Button type="button" size="sm" variant="secondary" disabled={grantBusy} onClick={() => handleGrant(1)}>
              {grantBusy ? "מבצע…" : "+ הוספה"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={grantBusy} onClick={() => handleGrant(-1)}>
              − ניכוי
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            פועל מיד עם הלחיצה, בנפרד מ"שמירת שינויים" למעלה. לא קשור לאחוז ה-Cashback.
          </p>
        </div>
      </div>

      <Button onClick={submit} disabled={busy} className="rounded-full px-6">{busy ? "שומר…" : "שמירת שינויים"}</Button>
    </div>
  );
}
