import { heError } from "@/lib/he-errors";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ArrivalDirections } from "@/components/ArrivalDirections";import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { EmailDatalist } from "@/components/EmailDatalist";
import { useAuth } from "@/lib/auth";
import { useProfilePrefill } from "@/hooks/use-profile";
import { saveContactHandoff } from "@/lib/contact-handoff";

import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import {
  placeBooking,
  placeRecurringBooking,
  priceForBooking,
  qualifiesForNewbornPackage,
  isNewbornWindow,
  sessionTypeFromIntakeRow,
  NEWBORN_PACKAGE_NO_STACK,
  NEWBORN_PACKAGE_ONLY_NEWBORN,
  GUIDANCE_FEES,
  GUIDANCE_LABELS,
  FIRST_HOUR_PRICE,
} from "@/lib/bookings.functions";
import { checkItemsAvailability } from "@/lib/orders.functions";
import { getStudioDayBusy } from "@/lib/studio-availability.functions";
import { joinWaitlist } from "@/lib/waitlist.functions";

import { toast } from "sonner";
import { he } from "date-fns/locale";
import { Lock, Clock, Sparkles, CalendarDays, Package, X, Search, BellRing } from "lucide-react";
import { useCatalogItems, type CatalogItem } from "@/lib/catalog";
import { GuestContinueButton } from "@/components/GuestContinueButton";
import { saveBookingProgress, clearBookingProgress } from "@/lib/booking-draft";
import { BackButton, MissingList } from "@/components/FlowHelpers";
import { FlowProgress, STUDIO_FLOW_STEPS } from "@/components/FlowProgress";



type CatItem = CatalogItem;

function toLocalISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
export const Route = createFileRoute("/booking")({
  component: Booking,
  head: () => ({
    meta: [
      { title: "שריון סטודיו | Sweetbaby" },
      { name: "description", content: "שריינו סטודיו צילום בבית שמש — Sweetbaby מציעה יומן פתוח ומחירון שקוף לצילומי ניוברן ומשפחה." },
      { property: "og:title", content: "שריון סטודיו | Sweetbaby" },
      { property: "og:description", content: "שריינו סטודיו צילום בבית שמש — יומן פתוח ומחירון שקוף." },
      { property: "og:url", content: "https://sweetbabyphoto.shop/booking" },
    ],
    links: [{ rel: "canonical", href: "https://sweetbabyphoto.shop/booking" }],
  }),
});

function slotsForDate(d: Date, closures: { date: string; closed: boolean; open_time: string | null; close_time: string | null }[]): string[] {
 const iso = toLocalISODate(d);
  const closure = closures.find((c) => c.date === iso);
  const day = d.getDay();
  let openMin = 8 * 60;
  let closeMin = 23 * 60;
  if (day === 5) closeMin = 15 * 60;
  if (day === 6) openMin = 20 * 60;
  if (closure) {
    if (closure.closed) return [];
    if (closure.open_time) { const [h, m] = closure.open_time.split(":").map(Number); openMin = h * 60 + m; }
    if (closure.close_time) { const [h, m] = closure.close_time.split(":").map(Number); closeMin = h * 60 + m; }
  }
  const out: string[] = [];
  for (let t = openMin; t < closeMin; t += 30) {
    out.push(`${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`);
  }
  return out;
}

type Booking = { start_time: string; end_time: string };

function overlaps(slotStart: string, slotSlots: number, existing: Booking[]) {
  const [h, m] = slotStart.split(":").map(Number);
  const s = h * 60 + m;
  const e = s + slotSlots * 30;
  for (const b of existing) {
    const [bh, bm] = String(b.start_time).split(":").map(Number);
    const [eh, em] = String(b.end_time).split(":").map(Number);
    const bs = bh * 60 + bm;
    const be = eh * 60 + em;
    if (s < be && e > bs) return true;
  }
  return false;
}

// Group slots by daypart for readability.
function groupSlots(list: string[]) {
  const morning: string[] = [];
  const afternoon: string[] = [];
  const evening: string[] = [];
  for (const s of list) {
    const h = Number(s.slice(0, 2));
    if (h < 12) morning.push(s);
    else if (h < 17) afternoon.push(s);
    else evening.push(s);
  }
  return { morning, afternoon, evening };
}

function Booking() {
  const { user } = useAuth();
  const profile = useProfilePrefill();
  const nav = useNavigate();
  const place = useServerFn(placeBooking);
  const placeRecurring = useServerFn(placeRecurringBooking);
  const checkAvail = useServerFn(checkItemsAvailability);
  const dayBusy = useServerFn(getStudioDayBusy);
  const joinWl = useServerFn(joinWaitlist);
  const [wlName, setWlName] = useState("");
  const [wlPhone, setWlPhone] = useState("");
  const [wlEmail, setWlEmail] = useState("");
  const [wlBusy, setWlBusy] = useState(false);
  const [wlJoined, setWlJoined] = useState(false);

  // Live catalog — reflects edits made in /admin/items right away.
  const ALL_PROPS: CatItem[] = useCatalogItems();
  // Defaults to today so the calendar/time-picker show real availability
  // immediately on page load, instead of an empty "pick a date" state.
  const [date, setDate] = useState<Date | undefined>(() => new Date());
  const [existing, setExisting] = useState<Booking[]>([]);
  const [closures, setClosures] = useState<{ date: string; closed: boolean; open_time: string | null; close_time: string | null }[]>([]);
  const [startTime, setStartTime] = useState<string | null>(null);
  const [slots, setSlots] = useState(2);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");

  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [reservedSkus, setReservedSkus] = useState<string[]>([]);
  const [propQuery, setPropQuery] = useState("");
  const [showPropPicker, setShowPropPicker] = useState(false);
  const [propAvail, setPropAvail] = useState<Record<string, { available: number }> | null>(null);
  const [propAvailLoading, setPropAvailLoading] = useState(false);

  // Live prop availability for the chosen date — same source of truth as the
  // rental-catalog / checkout inventory (items + item_availability).
  // Arrived straight from the /studio-rental questionnaire: open at the top and show that step 1 is done (no sudden jump).
  const [intakeJustDone, setIntakeJustDone] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem("sb_intake_just_done")) {
        sessionStorage.removeItem("sb_intake_just_done");
        setIntakeJustDone(true);
      }
    } catch { /* ignore */ }
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    if (!date) { setPropAvail(null); return; }
    const iso = toLocalISODate(date);
    let cancelled = false;
    setPropAvailLoading(true);
    checkAvail({ data: { skus: ALL_PROPS.map((p) => p.sku), from: iso, to: iso } })
      .then((r) => { if (!cancelled) setPropAvail(r); })
      .catch(() => { if (!cancelled) setPropAvail(null); })
      .finally(() => { if (!cancelled) setPropAvailLoading(false); });
    return () => { cancelled = true; };
  }, [date, checkAvail, ALL_PROPS]);

  // Drop props that became unavailable for the newly picked date.
  useEffect(() => {
    if (!propAvail) return;
    setReservedSkus((prev) => {
      const next = prev.filter((s) => (propAvail[s]?.available ?? 0) > 0);
      if (next.length !== prev.length) toast.info("חלק מהאביזרים ששוריינו תפוסים בתאריך שנבחר והוסרו מהרשימה.");
      return next.length === prev.length ? prev : next;
    });
  }, [propAvail]);

  // Prefill contact details from the customer's personal area.
  useEffect(() => {
    if (!profile.loaded) return;
    setContactName((v) => v || profile.fullName);
    setContactPhone((v) => v || profile.phone);
    setContactEmail((v) => v || (user?.email ?? ""));
  }, [profile.loaded, profile.fullName, profile.phone, user]);



  const filteredProps = useMemo(() => {
    const q = propQuery.trim().toLowerCase();
    if (!q) return ALL_PROPS.slice(0, 40);
    return ALL_PROPS.filter((p) =>
      p.sku.includes(q) || (p.name || "").toLowerCase().includes(q) || (p.alt || "").toLowerCase().includes(q),
    ).slice(0, 60);
  }, [propQuery, ALL_PROPS]);
  const toggleSku = (sku: string) =>
    setReservedSkus((prev) =>
      prev.includes(sku) ? prev.filter((s) => s !== sku) : prev.length >= 20 ? prev : [...prev, sku],
    );

  useEffect(() => {
    supabase.from("studio_closures").select("*").then(({ data }) => setClosures((data as typeof closures) ?? []));
  }, []);

  useEffect(() => {
    if (!date) return;
    const iso = toLocalISODate(date);
    let cancelled = false;
    // Busy time = app bookings + real Google Calendar events (prop pickups are
    // marked "free" there, so they never block the studio).
    dayBusy({ data: { date: iso } })
      .then((rows: Booking[]) => { if (!cancelled) setExisting(rows); })
      .catch(async () => {
        const { data: rows } = await supabase
          .from("booking_busy_slots" as never)
          .select("start_time, end_time")
          .eq("session_date", iso);
        if (!cancelled) setExisting(((rows as unknown) as Booking[]) ?? []);
      });
    setStartTime(null);
    return () => { cancelled = true; };
  }, [date, dayBusy]);


  const daySlots = useMemo(() => (date ? slotsForDate(date, closures) : []), [date, closures]);
  const grouped = useMemo(() => groupSlots(daySlots), [daySlots]);
  // A date with active hours but every single slot already taken — the
  // moment to offer the waitlist instead of just a dead-end grid of
  // crossed-out buttons.
  const dayFullyBooked = useMemo(
    () => daySlots.length > 0 && daySlots.every((s) => overlaps(s, 1, existing)),
    [daySlots, existing],
  );


  const guidanceKey = (profile.guidance && profile.guidance in GUIDANCE_FEES ? profile.guidance : "basic") as keyof typeof GUIDANCE_FEES;
  const guidanceFee = GUIDANCE_FEES[guidanceKey] ?? 0;

  // A personal negotiated hourly rate (admin-set for this customer, see
  // /admin/clients) replaces the standard price list entirely if present —
  // fetched alongside credit_balance so the preview matches what the
  // server will actually charge.
  // Remember the hour she picked (and her details) so the chat bot can help finish if she gets stuck.
  useEffect(() => {
    if (!date || !startTime) return;
    saveBookingProgress({ date: toLocalISODate(date), time: startTime, hours: slots / 2, name: contactName, phone: contactPhone, email: contactEmail });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, startTime, slots, contactName, contactPhone, contactEmail]);
  const [customHourlyRate, setCustomHourlyRate] = useState<number | null>(null);

  // Studio-visit pass (e.g. the 5 or 10-entry card) — covers the first hour
  // if the customer has an active pass with entries left (admin-issued, or
  // self-purchased by card on /account; see /admin/subscriptions).
  // Deduction order mirrors the server (placeBooking): coupon, then pass,
  // then credit — so this preview matches what actually gets charged.
  // Fetched (and hasActivePass derived) before basePrice below, since an
  // active pass suppresses a personal negotiated rate entirely, on every
  // booking, regardless of whether this specific booking draws from it.
  const [passRows, setPassRows] = useState<{ total_entries: number; entries_used: number; expires_at: string }[]>([]);
  const [usePass, setUsePass] = useState(false);
  useEffect(() => {
    if (!user) { setPassRows([]); return; }
    supabase
      .from("subscription_passes" as never)
      .select("total_entries, entries_used, expires_at")
      .eq("user_id", user.id)
      .eq("status", "active")
      .then(({ data }) => {
        setPassRows((data ?? []) as unknown as { total_entries: number; entries_used: number; expires_at: string }[]);
      });
  }, [user]);
  const hasActivePass = passRows.some(
    (p) => Number(p.entries_used) < Number(p.total_entries) && new Date(p.expires_at) >= new Date(),
  );
  // Only a pass whose validity actually covers the CHOSEN session date can
  // be redeemed for it — a booking is often made well ahead of the session.
  const sessionDateStr = date ? toLocalISODate(date) : null;
  const passesUsableForThisDate = passRows.filter(
    (p) =>
      Number(p.entries_used) < Number(p.total_entries) &&
      sessionDateStr &&
      sessionDateStr <= String(p.expires_at).slice(0, 10),
  );
  const passRemaining =
    passesUsableForThisDate.length > 0
      ? passesUsableForThisDate.reduce((sum, p) => sum + Math.max(0, Number(p.total_entries) - Number(p.entries_used)), 0)
      : null;
  const passExpiryLabel = passesUsableForThisDate[0]
    ? new Date(passesUsableForThisDate[0].expires_at).toLocaleDateString("he-IL")
    : null;

  // The shoot type she chose in the coordination questionnaire (latest one, still valid): the newborn
  // 3-hour package is ONLY for "ניו-בורן" (owner, 2026-12-07). Same rule runs on the server in placeBooking.
  const [intakeSessionType, setIntakeSessionType] = useState("");
  useEffect(() => {
    if (!user) { setIntakeSessionType(""); return; }
    let cancelled = false;
    (supabase as any)
      .from("studio_intake_forms")
      .select("payload, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data, error }: any) => {
        if (cancelled || error) return;
        setIntakeSessionType(sessionTypeFromIntakeRow(data?.[0]));
      });
    return () => { cancelled = true; };
  }, [user]);
  const newbornPackage = !!startTime && qualifiesForNewbornPackage(slots, startTime, intakeSessionType);
  // Hours fit the package but the shoot type is not newborn → explain why the price is the regular one.
  const packageHoursOnly = !!startTime && !newbornPackage && isNewbornWindow(slots, startTime) && !(customHourlyRate && !hasActivePass);

  const basePrice = useMemo(() => {
    if (!startTime) return 0;
    try { return priceForBooking(slots, startTime, hasActivePass ? null : customHourlyRate, newbornPackage); } catch { return 0; }
  }, [startTime, slots, customHourlyRate, hasActivePass, newbornPackage]);
  const price = basePrice > 0 ? basePrice + guidanceFee : 0;
  // Newborn 3-hour package (fixed final price) — no coupon / pass / credit / cashback on it,
  // unless a personal hourly rate replaces the whole price list (then it is not the package).
  const isPackage = newbornPackage && !(customHourlyRate && !hasActivePass);

  // Discount code (e.g. BYBY10 / SWEETBABY10 → 10%)
  const [coupon, setCoupon] = useState("");
  const [couponOff, setCouponOff] = useState(0);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);

  // Store credit from the customer's cashback loyalty balance (admin-enrolled only).
  const [creditBalance, setCreditBalance] = useState(0);
  const [useCredit, setUseCredit] = useState(false);
  const [canBookRecurring, setCanBookRecurring] = useState(false);
  useEffect(() => {
    if (!user) { setCreditBalance(0); setCustomHourlyRate(null); setCanBookRecurring(false); return; }
    supabase
      .from("customer_loyalty" as never)
      .select("credit_balance, custom_hourly_rate, can_book_recurring")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        const row = data as unknown as { credit_balance?: number; custom_hourly_rate?: number | null; can_book_recurring?: boolean } | null;
        setCreditBalance(Number(row?.credit_balance ?? 0));
        setCustomHourlyRate(row?.custom_hourly_rate ? Number(row.custom_hourly_rate) : null);
        setCanBookRecurring(!!row?.can_book_recurring);
      });
  }, [user]);

  const afterCoupon = isPackage ? price : Math.max(0, price - couponOff);
  const passApplied = !isPackage && usePass && passRemaining ? Math.min(afterCoupon, FIRST_HOUR_PRICE) : 0;
  const afterPass = Math.max(0, afterCoupon - passApplied);
  // Store credit isn't redeemable while a pass is active — any balance
  // earned before the pass opened is preserved, just not spendable yet.
  const creditApplied = !isPackage && useCredit && !hasActivePass ? Math.min(creditBalance, afterPass) : 0;
  const finalPrice = Math.max(0, afterPass - creditApplied);

  const applyCoupon = async () => {
    const code = coupon.trim().toUpperCase();
    if (!code) return;
    if (price <= 0) { setCouponMsg("בחרי קודם תאריך ושעה"); return; }
    if (isPackage) { setCouponOff(0); setCouponMsg(NEWBORN_PACKAGE_NO_STACK); return; }
    const { data } = await supabase
      .from("coupons")
      .select("code, discount_percent, discount_amount, active, expires_at, single_use, redeemed_at")
      .eq("code", code)
      .maybeSingle();
    if (data?.single_use && data.redeemed_at) { setCouponOff(0); setCouponMsg("הקוד כבר נוצל בעבר"); return; }
    const valid = data && data.active && (!data.expires_at || new Date(data.expires_at) > new Date());
    if (!valid) { setCouponOff(0); setCouponMsg("קוד לא תקף"); return; }
    const off = Math.min(
      price,
      Math.round((price * (Number(data!.discount_percent) || 0)) / 100 + (Number(data!.discount_amount) || 0)),
    );
    setCouponOff(off);
    setCouponMsg(`הקוד הופעל · הנחה ₪${off}`);
  };

  const endTimeStr = useMemo(() => {
    if (!startTime) return null;
    const [h, m] = startTime.split(":").map(Number);
    const endMin = h * 60 + m + slots * 30;
    return `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;
  }, [startTime, slots]);

  // Recurring weekly series: same day-of-week/time, once a week, for
  // several weeks booked in one action — for a customer with a standing
  // weekly need instead of booking each week separately. Coupon/credit/pass
  // aren't offered in this mode (kept simple — see placeRecurringBooking).
  const [recurring, setRecurring] = useState(false);
  const [recurWeeks, setRecurWeeks] = useState(4);

  const emailOk = /^\S+@\S+\.\S+$/.test(contactEmail.trim());
  const canBook = date && startTime && slots >= 2 && contactName && contactPhone && emailOk && user;
  // Exactly what is still missing — shown next to the (inactive) continue button.
  const missing: string[] = [
    ...(!date ? ["לבחור תאריך ביומן"] : []),
    ...(!startTime ? ["לסמן שעת התחלה פנויה"] : []),
    ...(slots < 2 ? ["לבחור משך של שעה לפחות"] : []),
    ...(!contactName.trim() ? ["למלא שם מלא"] : []),
    ...(!contactPhone.trim() ? ["למלא מספר טלפון"] : []),
    ...(!emailOk ? ["למלא אימייל תקין (אליו נשלח האישור והתזכורות)"] : []),
    ...(!user ? ["להתחבר או להמשיך כאורחת"] : []),
  ];

  useEffect(() => {
    setWlJoined(false);
  }, [date]);

  const submitWaitlist = async () => {
    if (!date || !wlName.trim() || !wlPhone.trim()) return;
    setWlBusy(true);
    try {
      await joinWl({ data: { session_date: toLocalISODate(date), full_name: wlName.trim(), phone: wlPhone.trim(), email: wlEmail.trim() || undefined } });
      setWlJoined(true);
      toast.success("נרשמת לרשימת ההמתנה — נודיע לך אם יתפנה מקום");
    } catch (e) {
      toast.error(heError(e, "ההצטרפות נכשלה, נסי שוב"));
    } finally {
      setWlBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !startTime) return;
    setBusy(true);
    saveContactHandoff({ fullName: contactName, phone: contactPhone });
    try {
      if (recurring) {
        const res = await placeRecurring({
          data: {
            start_date: toLocalISODate(date),
            start_time: startTime,
            slots,
            weeks: recurWeeks,
            contact_name: contactName,
            contact_phone: contactPhone,
            contact_email: contactEmail.trim(),
            notes,
            guidance: guidanceKey,
            session_type: intakeSessionType || null,
            terms_accepted: true as const,
          },
        });
        if (res.skipped.length > 0) {
          toast.success(`נקבעו ${res.created.length} מתוך ${recurWeeks} מפגשים — ${res.skipped.length} תאריכים היו תפוסים ולא נקבעו.`);
        } else {
          toast.success(`נקבעו כל ${res.created.length} המפגשים בסדרה! עוד רגע נשלים את התשלום.`);
        }
        nav({ to: "/account" });
        return;
      }

      const res = await place({
        data: {
         session_date: toLocalISODate(date),
          start_time: startTime,
          slots,
          contact_name: contactName,
          contact_phone: contactPhone,
          contact_email: contactEmail.trim(),

          notes,
          reserved_items: reservedSkus,
          guidance: guidanceKey,
          session_type: intakeSessionType || null,
          coupon: !isPackage && coupon.trim() ? coupon.trim().toUpperCase() : null,
          use_pass: passApplied > 0 ? true : undefined,
          use_credit: creditApplied > 0 ? creditApplied : undefined,

          terms_accepted: true as const,
        },
      });
      clearBookingProgress();
      toast.success("הבקשה נשלחה! התאריך שמור לך לשעה — נשלים את התשלום עכשיו כדי לשריין אותו סופית.");
      nav({ to: "/deposit/$type/$id", params: { type: "booking", id: res.id } });
    } catch (err) {
      toast.error(heError(err, "שגיאה בשריון"));
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-[#f8ede4]">
        <Header />
        <section className="container-page py-24 flex-1" dir="rtl">
          <div className="max-w-md mx-auto mb-4 text-[#2d3d2b]">
            <BackButton fallback="/studio-rental" />
          </div>
          <div className="max-w-md mx-auto mb-5">
            <FlowProgress steps={STUDIO_FLOW_STEPS} current={2} onStepClick={() => nav({ to: "/studio-rental" })} />
          </div>
          <div className="max-w-md mx-auto text-center bg-white rounded-3xl p-10 border border-[#2d3d2b]/10 shadow-sm">
            <Lock className="h-8 w-8 text-[#6b8a63] mx-auto mb-3" />
            <h2 className="font-display text-3xl text-[#2d3d2b] mb-2">התחברות או מצב אורח</h2>
            <p className="text-[#2d3d2b]/60 text-sm mb-6">אפשר להתחבר לחשבון, או להמשיך לשריון ללא הרשמה.</p>
            <Link to="/auth" search={{ redirect: "/booking" }}>
              <Button className="rounded-full w-full bg-[#2d3d2b] hover:bg-[#1f2b1e] text-[#f8ede4]">התחברות</Button>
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

  const dayName = date?.toLocaleDateString("he-IL", { weekday: "long" });

  return (
    <div className="min-h-screen flex flex-col bg-[#f8ede4]" dir="rtl">
      <Header />
      <section className="container-page py-10 md:py-14 flex-1">
        <div className="mb-5 text-[#2d3d2b]">
          <BackButton fallback="/studio-rental" label="חזרה לפרטי הסטודיו" />
        </div>
        <div className="max-w-3xl mb-6">
          <FlowProgress steps={STUDIO_FLOW_STEPS} current={2} onStepClick={() => nav({ to: "/studio-rental" })} />
          {intakeJustDone && (
            <div role="status" className="mt-4 rounded-2xl border border-[#6b8a63]/40 bg-[#eef4ea] px-4 py-3 text-sm text-[#2d3d2b]">
              ✓ השאלון וההסכם נשמרו. עכשיו בוחרות תאריך ושעה פנויים ביומן.
            </div>
          )}
        </div>
        {/* Header */}
        <div className="max-w-3xl mb-8">
          <div className="inline-flex items-center gap-2 text-[10px] tracking-[0.32em] uppercase text-[#6b8a63] mb-3">
            <CalendarDays className="h-3.5 w-3.5" /> Studio Booking
          </div>
          <h1 className="font-display text-4xl md:text-5xl text-[#2d3d2b] leading-tight">
            שריון <em className="not-italic text-[#6b8a63]">היומן</em>
          </h1>
          <p className="mt-3 text-sm md:text-base text-[#2d3d2b]/70 max-w-2xl">
            בחרי תאריך, סמני שעה פנויה, וקבעי את משך השריון. השריון נכנס אוטומטית ליומן.
          </p>
        </div>

        <form onSubmit={submit} className="grid lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)_320px] gap-5 items-start">
          {/* Calendar */}
          <div className="bg-white rounded-2xl border border-[#2d3d2b]/8 p-3 shadow-sm">
            <Calendar
              mode="single"
              selected={date}
              onSelect={setDate}
              locale={he}
              disabled={(d) => d < new Date(new Date().setHours(0, 0, 0, 0))}
              className="rounded-xl"
            />
          </div>

          {/* Time picker */}
          <div className="bg-white rounded-2xl border border-[#2d3d2b]/8 p-5 md:p-6 shadow-sm">
            <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
              <h2 className="font-display text-2xl text-[#2d3d2b]">בחירת שעה</h2>
              {date && (
                <div className="text-xs text-[#2d3d2b]/60">
                  {dayName} · {date.toLocaleDateString("he-IL", { day: "numeric", month: "long" })}
                </div>
              )}
            </div>
            <p className="text-xs text-[#2d3d2b]/55 mb-4">
              מינימום שעה (2 חצאי שעות). שעה ראשונה 180 ₪, כל שעה נוספת 100 ₪.
            </p>

            {!date && (
              <div className="text-[#2d3d2b]/50 text-sm py-16 text-center border-2 border-dashed border-[#2d3d2b]/10 rounded-xl">
                בחרי תאריך כדי לראות שעות פנויות
              </div>
            )}

            {date && daySlots.length === 0 && (
              <div className="text-[#2d3d2b]/60 text-sm py-14 text-center bg-[#f8ede4]/60 rounded-xl">
                אין שעות פעילות ביום זה
              </div>
            )}

            {date && daySlots.length > 0 && (
              <>
                {([
                  ["בוקר", grouped.morning],
                  ["צהריים", grouped.afternoon],
                  ["ערב", grouped.evening],
                ] as const).filter(([, arr]) => arr.length > 0).map(([label, arr]) => (
                  <div key={label} className="mb-4">
                    <div className="text-[10px] tracking-[0.28em] uppercase text-[#6b8a63] mb-2">{label}</div>
                    <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-1.5">
                      {arr.map((s) => {
                        const taken = overlaps(s, 1, existing);
                        const selected = startTime === s;
                        return (
                          <button
                            type="button"
                            key={s}
                            disabled={taken}
                            onClick={() => setStartTime(s)}
                            className={`h-10 sm:h-9 rounded-lg text-xs font-medium border transition-all ${
                              taken
                                ? "opacity-25 line-through cursor-not-allowed border-[#2d3d2b]/10 bg-[#f8ede4]/50"
                                : selected
                                ? "bg-[#2d3d2b] text-[#f8ede4] border-[#2d3d2b] shadow-md scale-105"
                                : "border-[#2d3d2b]/12 hover:border-[#6b8a63] hover:bg-[#a8c4a2]/10 text-[#2d3d2b] bg-white"
                            }`}
                          >
                            {s}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                <div className="border-t border-[#2d3d2b]/8 pt-4 mt-4">
                  <Label className="text-xs tracking-wide text-[#2d3d2b]/70">משך זמן</Label>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[2, 3, 4, 5, 6, 8].map((n) => {
                      const conflict = startTime ? overlaps(startTime, n, existing) : false;
                      const disabled = !startTime || conflict;
                      const active = slots === n;
                      const label = n === 2 ? "שעה" : n % 2 === 0 ? `${n / 2} שעות` : `${Math.floor(n / 2)}.5 שעות`;
                      return (
                        <button
                          type="button"
                          key={n}
                          disabled={disabled}
                          onClick={() => setSlots(n)}
                          className={`h-8 px-3 rounded-full text-xs border transition-colors ${
                            disabled
                              ? "opacity-30 cursor-not-allowed border-[#2d3d2b]/10"
                              : active
                              ? "bg-[#6b8a63] text-white border-[#6b8a63]"
                              : "border-[#2d3d2b]/15 hover:border-[#6b8a63] bg-white text-[#2d3d2b]"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {dayFullyBooked && (
              <div className="bg-[#f8ede4]/70 border border-[#2d3d2b]/10 rounded-2xl p-4 mt-4">
                {wlJoined ? (
                  <div className="flex items-center gap-3 text-[#2d3d2b]">
                    <BellRing className="h-5 w-5 text-[#6b8a63] shrink-0" />
                    <p className="text-sm">נרשמת לרשימת ההמתנה לתאריך הזה — נודיע לך אם יתפנה מקום.</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2 mb-1">
                      <BellRing className="h-4 w-4 text-[#6b8a63]" />
                      <h3 className="font-display text-base text-[#2d3d2b]">התאריך הזה תפוס — רוצה שנודיע לך אם יתפנה?</h3>
                    </div>
                    <p className="text-xs text-[#2d3d2b]/60 mb-3">השאירי טלפון ונודיע לך ברגע שמשבצת מתפנה בתאריך הזה.</p>
                    <div className="grid sm:grid-cols-3 gap-2">
                      <Input placeholder="שם מלא" value={wlName} onChange={(e) => setWlName(e.target.value)} className="text-sm" />
                      <Input placeholder="טלפון" dir="ltr" value={wlPhone} onChange={(e) => setWlPhone(e.target.value)} className="text-sm" />
                      <Input placeholder="אימייל (אופציונלי)" dir="ltr" type="email" value={wlEmail} onChange={(e) => setWlEmail(e.target.value)} className="text-sm" />
                    </div>
                    <Button
                      type="button"
                      onClick={submitWaitlist}
                      disabled={wlBusy || !wlName.trim() || !wlPhone.trim()}
                      className="mt-3 rounded-full bg-[#2d3d2b] hover:bg-[#2d3d2b]/90"
                    >
                      {wlBusy ? "רגע…" : "הצטרפות לרשימת ההמתנה"}
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Summary */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="bg-white rounded-2xl border border-[#2d3d2b]/8 p-5 space-y-3 shadow-sm">
              <h3 className="font-display text-lg text-[#2d3d2b]">הערות לשריון</h3>
              <div>
                <Label className="text-xs text-[#2d3d2b]/70">אימייל לקבלת הזמנה ליומן *</Label>
                <Input
                  type="email"
                  required
                  dir="ltr"
                  list="email-suggest-booking"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="mt-1 text-sm"
                />
                <EmailDatalist id="email-suggest-booking" value={contactEmail} />
                <p className="text-[11px] text-[#2d3d2b]/60 mt-1">חובה — נשלח אליך אישור, תזכורות והזמנה לאירוע ביומן Google.</p>
              </div>
              <div>
                <Label className="text-xs text-[#2d3d2b]/70">הערות (אופציונלי)</Label>
                <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 text-sm" />
              </div>

            </div>


            {/* Reserve props (free with studio rental — up to 20) */}
            <div className="bg-white rounded-2xl border border-[#2d3d2b]/8 p-5 shadow-sm">
              <button
                type="button"
                onClick={() => setShowPropPicker((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-right"
              >
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-full bg-[#a8c4a2]/25 flex items-center justify-center">
                    <Package className="h-4 w-4 text-[#6b8a63]" />
                  </div>
                  <div>
                    <div className="font-display text-lg text-[#2d3d2b]">שריון אביזרים · חינם (אופציונלי)</div>
                    <div className="text-[11px] text-[#2d3d2b]/60">כל האביזרים שבסטודיו כלולים בהשכרה. רוצה לוודא שאביזר מסוים יחכה לך? סמני אותו כאן — אפשר גם לדלג</div>
                  </div>
                </div>
                <span className="text-xs text-[#6b8a63] font-medium">
                  {reservedSkus.length}/20 {showPropPicker ? "▲" : "▼"}
                </span>
              </button>

              {reservedSkus.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {reservedSkus.map((sku) => {
                    const it = ALL_PROPS.find((p) => p.sku === sku);
                    return (
                      <span key={sku} className="inline-flex items-center gap-1 bg-[#f5d5cf]/60 text-[#2d3d2b] text-[11px] px-2 py-1 rounded-full">
                        #{sku} {it?.name || it?.alt || ""}
                        <button type="button" onClick={() => toggleSku(sku)} className="hover:text-[#8b3a2a]">
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              {showPropPicker && (
                <div className="mt-4 border-t border-[#2d3d2b]/8 pt-4">
                  <div className="relative mb-3">
                    <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#6b8a63]" />
                    <Input
                      placeholder="חיפוש לפי שם או מק״ט…"
                      value={propQuery}
                      onChange={(e) => setPropQuery(e.target.value)}
                      className="h-9 text-sm pr-9"
                    />
                  </div>
                  <div className="mb-2 text-[11px] text-[#2d3d2b]/60">
                    {!date
                      ? "בחרו תאריך כדי לראות זמינות אמיתית לכל מק״ט."
                      : propAvailLoading
                      ? "בודקת זמינות מול המלאי…"
                      : propAvail
                      ? "הזמינות מסונכרנת עם מלאי השכרת האביזרים בזמן אמת."
                      : "לא הצלחנו לבדוק זמינות כרגע."}
                  </div>
                  <div className="max-h-60 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {filteredProps.map((p) => {
                      const on = reservedSkus.includes(p.sku);
                      const taken = !!date && !!propAvail && (propAvail[p.sku]?.available ?? 0) <= 0;
                      const disabled = taken || (!on && reservedSkus.length >= 20);
                      return (
                        <button
                          type="button"
                          key={p.sku}
                          disabled={disabled}
                          onClick={() => toggleSku(p.sku)}
                          className={`text-right text-xs px-2.5 py-1.5 rounded-lg border transition-colors ${
                            on
                              ? "bg-[#a8c4a2]/30 border-[#6b8a63] text-[#2d3d2b] font-medium"
                              : disabled
                              ? "opacity-40 cursor-not-allowed border-[#2d3d2b]/10"
                              : "border-[#2d3d2b]/12 hover:border-[#6b8a63] bg-white text-[#2d3d2b]"
                          }`}
                        >
                          <span className="text-[#6b8a63]">#{p.sku}</span> {p.name || p.alt}
                          {taken && <span className="text-[10px] text-[#8b3a2a]"> · תפוס בתאריך זה</span>}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-[#2d3d2b]/55 mt-2">
                    * שריון מותנה בזמינות ביום השריון. הצוות יאשר סופית בהודעת אישור.
                  </p>
                </div>
              )}
            </div>

            <div className="bg-[#2d3d2b] text-[#f8ede4] rounded-2xl p-5 shadow-lg">
              <div className="text-[10px] tracking-[0.32em] uppercase text-[#f5d5cf] mb-2 flex items-center gap-1.5">
                <Sparkles className="h-3 w-3" /> סיכום
              </div>
              <div className="flex items-center gap-2 text-xs text-[#f8ede4]/70 mb-3">
                <Clock className="h-3.5 w-3.5 text-[#f5d5cf]" />
                {date ? date.toLocaleDateString("he-IL", { day: "numeric", month: "long" }) : "לא נבחר תאריך"}
                {startTime && ` · ${startTime}${endTimeStr ? `–${endTimeStr}` : ""}`}
              </div>
              {guidanceFee > 0 && (
                <div className="flex items-baseline justify-between text-[11px] text-[#f8ede4]/70 mb-1">
                  <span>{GUIDANCE_LABELS[guidanceKey]}</span>
                  <span>+₪{guidanceFee}</span>
                </div>
              )}
              {!recurring && !isPackage && couponOff > 0 && (
                <div className="flex items-baseline justify-between text-[11px] text-[#f5d5cf] mb-1">
                  <span>קוד קופון {coupon.trim().toUpperCase()}</span>
                  <span>-₪{couponOff}</span>
                </div>
              )}
              {!recurring && passApplied > 0 && (
                <div className="flex items-baseline justify-between text-[11px] text-[#f5d5cf] mb-1">
                  <span>כניסה מהכרטיסייה · שעה ראשונה</span>
                  <span>-₪{passApplied}</span>
                </div>
              )}
              {!recurring && creditApplied > 0 && (
                <div className="flex items-baseline justify-between text-[11px] text-[#f5d5cf] mb-1">
                  <span>קרדיט לקוחה</span>
                  <span>-₪{creditApplied}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between mb-1">
                <span className="text-[#f8ede4]/70 text-xs">{recurring ? "סה״כ למפגש" : "סה״כ"}</span>
                <span className="font-display text-3xl text-[#f5d5cf]">₪{recurring ? price : finalPrice}</span>
              </div>
              {recurring && (
                <div className="text-[11px] text-[#f8ede4]/70 mb-3">
                  × {recurWeeks} מפגשים שבועיים = ₪{price * recurWeeks} סה״כ לסדרה
                </div>
              )}
              {!recurring && <div className="mb-3" />}

              {!recurring && !isPackage && passRemaining !== null && passRemaining > 0 && (
                <button
                  type="button"
                  onClick={() => setUsePass((v) => !v)}
                  className={`w-full mb-3 h-9 rounded-full text-xs font-medium transition-colors ${
                    usePass ? "bg-[#f5d5cf] text-[#2d3d2b]" : "bg-transparent border border-[#f5d5cf]/50 text-[#f5d5cf]"
                  }`}
                >
                  {usePass ? "✓ " : ""}השתמשי בכרטיסייה שלך (נותרו {passRemaining} כניסות
                  {passExpiryLabel ? `, בתוקף עד ${passExpiryLabel}` : ""})
                </button>
              )}
              {!recurring && !isPackage && hasActivePass && passRemaining === null && (
                <p className="text-[11px] text-[#f5d5cf]/80 mb-3 text-center">
                  הכרטיסייה הפעילה שלך לא מכסה את התאריך שנבחר — חיוב במחיר רגיל.
                </p>
              )}

              {!recurring && !isPackage && !hasActivePass && creditBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setUseCredit((v) => !v)}
                  className={`w-full mb-3 h-9 rounded-full text-xs font-medium transition-colors ${
                    useCredit ? "bg-[#f5d5cf] text-[#2d3d2b]" : "bg-transparent border border-[#f5d5cf]/50 text-[#f5d5cf]"
                  }`}
                >
                  {useCredit ? `✓ ` : ""}השתמשי בקרדיט שלך (₪{creditBalance.toFixed(0)})
                </button>
              )}

              {!recurring && isPackage && (
                <p className="mb-4 rounded-xl border border-[#f5d5cf]/30 px-3 py-2 text-[11px] leading-snug text-[#f8ede4]/80">
                  מבצע ניו-בורן 3 שעות — מחיר קבוע וסופי ₪320, לא משתלב עם קופון, כרטיסייה, הנחה, קרדיט או קאשבק.
                </p>
              )}

              {!recurring && packageHoursOnly && (
                <p className="mb-4 rounded-xl border border-[#f5d5cf]/30 px-3 py-2 text-[11px] leading-snug text-[#f8ede4]/80">
                  {NEWBORN_PACKAGE_ONLY_NEWBORN}{" "}
                  <Link to="/studio-rental" className="underline">לעדכון סוג הצילום בשאלון</Link>
                </p>
              )}

              {!recurring && !isPackage && (
                <div className="mb-4">
                  <div className="flex gap-2">
                    <input
                      value={coupon}
                      onChange={(e) => { setCoupon(e.target.value); setCouponOff(0); setCouponMsg(null); }}
                      placeholder="קוד קופון"
                      className="flex-1 h-9 rounded-full px-3 text-xs bg-[#f8ede4] text-[#2d3d2b] placeholder:text-[#2d3d2b]/40 outline-none"
                    />
                    <button
                      type="button"
                      onClick={applyCoupon}
                      className="h-9 px-4 rounded-full text-xs bg-[#f5d5cf] text-[#2d3d2b] font-medium"
                    >
                      החלה
                    </button>
                  </div>
                  {couponMsg && <div className="text-[10px] mt-1.5 text-[#f8ede4]/70">{couponMsg}</div>}
                </div>
              )}

              {/* Recurring weekly series toggle — approved customers only */}
              {canBookRecurring && (
                <div className="mb-4 rounded-xl border border-[#f5d5cf]/30 p-3">
                  <button
                    type="button"
                    onClick={() => setRecurring((v) => !v)}
                    className={`w-full h-9 rounded-full text-xs font-medium transition-colors ${
                      recurring ? "bg-[#f5d5cf] text-[#2d3d2b]" : "bg-transparent border border-[#f5d5cf]/50 text-[#f5d5cf]"
                    }`}
                  >
                    {recurring ? "✓ " : ""}סדרה שבועית חוזרת (אותה שעה, כל שבוע)
                  </button>
                  {recurring && (
                    <div className="mt-3 flex items-center justify-between gap-2 text-xs text-[#f8ede4]/80">
                      <span>כמה שבועות ברצף (עד 3 חודשים)</span>
                      <input
                        type="number"
                        min={2}
                        max={13}
                        value={recurWeeks}
                        onChange={(e) => setRecurWeeks(Math.max(2, Math.min(13, Number(e.target.value) || 2)))}
                        dir="ltr"
                        className="w-16 h-8 rounded-lg px-2 bg-[#f8ede4] text-[#2d3d2b] text-center outline-none"
                      />
                    </div>
                  )}
                  {recurring && (
                    <p className="text-[10px] text-[#f8ede4]/55 mt-2">
                      כל מפגש הוא שריון נפרד (אפשר לבטל אחד בלי לפגוע בשאר) — כל אחד דורש מקדמה נפרדת של ₪90 כדי להתאשר. קופון/קרדיט/כרטיסייה לא זמינים במצב זה. תאריכים תפוסים בסדרה פשוט ידולגו.
                    </p>
                  )}
                </div>
              )}

              {!recurring && <div className="text-[10px] text-[#f8ede4]/55 mb-4">מתוכם 90₪ מקדמה לשריון</div>}

              <MissingList items={missing} onDark className="mb-3" />
              <Button
                type="submit"
                disabled={!canBook || busy}
                className="w-full rounded-full h-11 bg-[#f5d5cf] text-[#2d3d2b] hover:bg-[#f8ede4] font-medium disabled:opacity-40"
              >
                {busy ? "רגע…" : recurring ? `קביעת ${recurWeeks} מפגשים` : "המשך לתשלום מקדמה"}
              </Button>
            </div>
          </aside>
        </form>
     <ArrivalDirections className="mt-10" />
      </section>
      <Footer />
    </div>
  );
}
