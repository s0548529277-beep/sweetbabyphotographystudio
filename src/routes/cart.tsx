import { ColorHeart } from "@/components/Heart";
import { FlowProgress, flowStepsFor } from "@/components/FlowProgress";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ProductImage } from "@/components/ProductImage";
import { EmailDatalist } from "@/components/EmailDatalist";
import { useCart } from "@/lib/cart";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { Minus, Plus, Trash2, ShoppingBag, Tag, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { checkItemsAvailability, placeOrder } from "@/lib/orders.functions";
import { useProfilePrefill } from "@/hooks/use-profile";
import { heError } from "@/lib/he-errors";
import { MIN_PROPS_ORDER } from "@/lib/order-limits";
import { PROPS_LATEST_HANDOFF, PROPS_HANDOFF_NOTE, isWithinPropsHandoffHours } from "@/lib/props-hours";
import { BackButton, MissingList } from "@/components/FlowHelpers";


export const Route = createFileRoute("/cart")({
  component: Cart,
  head: () => ({ meta: [
    { title: "עגלת קניות | Sweetbaby" },
    { name: "description", content: "העגלה שלכם ב-Sweetbaby — סקירת אביזרי צילום נבחרים, הפעלת קוד קופון, בקשת מנוי ומעבר לתשלום מקדמה." },
    { property: "og:title", content: "עגלת קניות | Sweetbaby" },
    { property: "og:description", content: "העגלה שלכם ב-Sweetbaby — סקירת אביזרי צילום נבחרים, הפעלת קוד קופון, בקשת מנוי ומעבר לתשלום מקדמה." },
    { property: "og:url", content: "https://sweetbabyphoto.shop/cart" },
    { name: "robots", content: "noindex, follow" },
  ], links: [{ rel: "canonical", href: "https://sweetbabyphoto.shop/cart" }] }),
});

function Cart() {
  const { lines, remove, setQty, subtotal, count, coupon, applyCoupon, removeCoupon, discount, total, clear: clearCart } = useCart();
  const { user } = useAuth();
  const nav = useNavigate();
  const place = useServerFn(placeOrder);
  const profile = useProfilePrefill();
  const [quick, setQuick] = useState({ name: "", phone: "", agree: false });
  const [quickBusy, setQuickBusy] = useState(false);
  useEffect(() => {
    if (!profile.loaded) return;
    setQuick((q) => ({ ...q, name: q.name || profile.fullName, phone: q.phone || profile.phone }));
  }, [profile.loaded, profile.fullName, profile.phone]);
  const [couponInput, setCouponInput] = useState("");
  const [applying, setApplying] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);

  // Rental window chosen in the catalog (same localStorage key the catalog writes and checkout reads). She can change it here.
  type RentalWindow = { from: string; to: string; timeFrom: string; timeTo: string };
  const [win, setWin] = useState<RentalWindow | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("sb_rental_window");
      if (!raw) return;
      const w = JSON.parse(raw) as Partial<RentalWindow>;
      const _t=new Date();const todayIso=`${_t.getFullYear()}-${String(_t.getMonth()+1).padStart(2,"0")}-${String(_t.getDate()).padStart(2,"0")}`;
      if (w.from && w.from >= todayIso) setWin({ from: w.from, to: w.to || w.from, timeFrom: w.timeFrom || "09:00", timeTo: w.timeTo || "18:00" });
    } catch { /* ignore */ }
  }, []);
  const updateWin = (patch: Partial<RentalWindow>) => {
    setWin((prev) => {
      const next: RentalWindow = { from: "", to: "", timeFrom: "09:00", timeTo: "18:00", ...prev, ...patch };
      if (patch.from && (!next.to || next.to < next.from)) next.to = next.from;
      if (next.to && next.from && next.to < next.from) next.to = next.from;
      if (next.timeFrom > PROPS_LATEST_HANDOFF) next.timeFrom = PROPS_LATEST_HANDOFF;
      if (next.timeTo > PROPS_LATEST_HANDOFF) next.timeTo = PROPS_LATEST_HANDOFF;
      try { localStorage.setItem("sb_rental_window", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  // Live availability of the cart items for the chosen dates (same source as the catalog / checkout).
  const checkAvail = useServerFn(checkItemsAvailability);
  const [availability, setAvailability] = useState<Record<string, { available: number }> | null>(null);
  const skuKey = lines.map((l) => l.sku).join(",");
  useEffect(() => {
    if (!win?.from || !win.to || win.to < win.from || lines.length === 0) { setAvailability(null); return; }
    let cancelled = false;
    checkAvail({ data: { skus: lines.map((l) => l.sku), from: win.from, to: win.to } })
      .then((r) => { if (!cancelled) setAvailability(r); })
      .catch(() => { if (!cancelled) setAvailability(null); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win?.from, win?.to, skuKey]);
  const isTaken = (sku: string, qty: number) => availability != null && (availability[sku]?.available ?? 0) < qty;
  const anyTaken = lines.some((l) => isTaken(l.sku, l.quantity));
  const phoneDigits = quick.phone.replace(/[\s\-()]/g, "");
  const quickPhoneOk = /^(?:\+?972|0)(?:[23489]\d{7}|5\d{8}|7\d{8})$/.test(phoneDigits);
  const datesOk = !!(win?.from && win.to && win.to >= win.from);
  const canQuick = !!user && datesOk && lines.length > 0 && total >= MIN_PROPS_ORDER && !anyTaken;
  const quickOrder = async () => {
    if (!win || !canQuick || !quick.agree || !quick.name.trim() || !quickPhoneOk) return;
    if (!isWithinPropsHandoffHours(win.timeFrom) || !isWithinPropsHandoffHours(win.timeTo)) { toast.error(PROPS_HANDOFF_NOTE); return; }
    setQuickBusy(true);
    try {
      const res = await place({
        data: {
          lines: lines.map((l) => ({ id: l.id, name: l.name, sku: l.sku, price: l.price, quantity: l.quantity })),
          contact_name: quick.name.trim(),
          contact_phone: quick.phone.trim(),
          camera_model: null,
          session_date: win.from,
          start_time: win.timeFrom || undefined,
          return_date: win.to,
          end_time: win.timeTo || undefined,
          notes: "",
          coupon: coupon?.code ?? null,
          terms_accepted: true as const,
        },
      });
      toast.success("ההזמנה נשמרה!");
      clearCart();
      nav({ to: "/deposit/$type/$id", params: { type: "order", id: res.id } });
    } catch (err) {
      toast.error(heError(err, "שגיאה בשליחת ההזמנה"));
    } finally {
      setQuickBusy(false);
    }
  };
  // Open studio bookings (deposit not paid yet, not cancelled, still ahead) of the signed-in / guest customer.
  const [openBookings, setOpenBookings] = useState<Array<{ id: string; session_date: string; start_time: string; end_time: string | null; price: number | null }>>([]);
  useEffect(() => {
    if (!user) {
      setOpenBookings([]);
      return;
    }
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
    (supabase as any)
      .from("bookings")
      .select("id, session_date, start_time, end_time, price")
      .eq("user_id", user.id)
      .eq("deposit_status", "pending")
      .neq("status", "cancelled")
      .gte("session_date", today)
      .order("session_date", { ascending: true })
      .limit(10)
      .then(({ data }: any) => setOpenBookings(data ?? []));
  }, [user]);
  const [form, setForm] = useState({
    orderType: "הזמנת אביזרים",
    email: user?.email ?? "", name: "", phone: "", pickup: "", agree: false,
  });

  // Auth resolves asynchronously — sync in an effect too, in case the form
  // rendered before the session finished loading.
  useEffect(() => {
    if (user?.email) setForm((f) => ({ ...f, email: f.email || user.email! }));
  }, [user]);

  const onApply = async () => {
    setApplying(true);
    const res = await applyCoupon(couponInput);
    setApplying(false);
    if (res.ok) { toast.success(res.message); setCouponInput(""); }
    else toast.error(heError(res.message));
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <section className="container-page py-14 flex-1">
        <div className="mb-5 text-forest">
          <BackButton fallback="/rental-catalog" label="חזרה לקטלוג" />
        </div>
        <FlowProgress steps={flowStepsFor("props")} current={1} className="mb-6 max-w-2xl" />
        <div className="text-xs tracking-[0.3em] uppercase text-forest/70 mb-3">Your Cart</div>
        <h1 className="font-display text-5xl text-primary mb-10">העגלה שלי</h1>

        {openBookings.length > 0 && (
          <div className="mb-8 rounded-2xl border border-primary/20 bg-accent/10 p-4 space-y-2">
            <div className="font-medium text-forest">📸 שריוני סטודיו פתוחים — ממתינים למקדמה</div>
            <ul className="space-y-2">
              {openBookings.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-card px-3 py-2 text-sm">
                  <span className="font-medium">
                    {new Date(`${b.session_date}T00:00:00`).toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "numeric" })} · {String(b.start_time).slice(0, 5)}
                    {b.end_time ? `–${String(b.end_time).slice(0, 5)}` : ""}
                  </span>
                  {b.price ? <span className="text-forest/70">₪{b.price}</span> : null}
                  <Link to="/deposit/$type/$id" params={{ type: "booking", id: b.id }} className="mr-auto rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground">
                    לתשלום המקדמה
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-forest/70">המועד נשמר זמנית עד תשלום המקדמה.</p>
          </div>
        )}

        {lines.length === 0 ? (
          <div className="rounded-3xl bg-cream/50 border border-primary/10 py-24 text-center">
            <ShoppingBag className="h-10 w-10 text-primary/40 mx-auto mb-4" />
            <div className="font-display text-2xl text-primary mb-2">העגלה שלכם ריקה</div>
            <p className="text-muted-foreground text-sm mb-6">גלו את הקטלוג והתחילו להרכיב את הסט המושלם.</p>
            <Link to="/rental-catalog"><Button className="rounded-full">לקטלוג</Button></Link>
          </div>
        ) : (
          <div className="grid lg:grid-cols-[1fr_380px] gap-10">
            <div className="space-y-4">
              <div className="bg-card rounded-2xl p-5 border border-primary/5">
                <div className="font-display text-lg text-primary mb-1">מתי צריך את האביזרים?</div>
                <p className="text-xs text-muted-foreground mb-3">
                  {win?.from ? "אפשר לשנות כאן — הזמינות של כל אביזר בעגלה מתעדכנת מיד." : "בחרי תאריכים כדי לראות אילו אביזרים פנויים."}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <Label className="text-xs">תאריך איסוף</Label>
                    <Input type="date" min={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" })} value={win?.from ?? ""} onChange={(e) => updateWin({ from: e.target.value })} className="mt-1" />
                  </div>
                  <div>
                    <Label className="text-xs">שעת איסוף</Label>
                    <Input type="time" max={PROPS_LATEST_HANDOFF} value={win?.timeFrom ?? "09:00"} onChange={(e) => updateWin({ timeFrom: e.target.value })} className="mt-1" />
                  </div>
                  <div>
                    <Label className="text-xs">תאריך החזרה</Label>
                    <Input type="date" min={win?.from || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" })} value={win?.to ?? ""} onChange={(e) => updateWin({ to: e.target.value })} className="mt-1" />
                  </div>
                  <div>
                    <Label className="text-xs">שעת החזרה</Label>
                    <Input type="time" max={PROPS_LATEST_HANDOFF} value={win?.timeTo ?? "18:00"} onChange={(e) => updateWin({ timeTo: e.target.value })} className="mt-1" />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">{PROPS_HANDOFF_NOTE}</p>
              </div>

              {lines.map((l) => (
                <div key={l.id} className="flex gap-4 items-center bg-card rounded-2xl p-4 border border-primary/5">
                  <div className="h-24 w-24 rounded-xl overflow-hidden bg-cream shrink-0">
                    <ProductImage imageUrl={l.image_url} alt={l.name} fallbackClassName="h-6 w-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-display text-lg text-primary truncate">{l.name}</div>
                    <div className="text-xs text-muted-foreground tracking-widest">מק״ט {l.sku}</div>
                    <div className="font-display text-peach-deep text-lg mt-1">₪{l.price.toFixed(0)}</div>
                    {availability != null && (
                      <div className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${isTaken(l.sku, l.quantity) ? "bg-destructive/10 text-destructive" : "bg-[#eef4ea] text-[#4a6b43]"}`}>
                        {isTaken(l.sku, l.quantity) ? "תפוס בתאריכים שבחרת" : "פנוי בתאריכים שבחרת"}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="icon" variant="outline" className="h-8 w-8 rounded-full" aria-label={`הפחת כמות עבור ${l.name}`} onClick={() => setQty(l.id, l.quantity - 1)}>
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-6 text-center font-medium">{l.quantity}</span>
                    <Button size="icon" variant="outline" className="h-8 w-8 rounded-full" aria-label={`הוסף כמות עבור ${l.name}`} onClick={() => setQty(l.id, l.quantity + 1)}>
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                  <Button size="icon" variant="ghost" className="text-destructive" aria-label={`הסר את ${l.name} מהעגלה`} onClick={() => remove(l.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}

              {/* Coupon */}
              <div className="bg-card rounded-2xl p-5 border border-primary/5">
                <div className="flex items-center gap-2 mb-3">
                  <Tag className="h-4 w-4 text-peach-deep" />
                  <div className="font-display text-lg text-primary">קוד קופון</div>
                </div>
                {coupon ? (
                  <div className="flex items-center justify-between bg-peach/30 rounded-xl px-4 py-3">
                    <div className="text-sm">
                      <span className="font-semibold text-primary">{coupon.code}</span>
                      <span className="text-muted-foreground mr-2">
                        · הנחה {coupon.discount_percent ? `${coupon.discount_percent}%` : `₪${coupon.discount_amount}`}
                      </span>
                    </div>
                    <Button size="sm" variant="ghost" onClick={removeCoupon} className="text-destructive">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Input
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="קוד קופון"
                      dir="ltr"
                      className="uppercase"
                    />
                    <Button onClick={onApply} disabled={applying || !couponInput.trim()} className="rounded-full shrink-0">
                      {applying ? "בודקת…" : "החל"}
                    </Button>
                  </div>
                )}
              </div>

              {/* Subscription CTA */}
              <SubscriptionCard user={user} />
            </div>

            <aside className="bg-[#f5d5cf] text-[#2d3d2b] rounded-3xl p-8 h-fit lg:sticky lg:top-24 shadow-xl border border-[#2d3d2b]/10">
              <div className="text-[#2d3d2b]/70 text-xs tracking-[0.3em] uppercase mb-2">Summary</div>
              <h2 className="font-display text-3xl mb-6">סיכום הזמנה</h2>
              <div className="space-y-3 text-sm">
                <Row k={`${count} פריטים`} v={`₪${subtotal.toFixed(0)}`} />
                {coupon && (
                  <Row k={`הנחה (${coupon.code})`} v={`-₪${discount.toFixed(0)}`} />
                )}
                <Row k="דמי טיפול" v="—" />
                <div className="h-px bg-[#2d3d2b]/15 my-3" />
                <Row k="סה״כ" v={`₪${total.toFixed(0)}`} big />
                <p className="rounded-xl bg-white/60 px-3 py-2 text-xs leading-relaxed">
                  <ColorHeart kind="bot" /> צבירה לכולן: 10% מכל הזמנה חוזרים אלייך כקרדיט להזמנה הבאה — בהזמנה הזו תצברי כ-₪{Math.round(total * 0.1)}.
                </p>
                {total < MIN_PROPS_ORDER && (
                  <div className="mt-3">
                    <div className="h-2 rounded-full bg-[#2d3d2b]/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#2d3d2b] transition-all"
                        style={{ width: `${Math.min(100, (total / MIN_PROPS_ORDER) * 100)}%` }}
                      />
                    </div>
                    <p className="text-[#2d3d2b]/80 text-xs mt-2">
                      חסרים עוד ₪{(MIN_PROPS_ORDER - total).toFixed(0)} להזמנה (מינימום ₪{MIN_PROPS_ORDER}).
                    </p>
                  </div>
                )}
              </div>
              <MissingList
                className="mt-6"
                items={[
                  ...(lines.length === 0 ? ["להוסיף לעגלה לפחות אביזר אחד"] : []),
                  ...(lines.length > 0 && total < MIN_PROPS_ORDER ? [`להגיע למינימום הזמנה של ₪${MIN_PROPS_ORDER} (חסרים עוד ₪${(MIN_PROPS_ORDER - total).toFixed(0)})`] : []),
                  ...(lines.length > 0 && !datesOk ? ["לבחור תאריכי איסוף והחזרה"] : []),
                  ...(anyTaken ? ["חלק מהאביזרים תפוסים בתאריכים שבחרת — אפשר לשנות תאריך או להסיר אותם מהעגלה"] : []),
                ]}
              />
              <div className="relative mt-5">
                <span className="absolute -top-2.5 right-4 z-10 rounded-full bg-[#e8b4bc] px-3 py-0.5 text-[10px] font-semibold text-[#2d3d2b] shadow-sm">
                  מומלץ
                </span>
                {canQuick && (
                  <div className="mb-3 space-y-2 rounded-2xl bg-white/60 p-3 text-xs">
                    <Input value={quick.name} onChange={(e) => setQuick({ ...quick, name: e.target.value })} placeholder="שם מלא *" className="h-9 bg-white" />
                    <Input value={quick.phone} dir="ltr" inputMode="tel" onChange={(e) => setQuick({ ...quick, phone: e.target.value })} placeholder="טלפון *" className={`h-9 bg-white ${quick.phone.trim() && !quickPhoneOk ? "border-destructive" : ""}`} />
                    <label className="flex items-start gap-2 leading-relaxed text-[#2d3d2b]/80">
                      <input type="checkbox" checked={quick.agree} onChange={(e) => setQuick({ ...quick, agree: e.target.checked })} className="mt-0.5" />
                      <span>קראתי ואני מסכימה לתנאי ההשכרה (למטה).</span>
                    </label>
                  </div>
                )}
                {lines.length === 0 || total < MIN_PROPS_ORDER || anyTaken || !datesOk ? (
                  <Button className="w-full rounded-full h-12 bg-[#2d3d2b] text-[#f5d5cf]" disabled>
                    {lines.length > 0 && !datesOk ? "בחרי תאריכים להמשך" : "המשך להזמנה"}
                  </Button>
                ) : canQuick ? (
                  <Button
                    onClick={quickOrder}
                    disabled={quickBusy || !quick.agree || !quick.name.trim() || !quickPhoneOk}
                    className="w-full rounded-full h-12 bg-[#2d3d2b] text-[#f5d5cf] hover:bg-[#2d3d2b]/90"
                  >
                    {quickBusy ? "שומרת…" : "שריון והמשך לתשלום"}
                  </Button>
                ) : (
                  <Link to="/checkout" className="block">
                    <Button className="w-full rounded-full h-12 bg-[#2d3d2b] text-[#f5d5cf] hover:bg-[#2d3d2b]/90">
                      המשך להזמנה
                    </Button>
                  </Link>
                )}
                {canQuick && (
                  <Link to="/checkout" className="mt-2 block text-center text-[11px] text-[#2d3d2b]/60 underline underline-offset-2">
                    קרדיט, דגם מצלמה או הערות? לדף ההזמנה המלא
                  </Link>
                )}
                <p className="mt-1.5 text-center text-[11px] text-[#4a6b43]">שריון מיידי של הפריטים לתאריך שנבחר.</p>
              </div>
              <button
                type="button"
                disabled={lines.length === 0}
                onClick={() => {
                  if (win?.from && !form.pickup) {
                    const fmt = (d: string) => d.split("-").reverse().join(".");
                    setForm((f) => ({ ...f, pickup: `${fmt(win.from)}${win.to && win.to !== win.from ? ` – ${fmt(win.to)}` : ""} · ${win.timeFrom}–${win.timeTo}` }));
                  }
                  setShowOrderForm(true);
                }}
                className="block w-full text-center text-xs text-[#2d3d2b]/60 underline underline-offset-2 mt-4 hover:text-[#2d3d2b] disabled:opacity-40"
              >
                עדיין לא מוכנה? שליחת הסל במייל (בלי שריון)
              </button>
              <p className="mt-1 text-center text-[11px] text-[#2d3d2b]/50">שליחה במייל לא שומרת את האביזרים — הם עלולים להיתפס עד שנחזור אלייך.</p>
              <Link to="/rental-catalog" className="block text-center text-xs text-[#2d3d2b]/60 mt-4 hover:text-[#2d3d2b]">
                המשך קניה
              </Link>
            </aside>

          </div>
        )}
      </section>

      {/* Order form modal */}
      {showOrderForm && (
        <div
          className="fixed inset-0 bg-black/60 z-[210] flex items-start justify-center overflow-y-auto p-4"
          onClick={() => setShowOrderForm(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.agree) return;
              const skusText = lines.map((l) => `${l.sku} × ${l.quantity}`).join(", ");
              const body = [
                `👋 ${form.orderType} — Sweetbaby`,
                "",
                `סוג פנייה: ${form.orderType}`,
                `1. מייל: ${form.email}`,
                `2. שם: ${form.name}`,
                `3. טלפון: ${form.phone}`,
                `4. מתי נתראה (תאריך + שעות איסוף): ${form.pickup}`,
                "",
                "5. מק״טים של האביזרים להשכרה:",
                skusText || "(אין)",
                "",
                "פירוט פריטים:",
                ...lines.map((l) => `• ${l.name} (מק״ט ${l.sku}) — ₪${l.price} × ${l.quantity}`),
                ...(coupon ? [`קוד קופון: ${coupon.code} — הנחה ₪${discount.toFixed(0)}`] : []),
                `סה״כ: ₪${total.toFixed(0)}`,
                "",
                `אישור כללי השכרה: ${form.agree ? "כן, אני מאשרת" : "לא"}`,
              ].join("\n");
              const url = `https://mail.google.com/mail/?view=cm&fs=1&to=m0548529277@gmail.com&su=${encodeURIComponent(`${form.orderType} — Sweetbaby`)}&body=${encodeURIComponent(body)}`;
              window.open(url, "_blank", "noopener,noreferrer");
              setShowOrderForm(false);
              toast.success("נפתח חלון Gmail לשליחת ההזמנה ✉️");
            }}
            className="relative w-full max-w-2xl my-8 bg-cream rounded-3xl p-6 md:p-8 shadow-2xl border border-primary/10"
          >
            <button
              type="button"
              onClick={() => setShowOrderForm(false)}
              className="absolute top-4 left-4 h-9 w-9 rounded-full bg-white text-primary flex items-center justify-center border border-primary/10"
              aria-label="סגור"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="text-center mb-6">
              <div className="text-xs tracking-[0.3em] uppercase text-forest/70 mb-2">Rental Order</div>
              <h3 className="font-display text-3xl text-primary">הזמנת אביזרים</h3>
              <p className="text-sm text-muted-foreground mt-2">👋 מלאי את הפרטים ונשלח את ההזמנה למייל של הסטודיו.</p>
            </div>

            <div className="space-y-3 text-right">
              <div>
                <Label>סוג פנייה *</Label>
                <select value={form.orderType} onChange={(e) => setForm({ ...form, orderType: e.target.value })} className="mt-1 w-full h-10 rounded-md border border-input bg-background px-3 text-sm">
                  <option>הזמנת אביזרים</option>
                  <option>איסוף אביזרים</option>
                  <option>החזרת אביזרים</option>
                </select>
              </div>
              <div>
                <Label>1. מייל</Label>
                <Input type="email" list="email-suggest-cart-order" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1" />
                <EmailDatalist id="email-suggest-cart-order" value={form.email} />
              </div>
              <div><Label>2. שם *</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1" /></div>
              <div><Label>3. טלפון *</Label><Input required type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1" /></div>
              <div><Label>4. מתי נתראה? (תאריך + טווח שעות איסוף)</Label><Input value={form.pickup} onChange={(e) => setForm({ ...form, pickup: e.target.value })} placeholder="לדוגמה: 20.7 בין 10:00–12:00" className="mt-1" /></div>

              <div className="rounded-2xl bg-white/70 border border-primary/10 p-4 text-xs text-forest/80 leading-relaxed">
                <b>5. מק״טים של האביזרים להשכרה</b> (ממולא אוטומטית מהסל):
                <div className="mt-2 font-mono text-primary">
                  {lines.length ? lines.map((l) => `${l.sku} × ${l.quantity}`).join(", ") : "— אין פריטים בסל —"}
                </div>
                <ul className="list-disc pr-5 mt-3 space-y-1">
                  <li>מינימום להזמנה: {MIN_PROPS_ORDER} ₪.</li>
                  <li>איסוף והחזרה תוך 24 שעות — כל יום נוסף מחויב בעלות השכרה נוספת.</li>
                  <li>איסוף והחזרת אביזרים עד השעה 22:00.</li>
                  <li>האביזרים באחריות מלאה של השוכר — נזק יחויב לפי מחיר מלא.</li>
                  <li>יש להחזיר נקי ובמצב טוב.</li>
                </ul>
              </div>

              <label className="flex items-start gap-2 text-sm text-forest/80 bg-white/70 border border-primary/10 rounded-2xl p-3">
                <input type="checkbox" checked={form.agree} onChange={(e) => setForm({ ...form, agree: e.target.checked })} className="mt-1" required />
                <span>6. אני מאשרת כי קראתי בעיון את כללי השכרת האביזרים, מחירי ההשכרה והמדיניות, ואני מסכימה לפעול לפיהם במלואם.*</span>
              </label>

              <div className="text-[11px] text-forest/60 text-center pt-2">
                לכל שאלה: 054-8529277 · m0548529277@gmail.com
              </div>
            </div>

            <MissingList
              className="mt-6"
              items={[
                ...(!form.agree ? ["לסמן אישור של כללי ההשכרה והמדיניות (סעיף 6)"] : []),
                ...(lines.length === 0 ? ["להוסיף לעגלה לפחות אביזר אחד"] : []),
              ]}
            />
            <Button
              type="submit"
              disabled={!form.agree || lines.length === 0}
              className="w-full mt-3 rounded-full h-12"
            >
              ✉️ שליחת ההזמנה למייל
            </Button>
          </form>
        </div>
      )}
      
      <Footer />
    </div>
  );
}

function Row({ k, v, big }: { k: string; v: string; big?: boolean }) {
  return (
    <div className="flex justify-between items-baseline">
      <span className="text-[#2d3d2b]/70">{k}</span>
      <span className={big ? "font-display text-2xl text-[#2d3d2b]" : "text-[#2d3d2b]"}>{v}</span>
    </div>
  );
}

function SubscriptionCard({ user }: { user: { id: string; email?: string } | null }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    email: user?.email ?? "",
    plan: "monthly",
    notes: "",
  });

  useEffect(() => {
    if (user?.email) setForm((f) => ({ ...f, email: f.email || user.email! }));
  }, [user]);

  const submit = async () => {
    if (!form.full_name.trim() || !form.phone.trim()) {
      toast.error("שם וטלפון הם שדות חובה");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("subscription_requests").insert({
      user_id: user?.id ?? null,
      full_name: form.full_name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim() || null,
      plan: form.plan,
      notes: form.notes.trim() || null,
    });
    setBusy(false);
    if (error) { toast.error(heError(error.message)); return; }
    toast.success("הבקשה נשלחה, נחזור אלייך בהקדם ✨");
    setOpen(false);
    setForm({ full_name: "", phone: "", email: user?.email ?? "", plan: "monthly", notes: "" });
  };

  return (
    <div className="bg-gradient-to-br from-peach/40 to-blush/30 rounded-2xl p-5 border border-primary/10">
      <div className="flex items-start gap-3">
        <div className="h-10 w-10 rounded-full bg-peach-deep/20 text-peach-deep flex items-center justify-center shrink-0">
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="flex-1">
          <div className="font-display text-lg text-primary">קוד מנוי — לחיסכון קבוע</div>
          <p className="text-sm text-muted-foreground mt-1">
            מזמינות בקביעות? הצטרפו למנוי חודשי / שנתי ותקבלו קוד קבוע להנחה על כל הזמנה.
          </p>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="mt-3 rounded-full" variant="secondary">
                הזמנת קוד מנוי
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md" dir="rtl">
              <DialogHeader className="text-right">
                <DialogTitle className="font-display text-2xl text-primary">בקשת מנוי Sweetbaby</DialogTitle>
                <DialogDescription>מלאו פרטים ונחזור אליכן עם הצעה מותאמת וקוד אישי.</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div><Label>שם מלא *</Label><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="mt-1" /></div>
                <div><Label>טלפון *</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} dir="ltr" className="mt-1" /></div>
                <div>
                  <Label>אימייל</Label>
                  <Input type="email" list="email-suggest-cart-subscription" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} dir="ltr" className="mt-1" />
                  <EmailDatalist id="email-suggest-cart-subscription" value={form.email} />
                </div>
                <div>
                  <Label>מסלול</Label>
                  <select
                    value={form.plan}
                    onChange={(e) => setForm({ ...form, plan: e.target.value })}
                    className="mt-1 w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="monthly">חודשי</option>
                    <option value="quarterly">רבעוני</option>
                    <option value="yearly">שנתי</option>
                  </select>
                </div>
                <div><Label>הערות</Label><Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1" /></div>
              </div>
              <DialogFooter>
                <Button onClick={submit} disabled={busy} className="rounded-full w-full">
                  {busy ? "שולחת…" : "שלחי בקשה"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </div>
  );
}
