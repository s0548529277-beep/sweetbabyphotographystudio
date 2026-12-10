import { familyRoomStatus } from "@/lib/family-room-status";
import { heError } from "@/lib/he-errors";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { ProductImage } from "@/components/ProductImage";
import { GoogleCompleteCard } from "@/components/GoogleCompleteCard";
import { AddEmailCard } from "@/components/AddEmailCard";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { cancelBooking, cancelOrder } from "@/lib/bookings.functions";
import { listActiveSubscriptionPlans, purchaseSubscriptionPass } from "@/lib/subscription-purchase.functions";
import { PayOnlineButton } from "@/components/PayOnlineButton";
import { Package, Calendar as CalIcon, User as UserIcon, FileText, ShoppingBag, IdCard, Upload, Crown } from "lucide-react";

export const Route = createFileRoute("/_authenticated/account")({
  component: Account,
  head: () => ({ meta: [{ title: "הכרטיסייה שלי | Sweetbaby" }] }),
});

const STATUS_HE: Record<string, string> = {
  pending: "ממתין לאישור",
  confirmed: "אושר",
  active: "בהשכרה",
  returned: "הוחזר",
  cancelled: "בוטל",
};

function Account() {
  const { user } = useAuth();
  const { lines: cartLines, subtotal: cartSubtotal, count: cartCount, remove: removeFromCart } = useCart();
  const [profile, setProfile] = useState({ full_name: "", phone: "", discount_code: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const cancelB = useServerFn(cancelBooking);
  const cancelO = useServerFn(cancelOrder);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const doCancelBooking = async (id: string) => {
    if (!confirm("לבטל את השריון?")) return;
    setCancelling(id);
    try { await cancelB({ data: { id } }); toast.success("השריון בוטל"); bookings.refetch(); }
    catch (e) { toast.error(heError(e, "ביטול נכשל")); }
    finally { setCancelling(null); }
  };
  const doCancelOrder = async (id: string) => {
    if (!confirm("לבטל את ההזמנה?")) return;
    setCancelling(id);
    try { await cancelO({ data: { id } }); toast.success("ההזמנה בוטלה"); orders.refetch(); }
    catch (e) { toast.error(heError(e, "ביטול נכשל")); }
    finally { setCancelling(null); }
  };

  const profileQ = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("*").eq("id", user!.id).maybeSingle();
      return data;
    },
    enabled: !!user,
  });

  useEffect(() => {
    if (profileQ.data) {
      setProfile({
        full_name: profileQ.data.full_name ?? "",
        phone: profileQ.data.phone ?? "",
        discount_code: (profileQ.data as any).discount_code ?? "",
        notes: profileQ.data.notes ?? "",
      });
    }
  }, [profileQ.data]);

  const orders = useQuery({
    queryKey: ["my-orders", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orders")
        .select("*, order_items(*, items(image_url))")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user,
  });

  const bookings = useQuery({
    queryKey: ["my-bookings", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select("*")
        .order("session_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user,
  });

  const loyaltyQ = useQuery({
    queryKey: ["my-loyalty", user?.id],
    queryFn: async () => {
      const { data } = await supabase.from("customer_loyalty").select("credit_balance, cashback_percent, fixed_discount_percent").eq("user_id", user!.id).maybeSingle();
      return data;
    },
    enabled: !!user,
  });
  // Default cashback rate for a customer with no customer_loyalty row at
  // all (never admin-overridden) — kept in sync by eye with
  // DEFAULT_CASHBACK_PERCENT in loyalty.ts, which isn't importable here
  // (server-only file). A customer with a row always shows her real,
  // possibly-admin-set percent instead, including 0 if opted out.
  const DEFAULT_CASHBACK_PERCENT = 10;
  const cashbackPercent = loyaltyQ.data ? Number(loyaltyQ.data.cashback_percent) : DEFAULT_CASHBACK_PERCENT;

  // Studio-visit passes (e.g. the 5 or 10-entry card) — admin-issued after
  // a manual bank transfer, or self-purchased by card below, see
  // /admin/subscriptions. Shown here so a customer can see how many
  // entries she has left; active ones with entries remaining also power
  // the "השתמשי בכרטיסייה שלך" toggle in /booking.
  const passesQ = useQuery({
    queryKey: ["my-passes", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subscription_passes" as never)
        .select("*")
        .order("purchased_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as {
        id: string;
        plan_name: string;
        total_entries: number;
        entries_used: number;
        status: string;
        purchased_at: string;
        expires_at: string;
      }[];
    },
    enabled: !!user,
  });

  // Redemption history (which bookings used which pass's entries) for the
  // active passes shown below — fetched once for all of them together.
  const passHistoryQ = useQuery({
    queryKey: ["my-pass-history", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select("id, session_date, start_time, end_time, subscription_pass_id")
        .not("subscription_pass_id", "is", null)
        .neq("status", "cancelled")
        .order("session_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as { id: string; session_date: string; start_time: string; end_time: string; subscription_pass_id: string }[];
    },
    enabled: !!user,
  });

  // ---------- Self-serve pass purchase (card only, paid upfront) ----------
  const fetchPlans = useServerFn(listActiveSubscriptionPlans);
  const doPurchase = useServerFn(purchaseSubscriptionPass);
  const plansQ = useQuery({ queryKey: ["active-subscription-plans"], queryFn: () => fetchPlans({} as any), enabled: !!user });
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [paidConfirmed, setPaidConfirmed] = useState(false);
  const [purchasing, setPurchasing] = useState(false);

  useEffect(() => {
    if (!selectedPlanId && plansQ.data && plansQ.data.length > 0) setSelectedPlanId((plansQ.data[0] as any).id);
  }, [plansQ.data, selectedPlanId]);

  const selectedPlan = (plansQ.data as any[] | undefined)?.find((p) => p.id === selectedPlanId);

  // Arriving from the homepage's "כרטיסיית כניסות" promo via #pass-purchase
  // — scroll straight to the purchase card instead of landing at the top.
  useEffect(() => {
    if (window.location.hash === "#pass-purchase") {
      const t = setTimeout(() => {
        document.getElementById("pass-purchase")?.scrollIntoView({ behavior: "smooth" });
      }, 100);
      return () => clearTimeout(t);
    }
  }, []);

  const submitPurchase = async () => {
    if (!selectedPlanId) return toast.error("נא לבחור חבילה");
    if (!paidConfirmed) return toast.error("נא לאשר שהתשלום בוצע");
    setPurchasing(true);
    try {
      await doPurchase({ data: { plan_id: selectedPlanId } });
      toast.success("הבקשה נשלחה! יישלח אליך מייל אישור ברגע שהכרטיסייה תופעל 🎟️");
      setPaidConfirmed(false);
      passesQ.refetch();
    } catch (e) {
      toast.error(heError(e, "הרכישה נכשלה"));
    } finally {
      setPurchasing(false);
    }
  };

  const save = async () => {
    setBusy(true);
    const { error } = await supabase.from("profiles").upsert({ id: user!.id, ...profile });
    setBusy(false);
    if (error) toast.error(heError(error.message));
    else toast.success("הפרטים נשמרו");
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <section className="container-page py-8 md:py-14 flex-1">
        <div className="text-xs tracking-[0.3em] uppercase text-forest/70 mb-3">My Account</div>
        <h1 className="font-display text-4xl md:text-5xl text-primary mb-6 md:mb-10">הכרטיסייה שלי</h1>

        <div className="grid lg:grid-cols-[380px_1fr] gap-6 md:gap-8">
          <aside className="bg-card rounded-3xl p-5 md:p-7 border border-primary/5 h-fit">
            <div className="flex items-center gap-3 mb-6">
              <div className="h-12 w-12 rounded-full bg-peach text-primary flex items-center justify-center">
                <UserIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-xl text-primary">{profile.full_name || "לקוח/ה חדש/ה"}</div>
                <div className="text-xs text-muted-foreground break-all">{user?.email}</div>
              </div>
            </div>
            {/* Unified "club status" card — credit, cashback rate, and any
                entry passes all in one place, instead of scattered as
                separate raw-number blocks. */}
            <div className="mb-4 rounded-2xl bg-gradient-to-br from-peach/35 via-cream/50 to-[#eef3e9] border border-peach/60 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Crown className="h-4 w-4 text-peach-deep" />
                <span className="font-display text-lg text-primary">סטטוס המועדון שלי</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-white/50 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">קרדיט זמין</div>
                  <div className="font-display text-xl text-primary">₪{Number(loyaltyQ.data?.credit_balance ?? 0).toFixed(0)}</div>
                </div>
                <div className="rounded-xl bg-white/50 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">קאשבק על הזמנות</div>
                  <div className="font-display text-xl text-primary">{cashbackPercent}%</div>
                </div>
              </div>

              {Number(loyaltyQ.data?.fixed_discount_percent ?? 0) > 0 && (
                <div className="mt-3 rounded-xl bg-white/50 px-3 py-2 flex items-center justify-between">
                  <span className="text-[11px] text-muted-foreground">הנחה קבועה שלך</span>
                  <span className="font-display text-lg text-primary">
                    {loyaltyQ.data!.fixed_discount_percent}% הנחה אוטומטית
                  </span>
                </div>
              )}

              {(passesQ.data?.length ?? 0) > 0 && (
                <div className="mt-3 pt-3 border-t border-primary/10 space-y-3">
                  <div className="text-[11px] text-muted-foreground">כרטיסיית כניסות</div>
                  {passesQ.data!.map((p) => {
                    const pending = p.status === "pending_approval";
                    const expired = new Date(p.expires_at) < new Date();
                    const usedUp = p.entries_used >= p.total_entries;
                    const inactive = !pending && (p.status === "cancelled" || expired || usedUp);
                    const history = (passHistoryQ.data ?? []).filter((b) => b.subscription_pass_id === p.id);
                    if (pending) {
                      return (
                        <div key={p.id} className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-sm text-primary">{p.plan_name} · ממתינה לאישור</span>
                            <span className="text-xs text-muted-foreground">⏳</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            הבקשה התקבלה — יישלח אליך מייל ברגע שהכרטיסייה תאושר ותופעל.
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div key={p.id} className={`space-y-1.5 ${inactive ? "opacity-50" : ""}`}>
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-primary">
                            {p.plan_name}
                            {p.status === "cancelled" ? " · בוטלה" : expired ? " · פג תוקף" : usedUp ? " · נוצלה" : ""}
                          </span>
                          <span className="font-display text-lg text-primary">{Math.max(0, p.total_entries - p.entries_used)} / {p.total_entries}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">בתוקף עד {new Date(p.expires_at).toLocaleDateString("he-IL")}</div>
                        {history.length > 0 && (
                          <div className="text-[11px] text-muted-foreground space-y-0.5 pt-1 border-t border-primary/5">
                            {history.map((b) => (
                              <div key={b.id}>
                                שומש ב-{new Date(b.session_date).toLocaleDateString("he-IL")} · {String(b.start_time).slice(0, 5)}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="space-y-3">
              <div><Label>שם מלא</Label><Input value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} className="mt-1" /></div>
              <div><Label>טלפון</Label><Input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className="mt-1" dir="ltr" /></div>
              <div><Label>קוד הנחה (אם יש)</Label><Input value={profile.discount_code} onChange={(e) => setProfile({ ...profile, discount_code: e.target.value })} className="mt-1" dir="ltr" placeholder="קוד קופון" /></div>
              <div><Label>הערות</Label><Textarea rows={2} value={profile.notes} onChange={(e) => setProfile({ ...profile, notes: e.target.value })} className="mt-1" /></div>
              <Button onClick={save} disabled={busy} className="w-full rounded-full mt-2">שמור שינויים</Button>
            </div>
          </aside>

          <div className="space-y-8">
            <GoogleCompleteCard phone={profile.phone} onPhoneSaved={(p: string) => setProfile((x) => ({ ...x, phone: p }))} />
            <AddEmailCard />

            {/* Self-serve pass purchase — card only, paid in full upfront.
                Same trust-then-verify model as every other payment on this
                site (no real payment-gateway API exists anywhere here): the
                pass activates on the customer's own "I paid" confirmation,
                tagged for the admin to reconcile against her Takbull
                dashboard — see purchaseSubscriptionPass's own comment. */}
            {(plansQ.data?.length ?? 0) > 0 && (
              <div id="pass-purchase" className="bg-card rounded-3xl p-5 md:p-7 border border-primary/5 scroll-mt-28">
                <div className="flex items-center gap-2 mb-4">
                  <IdCard className="h-5 w-5 text-peach-deep" />
                  <h2 className="font-display text-xl text-primary">רכישת כרטיסייה</h2>
                </div>
                <div className="grid sm:grid-cols-2 gap-4 items-start">
                  <div className="space-y-3">
                    <div>
                      <Label>בחרי חבילה</Label>
                      <select
                        className="mt-1 h-11 md:h-10 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm"
                        value={selectedPlanId}
                        onChange={(e) => setSelectedPlanId(e.target.value)}
                      >
                        {(plansQ.data as any[]).map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} — {p.total_entries} כניסות · ₪{Number(p.price).toFixed(0)} · בתוקף {p.validity_months} חודשים
                          </option>
                        ))}
                      </select>
                    </div>
                    {selectedPlan && (
                      <PayOnlineButton
                        className="w-full"
                        label={`תשלום באשראי · ₪${Number(selectedPlan.price).toFixed(0)}`}
                        note="החלון נפתח בתוך האתר. התשלום באשראי בלבד, מראש על כל הכניסות."
                      />
                    )}
                  </div>
                  <div className="space-y-3">
                    <label className="flex items-start gap-2 p-3 rounded-2xl border border-border bg-cream/30 cursor-pointer text-sm">
                      <input
                        type="checkbox"
                        checked={paidConfirmed}
                        onChange={(e) => setPaidConfirmed(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-primary"
                      />
                      <span className="text-muted-foreground">אני מאשרת שביצעתי את התשלום באשראי דרך הכפתור למעלה.</span>
                    </label>
                    <Button onClick={submitPurchase} disabled={purchasing || !paidConfirmed} className="w-full rounded-full gap-2">
                      <Upload className="h-4 w-4" /> {purchasing ? "שולחת…" : "שליחת בקשה להפעלה"}
                    </Button>
                    <p className="text-[11px] text-muted-foreground text-center">
                      הבקשה תיבדק על ידי הצוות — יישלח אליך מייל אישור ברגע שהכרטיסייה תופעל.
                    </p>
                  </div>
                </div>
              </div>
            )}
            {/* Current cart */}

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="font-display text-2xl md:text-3xl text-primary flex items-center gap-2">
                  <ShoppingBag className="h-6 w-6" /> הסל שלי
                </h2>
                {cartCount > 0 && (
                  <Link to="/cart"><Button className="rounded-full">מעבר לסל ({cartCount})</Button></Link>
                )}
              </div>
              {cartLines.length === 0 ? (
                <div className="bg-cream/60 rounded-3xl p-8 text-center border border-primary/10">
                  <ShoppingBag className="h-7 w-7 text-primary/40 mx-auto mb-2" />
                  <div className="text-muted-foreground text-sm">הסל כרגע ריק. <Link to="/rental-catalog" className="text-forest underline underline-offset-4">גלי את הקטלוג</Link></div>
                </div>
              ) : (
                <div className="bg-card rounded-2xl p-4 md:p-5 border border-primary/5 space-y-3">
                  {cartLines.map((l) => (
                    <div key={l.id} className="flex items-center gap-3">
                      <div className="h-14 w-14 rounded-xl overflow-hidden bg-cream shrink-0">
                        <ProductImage imageUrl={l.image_url} alt={l.name} fallbackClassName="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-display text-sm text-primary truncate">{l.name}</div>
                        <div className="text-xs text-muted-foreground">מק״ט {l.sku} · ₪{l.price} × {l.quantity}</div>
                      </div>
                      <div className="font-display text-peach-deep">₪{(l.price * l.quantity).toFixed(0)}</div>
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => removeFromCart(l.id)}>הסירי</Button>
                    </div>
                  ))}
                  <div className="pt-3 border-t border-primary/5 flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">סכום ביניים</span>
                    <span className="font-display text-2xl text-primary">₪{cartSubtotal.toFixed(0)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Studio bookings */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="font-display text-2xl md:text-3xl text-primary flex items-center gap-2">
                  <CalIcon className="h-6 w-6" /> השכרת סטודיו
                </h2>
                <Link to="/studio-rental"><Button variant="outline" className="rounded-full">שריון חדש</Button></Link>
              </div>
              {bookings.isLoading ? (
                <div className="text-muted-foreground">טוען…</div>
              ) : (bookings.data?.length ?? 0) === 0 ? (
                <div className="bg-cream/60 rounded-3xl p-6 text-center border border-primary/10 text-sm text-muted-foreground">
                  אין עדיין שריוני סטודיו.
                </div>
              ) : (
                <div className="space-y-3">
                  {bookings.data!.map((b: any) => (
                    <div key={b.id} className="bg-card rounded-2xl p-4 md:p-5 border border-primary/5 flex flex-wrap justify-between gap-3">
                      <div>
                        <div className="font-display text-lg text-primary">
                          {new Date(b.session_date).toLocaleDateString("he-IL")} · {String(b.start_time).slice(0,5)}–{String(b.end_time).slice(0,5)}
                        </div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {b.package === "morning" ? "מבצע ניו-בורן 3 שעות" : `${b.slots} חצאי שעות`} · סטטוס: {STATUS_HE[b.status] ?? b.status}
                        </div>
                        {(() => {
                          const fr = familyRoomStatus(b);
                          return fr ? (
                            <div className={`text-xs mt-1 ${fr.kind === "none" ? "text-muted-foreground" : "text-primary/80"}`}>
                              🛋 חדר משפחה (פינת קפה ושירותים): {fr.text}
                            </div>
                          ) : null;
                        })()}
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="font-display text-2xl text-peach-deep">₪{Number(b.price).toFixed(0)}</div>
                        {(b.status === "pending" || b.status === "confirmed") && (
                          <Link to="/edit-order" search={{ kind: "booking", id: b.id }}>
                            <Button variant="outline" size="sm" className="rounded-full text-xs">עריכה</Button>
                          </Link>
                        )}
                        {b.status === "pending" && (
                          <Button variant="outline" size="sm" className="rounded-full text-xs" disabled={cancelling === b.id} onClick={() => doCancelBooking(b.id)}>
                            {cancelling === b.id ? "מבטל…" : "ביטול"}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl md:text-3xl text-primary">היסטוריית הזמנות אביזרים</h2>
              <Link to="/rental-catalog"><Button variant="outline" className="rounded-full">הזמנה חדשה</Button></Link>
            </div>



            {orders.isLoading ? (
              <div className="text-muted-foreground">טוען…</div>
            ) : (orders.data?.length ?? 0) === 0 ? (
              <div className="bg-cream/60 rounded-3xl p-6 md:p-10 text-center border border-primary/10">
                <Package className="h-8 w-8 text-primary/40 mx-auto mb-3" />
                <div className="font-display text-2xl text-primary">אין עדיין הזמנות</div>
                <p className="text-muted-foreground text-sm mt-1 mb-6">התחילו לגלות את הקטלוג.</p>
                <Link to="/rental-catalog"><Button className="rounded-full">לקטלוג</Button></Link>
              </div>
            ) : (
              orders.data!.map((o: any) => (
                <div key={o.id} className="bg-card rounded-2xl p-4 md:p-6 border border-primary/5">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <div className="font-display text-xl text-primary">הזמנה #{o.id.slice(0, 8)}</div>
                      <div className="text-xs text-muted-foreground flex items-center gap-1 mt-1">
                        <CalIcon className="h-3 w-3" /> {new Date(o.created_at).toLocaleDateString("he-IL")}
                        {o.scheduled_date && <> · צילום {new Date(o.scheduled_date).toLocaleDateString("he-IL")}</>}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <Badge variant="secondary" className="rounded-full">{STATUS_HE[o.status] ?? o.status}</Badge>
                      <div className="font-display text-2xl text-peach-deep">₪{Number(o.total).toFixed(0)}</div>
                      {(o.status === "pending" || o.status === "confirmed") && (
                        <Link to="/edit-order" search={{ kind: "order", id: o.id }}>
                          <Button variant="outline" size="sm" className="rounded-full text-xs">עריכה</Button>
                        </Link>
                      )}
                      {o.status === "pending" && (
                        <Button variant="outline" size="sm" className="rounded-full text-xs" disabled={cancelling === o.id} onClick={() => doCancelOrder(o.id)}>
                          {cancelling === o.id ? "מבטל…" : "ביטול"}
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="text-sm text-muted-foreground flex flex-wrap gap-x-4 gap-y-2">
                    {o.order_items?.map((oi: any) => (
                      <span key={oi.id} className="flex items-center gap-1.5">
                        {oi.items?.image_url ? (
                          <img src={oi.items.image_url} alt="" className="h-7 w-7 rounded-md object-cover shrink-0" />
                        ) : (
                          <span className="h-7 w-7 rounded-md bg-cream shrink-0" />
                        )}
                        {oi.item_name} × {oi.quantity}
                      </span>
                    ))}
                  </div>
                  <div className="mt-4 pt-4 border-t border-primary/5 flex justify-end">
                    <Link
                      to="/orders/$id/receipt"
                      params={{ id: o.id }}
                      className="inline-flex items-center gap-2 text-sm text-forest hover:text-primary"
                    >
                      <FileText className="h-4 w-4" />
                      צפייה / הורדת אישור הזמנה (PDF)
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
      <Footer />
    </div>
  );
}
