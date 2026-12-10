import { heError } from "@/lib/he-errors";
import { FlowProgress, flowStepsFor } from "@/components/FlowProgress";
import { BackButton, MissingList } from "@/components/FlowHelpers";
import { isWithinPropsHandoffHours, PROPS_HANDOFF_NOTE, PROPS_LATEST_HANDOFF } from "@/lib/props-hours";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useCart } from "@/lib/cart";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useProfilePrefill } from "@/hooks/use-profile";
import { GuestContinueButton } from "@/components/GuestContinueButton";


import { useServerFn } from "@tanstack/react-start";
import { placeOrder, checkItemsAvailability } from "@/lib/orders.functions";
import { toast } from "sonner";
import { MIN_PROPS_ORDER } from "@/lib/order-limits";
import { Lock, Camera, CalendarDays, CheckCircle2, AlertTriangle, Tag, X } from "lucide-react";

export const Route = createFileRoute("/checkout")({
  component: Checkout,
  head: () => ({ meta: [
    { title: "סיכום הזמנה | Sweetbaby" },
    { name: "description", content: "סיכום הזמנה, בדיקת זמינות אביזרים לתאריך שלך ותשלום מקדמה." },
    { name: "robots", content: "noindex, follow" },
  ], links: [{ rel: "canonical", href: "https://sweetbabyphoto.shop/checkout" }] }),
});

function Checkout() {
  const { lines, subtotal, coupon, clear, applyCoupon, removeCoupon } = useCart();
  const { user } = useAuth();
  const nav = useNavigate();
  const place = useServerFn(placeOrder);
  const checkAvail = useServerFn(checkItemsAvailability);
  const [busy, setBusy] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const onApplyCoupon = async () => {
    setApplyingCoupon(true);
    const res = await applyCoupon(couponInput);
    setApplyingCoupon(false);
    if (res.ok) { toast.success(res.message); setCouponInput(""); }
    else toast.error(heError(res.message));
  };
  const [form, setForm] = useState({
    contact_name: "",
    contact_phone: "",
    session_date: "",
    start_time: "09:00",
    return_date: "",
    end_time: "18:00",
    camera_model: "",
    notes: "",
    terms_accepted: false,
  });
  const [availability, setAvailability] = useState<Record<string, { stock: number; taken: number; available: number }> | null>(null);
  const [checking, setChecking] = useState(false);
  const profile = useProfilePrefill();

  // Prefill contact details from the customer's personal area.
  useEffect(() => {
    if (!profile.loaded) return;
    setForm((f) => ({
      ...f,
      contact_name: f.contact_name || profile.fullName,
      contact_phone: f.contact_phone || profile.phone,
    }));
  }, [profile.loaded, profile.fullName, profile.phone]);


  // Prefill the rental window chosen in the catalog (date + hours).
  useEffect(() => {
    try {
      const raw = localStorage.getItem("sb_rental_window");
      if (!raw) return;
      const w = JSON.parse(raw) as { from?: string; to?: string; timeFrom?: string; timeTo?: string };
      const _t=new Date();const todayIso=`${_t.getFullYear()}-${String(_t.getMonth()+1).padStart(2,"0")}-${String(_t.getDate()).padStart(2,"0")}`;
      if (!w.from || w.from < todayIso) return; // ignore a stale (past) window left in localStorage
      setForm((f) => ({
        ...f,
        session_date: f.session_date || w.from || "",
        return_date: f.return_date || w.to || w.from || "",
        start_time: w.timeFrom || f.start_time,
        end_time: w.timeTo || f.end_time,
      }));
    } catch { /* ignore */ }
  }, []);



  // 24h-multiplier: any rental up to 24h = base, 24-48h = x2, and so on.
  const dayMultiplier = (() => {
    if (!form.session_date || !form.return_date) return 1;
    const s = new Date(`${form.session_date}T${form.start_time || "09:00"}:00`).getTime();
    const e = new Date(`${form.return_date}T${form.end_time || form.start_time || "18:00"}:00`).getTime();
    if (!isFinite(s) || !isFinite(e) || e <= s) return 1;
    return Math.max(1, Math.ceil((e - s) / (1000 * 60 * 60 * 24)));
  })();
  const chargedTotal = subtotal * dayMultiplier;
  const discount = coupon
    ? Math.min(chargedTotal, (chargedTotal * (coupon.discount_percent || 0)) / 100 + (coupon.discount_amount || 0))
    : 0;
  const afterCoupon = Math.max(0, chargedTotal - discount);

  // Store credit from the customer's cashback loyalty balance (admin-enrolled only).
  const [creditBalance, setCreditBalance] = useState(0);
  const [useCredit, setUseCredit] = useState(false);
  useEffect(() => {
    if (!user) { setCreditBalance(0); return; }
    supabase
      .from("customer_loyalty")
      .select("credit_balance")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => setCreditBalance(Number(data?.credit_balance ?? 0)));
  }, [user]);
  const creditApplied = useCredit ? Math.min(creditBalance, afterCoupon) : 0;
  const finalTotal = Math.max(0, afterCoupon - creditApplied);

  const disabled = lines.length === 0 || subtotal < MIN_PROPS_ORDER;

  // Israeli phone check (mobile 05x / landline, with or without +972) — shown inline and in the "what is missing" list.
  const phoneDigits = form.contact_phone.replace(/[\s\-()]/g, "");
  const phoneOk = /^(?:\+?972|0)(?:[23489]\d{7}|5\d{8}|7\d{8})$/.test(phoneDigits);
  const phoneBad = form.contact_phone.trim() !== "" && !phoneOk;

  // Pickup/return hour: the field itself never keeps a time after the latest hand-off hour.
  const clampHandoff = (v: string) => {
    if (v && v > PROPS_LATEST_HANDOFF) { toast.info(PROPS_HANDOFF_NOTE); return PROPS_LATEST_HANDOFF; }
    return v;
  };

  // Auto-check availability whenever dates change
  useEffect(() => {
    if (!form.session_date || !form.return_date || lines.length === 0) {
      setAvailability(null); return;
    }
    if (form.return_date < form.session_date) { setAvailability(null); return; }
    let cancelled = false;
    setChecking(true);
    checkAvail({ data: { skus: lines.map((l) => l.sku), from: form.session_date, to: form.return_date } })
      .then((r) => { if (!cancelled) setAvailability(r); })
      .catch(() => { if (!cancelled) setAvailability(null); })
      .finally(() => { if (!cancelled) setChecking(false); });
    return () => { cancelled = true; };
  }, [form.session_date, form.return_date, lines, checkAvail]);

  const anyUnavailable = availability
    ? lines.some((l) => (availability[l.sku]?.available ?? 0) < l.quantity)
    : false;

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <section className="container-page py-24 flex-1">
          <div className="max-w-md mx-auto mb-4 text-forest">
            <BackButton fallback="/cart" label="חזרה לעגלה" />
          </div>
          <div className="max-w-md mx-auto mb-5">
            <FlowProgress steps={flowStepsFor("props")} current={1} />
          </div>
          <div className="max-w-md mx-auto text-center glass-card rounded-3xl p-10">
            <Lock className="h-8 w-8 text-primary/40 mx-auto mb-3" />
            <h2 className="font-display text-3xl text-primary mb-2">התחברות או מצב אורח</h2>
            <p className="text-muted-foreground text-sm mb-6">אפשר להתחבר כדי לשמור היסטוריית הזמנות, או להמשיך ללא הרשמה.</p>
            <Link to="/auth" search={{ redirect: "/checkout" }}>
              <Button className="rounded-full w-full">התחברות</Button>
            </Link>
            <div className="mt-3">
              <GuestContinueButton />
            </div>
          </div>

        </section>
        <Footer />
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled || !form.terms_accepted || !form.session_date || !form.return_date || anyUnavailable || !phoneOk) return;
    if (!isWithinPropsHandoffHours(form.start_time) || !isWithinPropsHandoffHours(form.end_time)) {
      toast.error(PROPS_HANDOFF_NOTE);
      return;
    }
    setBusy(true);
    try {
      const res = await place({
        data: {
          lines: lines.map((l) => ({ id: l.id, name: l.name, sku: l.sku, price: l.price, quantity: l.quantity })),
          contact_name: form.contact_name,
          contact_phone: form.contact_phone,
          camera_model: form.camera_model || null,
          session_date: form.session_date,
          start_time: form.start_time || undefined,
          return_date: form.return_date,
          end_time: form.end_time || undefined,
          notes: form.notes,
          coupon: coupon?.code ?? null,
          use_credit: creditApplied > 0 ? creditApplied : undefined,
          terms_accepted: true as const,
        },
      });
      toast.success("ההזמנה נשמרה!");
      clear();
      nav({ to: "/deposit/$type/$id", params: { type: "order", id: res.id } });
    } catch (err) {
      toast.error(heError(err, "שגיאה בשליחת ההזמנה"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <section className="container-page py-14 flex-1">
        <div className="mb-5 text-forest">
          <BackButton fallback="/cart" label="חזרה לעגלה" />
        </div>
        <FlowProgress steps={flowStepsFor("props")} current={1} className="mb-6 max-w-2xl" />
        <div className="text-xs tracking-[0.3em] uppercase text-forest/70 mb-3">Checkout</div>
        <h1 className="font-display text-5xl text-primary mb-10">סיכום ההזמנה</h1>

        <form onSubmit={submit} className="grid lg:grid-cols-[1fr_400px] gap-10">
          <div className="space-y-6">
            <div className="glass-card rounded-3xl p-8">
              <h2 className="font-display text-2xl text-primary mb-6">פרטי איש קשר</h2>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <Label>שם מלא *</Label>
                  <Input required value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} className="mt-1" />
                </div>
                <div>
                  <Label>טלפון *</Label>
                  <Input required type="tel" dir="ltr" inputMode="tel" aria-invalid={phoneBad} value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} className={`mt-1 ${phoneBad ? "border-destructive" : ""}`} />
                  {phoneBad && <p className="mt-1 text-xs text-destructive">נא להזין מספר טלפון ישראלי תקין, למשל 054-1234567</p>}
                </div>
                <div>
                  <Label className="flex items-center gap-1"><CalendarDays className="h-3 w-3" /> תאריך איסוף *</Label>
                  <Input required type="date" min={new Date().toISOString().slice(0,10)} value={form.session_date} onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, session_date: v, return_date: !f.return_date || f.return_date < v ? v : f.return_date })); }} className="mt-1" />
                </div>
                <div>
                  <Label>שעת איסוף *</Label>
                  <Input required type="time" max={PROPS_LATEST_HANDOFF} value={form.start_time} onChange={(e) => setForm({ ...form, start_time: clampHandoff(e.target.value) })} className="mt-1" />
                </div>
                <div>
                  <Label className="flex items-center gap-1"><CalendarDays className="h-3 w-3" /> תאריך החזרה *</Label>
                  <Input required type="date" min={form.session_date || new Date().toISOString().slice(0,10)} value={form.return_date} onChange={(e) => setForm({ ...form, return_date: e.target.value })} className="mt-1" />
                </div>
                <div>
                  <Label>שעת החזרה *</Label>
                  <Input required type="time" max={PROPS_LATEST_HANDOFF} value={form.end_time} onChange={(e) => setForm({ ...form, end_time: clampHandoff(e.target.value) })} className="mt-1" />
                </div>
                <div className="md:col-span-2 -mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blush/40 text-primary font-medium">
                    <AlertTriangle className="h-3 w-3" /> תמחור לפי יחידות של 24 שעות · {dayMultiplier} {dayMultiplier === 1 ? "יחידה" : "יחידות"}{form.session_date && form.return_date ? ` = ₪${chargedTotal.toFixed(0)}` : ""}
                  </span>
                  <span className="text-muted-foreground">{PROPS_HANDOFF_NOTE} · חובה לעדכן מראש אם צפוי איחור — כל 24ש נוספות = תשלום כפול.</span>
                </div>
                <div className="md:col-span-2">
                  <Label className="flex items-center gap-1"><Camera className="h-3 w-3" /> דגם המצלמה (אופציונלי)</Label>
                  <Input placeholder="Canon R5 / Sony A7IV / ..." value={form.camera_model} onChange={(e) => setForm({ ...form, camera_model: e.target.value })} className="mt-1" />
                </div>
              </div>
              <div className="mt-4">
                <Label>הערות</Label>
                <Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1" />
              </div>
            </div>

            {form.session_date && form.return_date && (
              <div className="glass-card rounded-3xl p-6">
                <h3 className="font-display text-xl text-primary mb-4">זמינות לתאריכים שבחרת</h3>
                {checking ? (
                  <div className="text-sm text-muted-foreground">בודקת זמינות…</div>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {lines.map((l) => {
                      const a = availability?.[l.sku];
                      const ok = a ? a.available >= l.quantity : true;
                      return (
                        <li key={l.id} className="flex items-center justify-between">
                          <span className="truncate ml-2">{l.name} × {l.quantity}</span>
                          <span className={ok ? "text-forest flex items-center gap-1" : "text-destructive flex items-center gap-1"}>
                            {ok ? <><CheckCircle2 className="h-4 w-4" /> זמין</> : <><AlertTriangle className="h-4 w-4" /> תפוס</>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {anyUnavailable && (
                  <p className="text-xs text-destructive mt-3">
                    יש פריטים לא זמינים בתאריכים אלה. יש לבחור תאריכים אחרים או לעדכן את הסל.
                  </p>
                )}
              </div>
            )}

            <div className="glass-card rounded-3xl p-8">
              <h2 className="font-display text-xl text-primary mb-1">תנאי השכרה</h2>
              <p className="text-xs text-muted-foreground mb-4">
                מיקום הסטודיו: <span className="font-medium text-primary">תלמוד ירושלמי 24, בית שמש</span>
              </p>
              <ul className="text-xs text-muted-foreground space-y-1.5 pr-2">
                <li>· איסוף והחזרה תוך 24 שעות – כל יום נוסף מחויב בעלות השכרה נוספת.</li>
                <li>· האביזרים באחריות מלאה של השוכר/ת – נזק לאביזר יחויב לפי מחירו המלא. יש להחזיר נקי ובמצב טוב.</li>
                <li>· חפץ שלא ייאסף תוך 30 יום ייכנס למאגר האביזרים.</li>
                <li>· ניקיון: השארת מקום מלוכלך – חיוב 150₪.</li>
                <li>· רקעי נייר לקירות בלבד. שימוש כרצפה – 50₪ מראש. נזק – 100₪ למטר.</li>
                <li>· נזק לציוד הסטודיו – עלות התיקון + 20% דמי טיפול.</li>
                <li>· אחריות: השוכר/ת אחראי/ת באופן מלא ובלעדי לכל פגיעה או נזק (לגוף או לרכוש) במהלך ההשכרה, ומשפה את הסטודיו בגין תביעות. הסטודיו פטור מאחריות.</li>
                <li>· ביטול עד יום האירוע – מקדמה לא מוחזרת. ביטול ביום עצמו – חיוב 100%.</li>
              </ul>
            </div>
          </div>

          <aside className="bg-primary text-primary-foreground rounded-3xl p-8 h-fit lg:sticky lg:top-24">
            <div className="text-blush text-xs tracking-[0.3em] uppercase mb-2">Order</div>
            <h2 className="font-display text-3xl mb-6">ההזמנה שלי</h2>
            <div className="space-y-2 text-sm max-h-64 overflow-y-auto">
              {lines.map((l) => {
                const lineTotal = l.price * l.quantity * dayMultiplier;
                return (
                  <div key={l.id} className="flex justify-between text-primary-foreground/80">
                    <span className="truncate ml-2">{l.name} × {l.quantity}</span>
                    <span className="text-left">
                      {form.session_date && form.return_date && (
                        <span className="block text-[10px] text-primary-foreground/50">
                          ₪{l.price.toFixed(0)} ליום × {dayMultiplier} ימים{l.quantity > 1 ? ` × ${l.quantity}` : ""} =
                        </span>
                      )}
                      ₪{lineTotal.toFixed(0)}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="h-px bg-primary-foreground/20 my-4" />
            {coupon ? (
              <div className="flex items-center justify-between text-sm text-blush mb-3 bg-primary-foreground/10 rounded-xl px-3 py-2">
                <span>
                  <Tag className="h-3.5 w-3.5 inline ml-1" />
                  קופון {coupon.code} · -₪{discount.toFixed(0)}
                </span>
                <button type="button" onClick={removeCoupon} aria-label="הסרת קופון" className="text-blush/80 hover:text-blush">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex gap-2 mb-3">
                <Input
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="קוד קופון"
                  dir="ltr"
                  className="uppercase h-9 bg-primary-foreground/10 border-primary-foreground/20 text-primary-foreground placeholder:text-primary-foreground/50"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={onApplyCoupon}
                  disabled={applyingCoupon || !couponInput.trim()}
                  className="h-9 rounded-full shrink-0 bg-blush text-primary hover:bg-blush-deep"
                >
                  {applyingCoupon ? "בודקת…" : "החל"}
                </Button>
              </div>
            )}
            {creditApplied > 0 && (
              <div className="flex justify-between text-sm text-blush mb-2">
                <span>קרדיט לקוחה</span>
                <span>-₪{creditApplied.toFixed(0)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline">
              <span className="text-primary-foreground/70">סה״כ</span>
              <span className="font-display text-3xl text-blush">₪{finalTotal.toFixed(0)}</span>
            </div>
            {dayMultiplier > 1 && (
              <div className="text-[11px] text-blush/90 mt-1">מבוסס על ₪{subtotal.toFixed(0)} × {dayMultiplier} יח׳ של 24 שעות</div>
            )}
            {creditBalance > 0 && (
              <button
                type="button"
                onClick={() => setUseCredit((v) => !v)}
                className={`w-full mt-3 h-9 rounded-full text-xs font-medium transition-colors ${
                  useCredit ? "bg-blush text-primary" : "bg-transparent border border-blush/50 text-blush"
                }`}
              >
                {useCredit ? "✓ " : ""}השתמשי בקרדיט שלך (₪{creditBalance.toFixed(0)})
              </button>
            )}
            <div className="text-[11px] text-primary-foreground/60 mt-2">מינימום {MIN_PROPS_ORDER}₪ · תשלום מלא בסיום ההזמנה (מזומן/אשראי/העברה/Bit).</div>
            <label className="flex items-start gap-2 text-sm cursor-pointer bg-primary-foreground/10 rounded-2xl p-4 border border-blush/40 mt-4">
              <Checkbox checked={form.terms_accepted} onCheckedChange={(v) => setForm({ ...form, terms_accepted: !!v })} className="mt-0.5" />
              <span className="font-medium">אני מאשר/ת שקראתי את הכללים ואני מסכימה לתנאי ההשכרה *</span>
            </label>
            <MissingList
              onDark
              className="mt-3"
              items={[
                ...(lines.length === 0 ? ["להוסיף לעגלה לפחות אביזר אחד"] : []),
                ...(lines.length > 0 && subtotal < MIN_PROPS_ORDER ? [`להגיע למינימום הזמנה של ₪${MIN_PROPS_ORDER} (חסרים עוד ₪${(MIN_PROPS_ORDER - subtotal).toFixed(0)})`] : []),
                ...(form.contact_phone.trim() && !phoneOk ? ["מספר טלפון תקין (למשל 054-1234567)"] : []),
                ...(!form.session_date ? ["לבחור תאריך איסוף"] : []),
                ...(!form.return_date ? ["לבחור תאריך החזרה"] : []),
                ...(anyUnavailable ? ["חלק מהאביזרים תפוסים בתאריכים שנבחרו — אפשר לשנות תאריכים או להסיר אותם מהעגלה"] : []),
                ...(!form.terms_accepted ? ["לסמן את אישור תנאי ההשכרה (התיבה למעלה)"] : []),
              ]}
            />
            <Button
              type="submit"
              disabled={disabled || busy || !form.terms_accepted || !form.session_date || !form.return_date || anyUnavailable || !phoneOk}
              className="w-full mt-3 rounded-full h-12 bg-blush text-primary hover:bg-blush-deep"
            >
              {busy ? "שולח…" : "אישור הזמנה"}
            </Button>
          </aside>
        </form>
      </section>
      <Footer />
    </div>
  );
}
