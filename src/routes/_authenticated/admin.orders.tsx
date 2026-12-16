import { FamilyRoomBadge } from "@/components/admin/FamilyRoomBadge";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import {
  adminDeleteRecord,
  adminSetStatus,
  adminMarkDepositPaid,
  adminPartialCancelOrderItem,
  adminUpdateBookingHours,
  adminUpdateOrderDates,
  adminAddOrderItem,
  PHOTO_WORKFLOW_LINKED_PREFIX,
} from "@/lib/admin-orders.functions";
import { heError } from "@/lib/he-errors";
import { EditRequestsPanel } from "@/components/EditRequestsPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { useState } from "react";
import { ChevronDown, ChevronUp, Camera, Package, RefreshCw, Trash2, Clock3, CalendarCog, PackagePlus, ClipboardList, Hourglass, AlertTriangle, Inbox } from "lucide-react";
import { AdminPageHeader, StatTile, EmptyState, AdminChips } from "@/components/admin/AdminUI";

export const Route = createFileRoute("/_authenticated/admin/orders")({
  component: OrdersAdmin,
});

const ORDER_STATUS = [
  { v: "pending", l: "ממתין לאישור" },
  { v: "confirmed", l: "אושר" },
  { v: "active", l: "בהשכרה" },
  { v: "returned", l: "הוחזר" },
  { v: "cancelled", l: "בוטל" },
];

const BOOKING_STATUS = [
  { v: "pending", l: "ממתין לאישור" },
  { v: "confirmed", l: "אושר" },
  { v: "completed", l: "התקיים" },
  { v: "cancelled", l: "בוטל" },
];

type Row = {
  id: string;
  kind: "order" | "booking";
  created_at: string;
  name: string;
  phone: string;
  date: string | null;
  time?: string | null;
  total: number;
  status: string;
  raw: any;
};

function OrdersAdmin() {
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tab, setTab] = useState<"all" | "booking" | "order">("all");
  // Partial-cancel of a single props order_items line — how many units of
  // that line to cancel, keyed by order_item id (defaults to 1 per row).
  const [cancelQty, setCancelQty] = useState<Record<string, number>>({});
  const [cancellingItemId, setCancellingItemId] = useState<string | null>(null);
  // Inline "שינוי שעות" editor for a studio booking — keyed by booking id.
  const [editingHoursId, setEditingHoursId] = useState<string | null>(null);
  const [hoursForm, setHoursForm] = useState({ start_time: "", end_time: "" });
  const [savingHours, setSavingHours] = useState(false);
  // Inline "שינוי תאריכים ושעות" editor for a props order — keyed by order id.
  const [editingDatesId, setEditingDatesId] = useState<string | null>(null);
  const [datesForm, setDatesForm] = useState({ session_date: "", return_date: "", start_time: "", end_time: "" });
  const [savingDates, setSavingDates] = useState(false);
  // Inline "הוספת אביזר" form for a props order — keyed by order id.
  const [addingItemId, setAddingItemId] = useState<string | null>(null);
  const [addItemForm, setAddItemForm] = useState({ sku: "", quantity: 1 });
  const [savingAddItem, setSavingAddItem] = useState(false);

  const q = useQuery({
    queryKey: ["admin-all-orders"],
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<Row[]> => {
      const [ordersRes, bookingsRes, profilesRes, itemsRes] = await Promise.all([
        supabase
          .from("orders")
          .select("*, order_items(*, items(image_url))")
          .order("created_at", { ascending: false }),
        supabase
          .from("bookings")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("profiles").select("id, full_name, phone"),
        // Used to resolve bookings.reserved_items (a bare SKU string array)
        // to a name + thumbnail, same as order_items gets via the nested
        // select above — so a reserved prop is recognizable without having
        // to look up its SKU in the catalog.
        supabase.from("items").select("sku, name, image_url"),
      ]);
      if (ordersRes.error) throw ordersRes.error;
      if (bookingsRes.error) throw bookingsRes.error;

      const byUser = new Map<string, any>((profilesRes.data ?? []).map((p: any) => [p.id, p]));
      const itemsBySku = new Map<string, { name: string; image_url: string | null }>(
        (itemsRes.data ?? []).map((it: any) => [it.sku, { name: it.name, image_url: it.image_url }]),
      );


      const orders: Row[] = (ordersRes.data ?? []).map((o: any) => ({
        id: o.id,
        kind: "order",
        created_at: o.created_at,
        name: o.contact_name || byUser.get(o.user_id)?.full_name || "—",
        phone: o.contact_phone || byUser.get(o.user_id)?.phone || "—",
        date: o.session_date ?? o.scheduled_date ?? null,
        total: Number(o.total ?? 0),
        status: o.status,
        raw: o,
      }));
      const bookings: Row[] = (bookingsRes.data ?? []).map((b: any) => ({
        id: b.id,
        kind: "booking",
        created_at: b.created_at,
        name: b.contact_name || byUser.get(b.user_id)?.full_name || "—",
        phone: b.contact_phone || byUser.get(b.user_id)?.phone || "—",
        date: b.session_date,
        time: b.start_time ? `${b.start_time}–${b.end_time}` : null,
        total: Number(b.price ?? 0),
        status: b.status,
        raw: {
          ...b,
          reserved_item_details: (Array.isArray(b.reserved_items) ? b.reserved_items : []).map((sku: string) => ({
            sku,
            ...(itemsBySku.get(sku) ?? { name: sku, image_url: null }),
          })),
        },
      }));
      return [...bookings, ...orders].sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
  });

  const rows = (q.data ?? []).filter((r) => tab === "all" || r.kind === tab);
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });

  const doSetStatus = useServerFn(adminSetStatus);
  const setStatus = async (row: Row, status: string) => {
    try {
      await doSetStatus({ data: { kind: row.kind, id: row.id, status } });
      toast.success("סטטוס עודכן");
      qc.invalidateQueries({ queryKey: ["admin-all-orders"] });
      qc.invalidateQueries({ queryKey: ["calendar-entries"] });
    } catch (e) {
      toast.error(heError(e, "עדכון הסטטוס נכשל"));
    }
  };

  const doMarkPaid = useServerFn(adminMarkDepositPaid);
  const markPaid = async (row: Row) => {
    if (!confirm(`לסמן את ${row.kind === "booking" ? "השריון" : "ההזמנה"} של ${row.name} כשולם?`)) return;
    try {
      await doMarkPaid({ data: { kind: row.kind, id: row.id } });
      toast.success("סומן כשולם");
      qc.invalidateQueries({ queryKey: ["admin-all-orders"] });
    } catch (e) {
      toast.error(heError(e, "הסימון נכשל"));
    }
  };

  // Studio bookings that overlap another live booking on the same day (double booking warning).
  const overlapIds = (() => {
    const live = (q.data ?? []).filter((r) => r.kind === "booking" && r.status !== "cancelled" && r.date && r.raw?.start_time && r.raw?.end_time);
    const ids = new Set<string>();
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j];
        if (a.date !== b.date) continue;
        if (String(a.raw.start_time) < String(b.raw.end_time) && String(b.raw.start_time) < String(a.raw.end_time)) {
          ids.add(a.id);
          ids.add(b.id);
        }
      }
    }
    return ids;
  })();

  const doDelete = useServerFn(adminDeleteRecord);
  const deleteRow = async (row: Row, force = false) => {
    if (!force && !confirm(`למחוק לצמיתות את ${row.kind === "booking" ? "השריון" : "ההזמנה"} של ${row.name}?`)) return;
    try {
      await doDelete({ data: { kind: row.kind, id: row.id, force } });
      toast.success("נמחק");
      qc.invalidateQueries({ queryKey: ["admin-all-orders"] });
    } catch (e: any) {
      const message = e?.message ?? "";
      if (message.includes(PHOTO_WORKFLOW_LINKED_PREFIX)) {
        const detail = message.slice(message.indexOf(PHOTO_WORKFLOW_LINKED_PREFIX) + PHOTO_WORKFLOW_LINKED_PREFIX.length);
        if (confirm(`${detail}\n\nלמחוק בכל זאת, כולל כל התמונות? זה לא ניתן לביטול.`)) {
          deleteRow(row, true);
        }
        return;
      }
      toast.error(heError(e, "המחיקה נכשלה"));
    }
  };

  const doPartialCancel = useServerFn(adminPartialCancelOrderItem);
  const partialCancelItem = async (orderItemId: string, maxQty: number) => {
    const qty = Math.min(Math.max(1, cancelQty[orderItemId] ?? 1), maxQty);
    if (!confirm(`לבטל ${qty} מתוך ${maxQty} יחידות מפריט זה?`)) return;
    setCancellingItemId(orderItemId);
    try {
      const res = await doPartialCancel({ data: { order_item_id: orderItemId, cancel_quantity: qty } });
      toast.success(`בוטלו ${qty} יחידות · הוחזרו ₪${res.refundAmount} · סה״כ חדש להזמנה: ₪${res.newTotal}`);
      qc.invalidateQueries({ queryKey: ["admin-all-orders"] });
    } catch (e) {
      toast.error(heError(e, "הביטול החלקי נכשל"));
    } finally {
      setCancellingItemId(null);
    }
  };

  const doUpdateHours = useServerFn(adminUpdateBookingHours);
  const startEditHours = (row: Row) => {
    setEditingHoursId(row.id);
    setHoursForm({ start_time: row.raw.start_time ?? "", end_time: row.raw.end_time ?? "" });
  };
  const saveHours = async (bookingId: string) => {
    setSavingHours(true);
    try {
      await doUpdateHours({ data: { id: bookingId, start_time: hoursForm.start_time, end_time: hoursForm.end_time } });
      toast.success("השעות עודכנו");
      setEditingHoursId(null);
      qc.invalidateQueries({ queryKey: ["admin-all-orders"] });
      qc.invalidateQueries({ queryKey: ["calendar-entries"] });
    } catch (e) {
      toast.error(heError(e, "עדכון השעות נכשל"));
    } finally {
      setSavingHours(false);
    }
  };

  const doUpdateOrderDates = useServerFn(adminUpdateOrderDates);
  const startEditDates = (row: Row) => {
    setEditingDatesId(row.id);
    const pickup = row.raw.pickup_at ? String(row.raw.pickup_at).slice(11, 16) : "09:00";
    const ret = row.raw.return_at ? String(row.raw.return_at).slice(11, 16) : "18:00";
    setDatesForm({
      session_date: row.raw.session_date ?? "",
      return_date: row.raw.return_date ?? row.raw.session_date ?? "",
      start_time: pickup,
      end_time: ret,
    });
  };
  const saveDates = async (orderId: string) => {
    setSavingDates(true);
    try {
      await doUpdateOrderDates({ data: { id: orderId, ...datesForm } });
      toast.success("התאריכים והשעות עודכנו");
      setEditingDatesId(null);
      qc.invalidateQueries({ queryKey: ["admin-all-orders"] });
      qc.invalidateQueries({ queryKey: ["calendar-entries"] });
    } catch (e) {
      toast.error(heError(e, "עדכון התאריכים נכשל"));
    } finally {
      setSavingDates(false);
    }
  };

  const doAddOrderItem = useServerFn(adminAddOrderItem);
  const saveAddItem = async (orderId: string) => {
    const sku = addItemForm.sku.trim();
    if (!sku) return toast.error("יש להזין SKU");
    setSavingAddItem(true);
    try {
      const res = await doAddOrderItem({ data: { order_id: orderId, sku, quantity: addItemForm.quantity } });
      toast.success(`הפריט נוסף · +₪${res.addedTotal} · סה״כ חדש: ₪${res.newTotal}`);
      setAddingItemId(null);
      setAddItemForm({ sku: "", quantity: 1 });
      qc.invalidateQueries({ queryKey: ["admin-all-orders"] });
    } catch (e) {
      toast.error(heError(e, "הוספת הפריט נכשלה"));
    } finally {
      setSavingAddItem(false);
    }
  };

  const tabs = [
    { v: "all" as const, l: "הכל", icon: null },
    { v: "booking" as const, l: "השכרות סטודיו", icon: Camera },
    { v: "order" as const, l: "הזמנות אביזרים", icon: Package },
  ];

  const liveRows = (q.data ?? []).filter((r) => r.status !== "cancelled");
  const pendingCount = liveRows.filter((r) => r.status === "pending").length;
  const bookingCount = liveRows.filter((r) => r.kind === "booking").length;
  const orderCount = liveRows.filter((r) => r.kind === "order").length;

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="הזמנות"
        icon={ClipboardList}
        description="כל השכרות הסטודיו והזמנות האביזרים: סטטוס, תשלום ופרטים במקום אחד."
        actions={
          <Button variant="outline" size="sm" className="rounded-full gap-2" onClick={() => q.refetch()}>
            <RefreshCw className={`h-3.5 w-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> רענון
          </Button>
        }
      />

      <EditRequestsPanel />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="ממתינות לאישור" value={pendingCount} icon={Hourglass} tone={pendingCount > 0 ? "warn" : "default"} />
        <StatTile label="השכרות סטודיו" value={bookingCount} icon={Camera} tone="good" />
        <StatTile label="הזמנות אביזרים" value={orderCount} icon={Package} />
        <StatTile label="חפיפות בשעות" value={overlapIds.size} icon={AlertTriangle} tone={overlapIds.size > 0 ? "bad" : "default"} />
      </div>

      <AdminChips
        items={tabs.map((t) => ({
          key: t.v,
          label: (
            <span className="inline-flex items-center gap-1.5">
              {t.icon && <t.icon className="h-3.5 w-3.5" />} {t.l}
            </span>
          ),
          count: (q.data ?? []).filter((r) => t.v === "all" || r.kind === t.v).length,
        }))}
        value={tab}
        onChange={setTab}
      />

      {/* Compact 6-column layout so every field fits the screen without a horizontal scrollbar
          (type + created date share a cell, phone sits under the name, status + action share a cell). */}
      {rows.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="אין הזמנות עדיין."
          text="הזמנות חדשות של אביזרים ושריונים של הסטודיו יופיעו כאן אוטומטית."
        />
      ) : (
      <div className="overflow-x-auto rounded-3xl border border-primary/10 bg-card shadow-sm">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-cream/60 text-right text-xs text-muted-foreground">
            <tr>
              <th className="p-3 w-10" />
              <th className="p-3 font-medium">סוג / נוצר</th>
              <th className="p-3 font-medium">לקוח / טלפון</th>
              <th className="p-3 font-medium">תאריך צילום</th>
              <th className="p-3 font-medium">סה״כ</th>
              <th className="p-3 font-medium">סטטוס</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const o = r.raw;
              const statusList = r.kind === "order" ? ORDER_STATUS : BOOKING_STATUS;
              const key = `${r.kind}-${r.id}`;
              return (
                <>
                  <tr key={key} className={`border-t border-border ${r.date && r.date < todayKey ? "bg-rose-50/70" : ""}`}>
                    <td className="p-2">
                      <Button size="icon" variant="ghost" onClick={() => setExpanded(expanded === key ? null : key)}>
                        {expanded === key ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </Button>
                    </td>
                    <td className="p-3 align-top">
                      <Badge variant="secondary" className="gap-1 text-[11px]">
                        {r.kind === "booking" ? <Camera className="h-3 w-3" /> : <Package className="h-3 w-3" />}
                        {r.kind === "booking" ? "סטודיו" : "אביזרים"}
                      </Badge>
                      <span className="block text-[11px] text-muted-foreground mt-1">נוצר {new Date(r.created_at).toLocaleDateString("he-IL")}</span>
                    </td>
                    <td className="p-3 align-top font-medium">
                      {r.name}
                      <span className="block text-xs font-normal text-muted-foreground" dir="ltr" style={{ textAlign: "right" }}>{r.phone}</span>
                      {r.status !== "cancelled" && r.date && r.date < todayKey && (r.raw?.deposit_status === "pending" || r.raw?.deposit_status === "cash_pending" || r.status === "pending") && (
                        <span className="block text-[11px] font-normal text-muted-foreground">⏳ עבר התאריך — עדיין לא סומן כשולם/הושלם</span>
                      )}
                      {overlapIds.has(r.id) && (
                        <span className="block text-[11px] font-normal text-red-600">⚠ חופפת בשעות להזמנה נוספת באותו יום</span>
                      )}
                    </td>
                    <td className="p-3 align-top">
                      {r.date ? new Date(r.date).toLocaleDateString("he-IL") : "—"}
                      {r.time && <span className="text-muted-foreground text-xs block" dir="ltr" style={{ textAlign: "right" }}>{r.time}</span>}
                      {r.kind === "booking" && (
                        <FamilyRoomBadge
                          variant="line"
                          block
                          className="mt-1"
                          subject={{
                            eventId: r.raw?.google_event_id,
                            date: r.raw?.session_date ?? r.date,
                            start: r.raw?.start_time,
                            end: r.raw?.end_time,
                            name: r.raw?.contact_name,
                            cancelled: r.status === "cancelled",
                            legacy: r.raw,
                          }}
                        />
                      )}
                    </td>
                    <td className="p-3 align-top font-display text-peach-deep whitespace-nowrap">₪{r.total.toFixed(0)}</td>
                    <td className="p-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Select value={r.status} onValueChange={(v) => setStatus(r, v)}>
                          <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {statusList.map((s) => <SelectItem key={s.v} value={s.v}>{s.l}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        {r.status !== "cancelled" && ["pending", "cash_pending", "submitted"].includes(String(r.raw?.deposit_status)) && (
                          <Button size="sm" variant="outline" className="rounded-full h-8 text-xs whitespace-nowrap" onClick={() => markPaid(r)}>
                            שולם
                          </Button>
                        )}
                        {r.kind === "booking" && r.status !== "cancelled" && (
                          <Button asChild size="sm" variant="outline" className="rounded-full h-8 text-xs whitespace-nowrap">
                            <Link to="/studio-rental" search={{ editBooking: r.id }}>✏️ עריכת הסכם</Link>
                          </Button>
                        )}
                        {r.status === "cancelled" && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                            onClick={() => deleteRow(r)}
                            aria-label="מחיקה"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {expanded === key && (
                    <tr className="bg-cream/40">
                      <td colSpan={6} className="p-3 sm:p-4">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          <div className="min-w-0 rounded-2xl border border-primary/10 bg-card p-4">
                            <div className="mb-3 text-[11px] font-medium tracking-wide text-forest/80">פריטים</div>
                            <ul className="text-sm space-y-1.5">
                              {r.kind === "order"
                                ? (o.order_items ?? []).map((oi: any) => (
                                    <li key={oi.id} className="flex items-center justify-between gap-2 flex-wrap">
                                      <span className="flex items-center gap-2 min-w-0">
                                        {oi.items?.image_url ? (
                                          <img src={oi.items.image_url} alt="" className="h-8 w-8 rounded-md object-cover shrink-0" />
                                        ) : (
                                          <span className="h-8 w-8 rounded-md bg-cream shrink-0" />
                                        )}
                                        <span className="truncate">{oi.item_name} <span className="text-muted-foreground">({oi.item_sku})</span> × {oi.quantity}</span>
                                      </span>
                                      <span className="flex items-center gap-2 shrink-0">
                                        <span>₪{(oi.price * oi.quantity).toFixed(0)}</span>
                                        {r.status !== "cancelled" && (
                                          <>
                                            <Input
                                              type="number"
                                              min={1}
                                              max={oi.quantity}
                                              value={cancelQty[oi.id] ?? 1}
                                              onChange={(e) =>
                                                setCancelQty({ ...cancelQty, [oi.id]: Number(e.target.value) })
                                              }
                                              className="h-7 w-14 px-2 text-xs"
                                            />
                                            <Button
                                              size="sm"
                                              variant="outline"
                                              className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                                              disabled={cancellingItemId === oi.id}
                                              onClick={() => partialCancelItem(oi.id, oi.quantity)}
                                            >
                                              ביטול חלקי
                                            </Button>
                                          </>
                                        )}
                                      </span>
                                    </li>
                                  ))
                                : (o.reserved_item_details ?? []).map((ri: any, i: number) => (
                                    <li key={i} className="flex items-center gap-2">
                                      {ri.image_url ? (
                                        <img src={ri.image_url} alt="" className="h-8 w-8 rounded-md object-cover shrink-0" />
                                      ) : (
                                        <span className="h-8 w-8 rounded-md bg-cream shrink-0" />
                                      )}
                                      <span>{ri.name} <span className="text-muted-foreground">({ri.sku})</span></span>
                                    </li>
                                  ))}
                              {((r.kind === "order" && !(o.order_items ?? []).length) ||
                                (r.kind === "booking" && !(Array.isArray(o.reserved_items) ? o.reserved_items : []).length)) && (
                                <li className="text-muted-foreground">אין אביזרים משוריינים</li>
                              )}
                            </ul>
                            {r.kind === "order" && r.status !== "cancelled" && (
                              addingItemId === r.id ? (
                                <div className="flex items-center gap-2 flex-wrap mt-2">
                                  <Input
                                    placeholder="SKU"
                                    value={addItemForm.sku}
                                    onChange={(e) => setAddItemForm({ ...addItemForm, sku: e.target.value })}
                                    className="h-8 w-28"
                                  />
                                  <Input
                                    type="number"
                                    min={1}
                                    value={addItemForm.quantity}
                                    onChange={(e) => setAddItemForm({ ...addItemForm, quantity: Number(e.target.value) })}
                                    className="h-8 w-16"
                                  />
                                  <Button size="sm" disabled={savingAddItem} onClick={() => saveAddItem(r.id)}>
                                    הוספה
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={() => setAddingItemId(null)}>
                                    ביטול
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 gap-1 text-xs mt-2"
                                  onClick={() => {
                                    setAddingItemId(r.id);
                                    setAddItemForm({ sku: "", quantity: 1 });
                                  }}
                                >
                                  <PackagePlus className="h-3 w-3" /> הוספת אביזר
                                </Button>
                              )
                            )}
                          </div>
                          <div className="min-w-0 rounded-2xl border border-primary/10 bg-card p-4">
                            <div className="mb-3 text-[11px] font-medium tracking-wide text-forest/80">פרטים</div>
                            <div className="text-sm space-y-2">
                              {r.kind === "order" ? (
                                editingDatesId === r.id ? (
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <Input
                                      type="date"
                                      value={datesForm.session_date}
                                      onChange={(e) => setDatesForm({ ...datesForm, session_date: e.target.value })}
                                      className="h-8 w-36"
                                    />
                                    <span>–</span>
                                    <Input
                                      type="date"
                                      value={datesForm.return_date}
                                      onChange={(e) => setDatesForm({ ...datesForm, return_date: e.target.value })}
                                      className="h-8 w-36"
                                    />
                                    <Input
                                      type="time"
                                      value={datesForm.start_time}
                                      onChange={(e) => setDatesForm({ ...datesForm, start_time: e.target.value })}
                                      className="h-8 w-28"
                                    />
                                    <span>–</span>
                                    <Input
                                      type="time"
                                      value={datesForm.end_time}
                                      onChange={(e) => setDatesForm({ ...datesForm, end_time: e.target.value })}
                                      className="h-8 w-28"
                                    />
                                    <Button size="sm" disabled={savingDates} onClick={() => saveDates(r.id)}>
                                      שמירה
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => setEditingDatesId(null)}>
                                      ביטול
                                    </Button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span>
                                      איסוף: {o.session_date ? new Date(o.session_date).toLocaleDateString("he-IL") : "—"}
                                      {" · "}
                                      החזרה: {o.return_date ? new Date(o.return_date).toLocaleDateString("he-IL") : "—"}
                                    </span>
                                    {r.status !== "cancelled" && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 px-2 gap-1 text-xs"
                                        onClick={() => startEditDates(r)}
                                      >
                                        <CalendarCog className="h-3 w-3" /> שינוי תאריכים ושעות
                                      </Button>
                                    )}
                                  </div>
                                )
                              ) : (
                                <>
                                  <div>חבילה: {o.package ?? "—"}</div>
                                  {editingHoursId === r.id ? (
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <Input
                                        type="time"
                                        value={hoursForm.start_time}
                                        onChange={(e) => setHoursForm({ ...hoursForm, start_time: e.target.value })}
                                        className="h-8 w-28"
                                      />
                                      <span>–</span>
                                      <Input
                                        type="time"
                                        value={hoursForm.end_time}
                                        onChange={(e) => setHoursForm({ ...hoursForm, end_time: e.target.value })}
                                        className="h-8 w-28"
                                      />
                                      <Button size="sm" disabled={savingHours} onClick={() => saveHours(r.id)}>
                                        שמירה
                                      </Button>
                                      <Button size="sm" variant="ghost" onClick={() => setEditingHoursId(null)}>
                                        ביטול
                                      </Button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2">
                                      <span>שעות: <span dir="ltr">{o.start_time}–{o.end_time}</span></span>
                                      {r.status !== "cancelled" && (
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-6 px-2 gap-1 text-xs"
                                          onClick={() => startEditHours(r)}
                                        >
                                          <Clock3 className="h-3 w-3" /> שינוי שעות
                                        </Button>
                                      )}
                                    </div>
                                  )}
                                </>
                              )}
                              <div>מקדמה: ₪{Number(o.deposit_amount ?? 0).toFixed(0)} ({o.deposit_status ?? "—"})</div>
                              {o.notes && <div>הערות: {o.notes}</div>}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
