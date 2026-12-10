import { buildStudioMailHtml } from "@/lib/email-draft-design";
import { isQuietForMail } from "@/lib/mail-quiet-hours";
import { heartImg } from "@/lib/email-hearts";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { buildBookingSummaryHtml, buildContinueOrderHtml } from "@/lib/orderSummary";
import { bookingBlocksSlot, PENDING_HOLD_MINUTES, PHONE_BOOKING_NOTES_MARKER } from "@/lib/availability.server";
import { PROPS_REQUEST_CONTEXT_MARKER } from "@/lib/voice-message.server";
import { isPlaceholderEmail } from "@/lib/auth.functions";
import { isOwnStudioAddress } from "@/lib/studio-addresses";
import { NEWBORN_PACKAGE_PRICE, NEWBORN_PACKAGE_NO_STACK, isNewbornWindow, qualifiesForNewbornPackage, sessionTypeFromIntakeRow } from "@/lib/newborn-package";
import { heError } from "@/lib/he-errors";

/** The address typed into the booking itself wins; the account email is only the fallback (guests / phone accounts have none). */
export function pickBookingEmail(bookingEmail: string | null | undefined, accountEmail: string | null | undefined): string | undefined {
  const b = bookingEmail?.trim();
  if (b && !isPlaceholderEmail(b) && !isOwnStudioAddress(b)) return b;
  const a = accountEmail?.trim();
  return a && !isPlaceholderEmail(a) && !isOwnStudioAddress(a) ? a : undefined;
}

/** Resolves reserved-prop SKUs to name + photo for the confirmation/reminder emails — so the customer (and the studio's own copy) sees a recognizable thumbnail instead of a bare SKU she'd otherwise have to look up. Best-effort: any DB hiccup just falls back to the plain SKU list already handled by buildBookingSummaryHtml. */
async function resolveReservedItemDetails(
  supabaseLike: any,
  skus: string[] | null | undefined,
): Promise<{ sku: string; name: string; image_url: string | null }[] | null> {
  if (!skus || skus.length === 0) return null;
  try {
    const { data } = await supabaseLike.from("items").select("sku, name, image_url").in("sku", skus);
    if (!data || data.length === 0) return null;
    return data.map((it: any) => ({ sku: it.sku, name: it.name, image_url: it.image_url ?? null }));
  } catch {
    return null;
  }
}

// Studio pricing rules
// - Minimum 2 half-hour slots (1 hour)
// - First hour 180₪, every additional hour 100₪ (half-hour = half of the
//   rate that applies to that slot)
// - Newborn 3-hour package: exactly 6 half-hour slots, any start time as long
//   as the WHOLE session falls between 11:00 and 20:00 (start 11:00 … 17:00)
//   → 320₪ flat, BUT ONLY when the customer chose "ניו-בורן" as the shoot type
//   in the coordination questionnaire (changed 2026-12-07; before that every
//   3-hour booking in the window got it). The rules live in
//   `@/lib/newborn-package` (pure, tested) and are re-exported here. Fixed,
//   final price: it never combines with a coupon code, a subscription pass, a
//   customer's fixed discount, store credit or cashback (earning or spending).
//   Bookings already made keep the price they were saved with. (The internal
//   names `bookings.package='morning'` are kept so nothing stored or imported
//   breaks.)
export {
  NEWBORN_PACKAGE_WINDOW_START,
  NEWBORN_PACKAGE_WINDOW_END,
  NEWBORN_PACKAGE_PRICE,
  NEWBORN_PACKAGE_NO_STACK,
  NEWBORN_PACKAGE_ONLY_NEWBORN,
  isNewbornSessionType,
  isNewbornWindow,
  qualifiesForNewbornPackage,
  isPricedAsNewbornPackage,
  sessionTypeFromIntakeRow,
} from "@/lib/newborn-package";

/** Paid guidance / mentoring add-ons chosen in the coordination agreement. */
export const GUIDANCE_FEES = { basic: 0, mini: 50, plus: 100 } as const;
export const GUIDANCE_LABELS: Record<keyof typeof GUIDANCE_FEES, string> = {
  basic: "בסיסי (חינם)",
  mini: "MINI · הדרכה טכנית קצרצרה",
  plus: "PLUS · ליווי מקצועי ראשוני",
};

/** Price of the first hour (2 slots) — also what one subscription-pass entry covers. */
export const FIRST_HOUR_PRICE = 180;
const EXTRA_HALF_HOUR_PRICE = 50; // half of the 100₪/hour rate for hour 2 onward

/**
 * Studio price of one session. `newborn` = the customer qualifies for the
 * newborn 3-hour package (use `qualifiesForNewbornPackage(slots, start, sessionType)`);
 * pass false when she does not or when the shoot type is not known.
 */
export function computeStudioPrice(slots: number, startTime: string, newborn: boolean): number {
  if (slots < 2) throw new Error("מינימום שעה (2 חצאי שעות)");
  if (newborn && isNewbornWindow(slots, startTime)) return NEWBORN_PACKAGE_PRICE;
  const extraSlots = slots - 2;
  return FIRST_HOUR_PRICE + extraSlots * EXTRA_HALF_HOUR_PRICE;
}

/**
 * Price for one session, honoring a customer's personal negotiated hourly
 * rate (admin-set on her customer_loyalty row, e.g. for a recurring weekly
 * client) if she has one — a flat rate × duration, replacing the standard
 * tiered pricing AND the newborn package entirely, since a personal rate is
 * meant as a full override of the normal price list.
 * Falls back to the standard computeStudioPrice when no custom rate is set.
 */
export function priceForBooking(slots: number, startTime: string, customHourlyRate: number | null | undefined, newborn: boolean): number {
  if (customHourlyRate && customHourlyRate > 0) {
    return Math.round((slots / 2) * customHourlyRate * 100) / 100;
  }
  return computeStudioPrice(slots, startTime, newborn);
}

/** Fetches the latest signed intake questionnaire payload for a user (best-effort, never throws). */
async function fetchLatestIntake(
  supabase: any,
  userId: string,
): Promise<Record<string, string> | null> {
  try {
    const { data: intake } = await supabase
      .from("studio_intake_forms")
      .select("payload, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (intake?.payload ?? null) as Record<string, string> | null;
  } catch (e) {
    console.error("[SWEETBABY] intake fetch for email failed", e);
    return null;
  }
}

/**
 * The shoot type ("סוג הצילום") the customer chose in her latest still-valid
 * coordination questionnaire, or "" (none / expired / any error). Used to decide
 * the newborn 3-hour package server-side when the caller did not say it.
 */
async function fetchRecentIntakeSessionType(supabase: any, userId: string): Promise<string> {
  try {
    const { data: intake } = await supabase
      .from("studio_intake_forms")
      .select("payload, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return sessionTypeFromIntakeRow(intake);
  } catch (e) {
    console.error("[SWEETBABY] intake session type lookup failed", e);
    return "";
  }
}

const inputSchema = z.object({
  session_date: z.string().min(10),
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  slots: z.number().int().min(2).max(30),
  contact_name: z.string().min(1).max(120),
  contact_phone: z.string().min(5).max(40),
  contact_email: z.string().email().max(160),

  notes: z.string().max(1000).optional().nullable(),
  reserved_items: z.array(z.string().min(1).max(24)).max(20).optional(),
  guidance: z.string().max(60).optional().nullable(),
  /** The shoot type the customer chose ("ניו-בורן" …). Missing = read from her latest questionnaire. */
  session_type: z.string().max(200).optional().nullable(),
  coupon: z.string().max(40).optional().nullable(),
  use_credit: z.number().nonnegative().max(100000).optional(),
  use_pass: z.boolean().optional(),

  terms_accepted: z.literal(true),
});

export const placeBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertNotBlocked } = await import("./customer-block.server");
    await assertNotBlocked({ userId, phone: (data as any).contact_phone });

    // End time
    const [h, m] = data.start_time.split(":").map(Number);
    const endMin = h * 60 + m + data.slots * 30;
    const endTime = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;

    // A personal negotiated hourly rate (set by the admin on this
    // customer's loyalty row) overrides the standard price list entirely —
    // UNLESS the customer currently has an active studio-visit pass (see
    // hasActivePass below), whose terms suppress it entirely regardless of
    // whether this particular booking draws an entry from the pass.
    const { data: loyaltyRow } = await supabase.from("customer_loyalty").select("custom_hourly_rate, fixed_discount_percent").eq("user_id", userId).maybeSingle();

    // Active studio-visit passes (e.g. the 5-entry card) — fetched once,
    // used both to gate cashback/the personal rate above (any pass with
    // entries left and not globally expired, regardless of THIS session's
    // date) and, below, to find one that specifically covers this session
    // date for actual redemption.
    const { data: activePasses } = await supabase
      .from("subscription_passes")
      .select("id, total_entries, entries_used, expires_at")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("purchased_at", { ascending: true })
      .limit(50);
    const passesWithEntries = (activePasses ?? []).filter((p) => Number(p.entries_used) < Number(p.total_entries));
    const hasActivePass = passesWithEntries.some((p) => new Date(p.expires_at) >= new Date());

    const customHourlyRate = !hasActivePass && loyaltyRow?.custom_hourly_rate ? Number(loyaltyRow.custom_hourly_rate) : null;

    // The newborn 3-hour package is for newborn shoots only: the shoot type is
    // what the page / wizard sent, else the one in her latest questionnaire.
    const sessionType = data.session_type?.trim() || (await fetchRecentIntakeSessionType(supabase, userId));
    const newbornPackage = qualifiesForNewbornPackage(data.slots, data.start_time, sessionType);
    const basePrice = priceForBooking(data.slots, data.start_time, customHourlyRate, newbornPackage);
    const guidanceKey = (data.guidance ?? "basic") as keyof typeof GUIDANCE_FEES;
    const guidanceFee = GUIDANCE_FEES[guidanceKey] ?? 0;
    let price = basePrice + guidanceFee;
    const customRateNote = customHourlyRate ? `תעריף אישי: ₪${customHourlyRate}/שעה` : null;

    // Computed up front (not down by the overlap check, where this used to
    // live) because the coupon/pass blocks below need to know it: the
    // morning package is a fixed bundled price, so it doesn't combine with
    // either — a custom rate replaces the whole standard price list
    // (including this discount), so don't treat it as "morning" then even
    // if the time happens to match that window.
    const isMorning = !customHourlyRate && newbornPackage;

    // Optional discount code (e.g. BYBY10 / SWEETBABY10 → 10%).
    let couponNote: string | null = null;
    let couponCodeUsed: string | null = null;
    let couponDiscount = 0;
    let couponIdToRedeem: string | null = null;
    const couponCode = (data.coupon ?? "").trim().toUpperCase();
    if (couponCode) {
      if (isMorning) throw new Error(NEWBORN_PACKAGE_NO_STACK);
      const { data: c } = await supabase
        .from("coupons")
        .select("id, code, discount_percent, discount_amount, active, expires_at, single_use, redeemed_at")
        .eq("code", couponCode)
        .maybeSingle();
      const valid =
        c && c.active && (!c.expires_at || new Date(c.expires_at) > new Date()) && (!c.single_use || !c.redeemed_at);
      if (!valid) throw new Error("קוד הקופון אינו תקף");
      const off = Math.min(
        price,
        Math.round((price * (Number(c!.discount_percent) || 0)) / 100 + (Number(c!.discount_amount) || 0)),
      );
      price = Math.max(0, price - off);
      couponNote = `קוד קופון ${c!.code} · הנחה ₪${off}`;
      couponCodeUsed = c!.code;
      couponDiscount = off;
      if (c!.single_use) couponIdToRedeem = c!.id;
    }

    // Automatic, no-code-needed discount for a specific customer (e.g. a
    // colleague photographer) — admin-set per customer via
    // customer_loyalty.fixed_discount_percent (/admin/clients, "הנחה קבועה
    // ללקוחה"). Never stacks with a real entered coupon code, and skipped
    // on the newborn morning package / a custom hourly rate, same
    // exclusions a real coupon already has.
    let fixedDiscountNote: string | null = null;
    if (!couponCodeUsed && !isMorning && !customHourlyRate) {
      const fixedDiscountPercent = Math.max(0, Math.min(100, Number(loyaltyRow?.fixed_discount_percent) || 0));
      if (fixedDiscountPercent > 0) {
        const off = Math.round((price * fixedDiscountPercent) / 100);
        if (off > 0) {
          price = Math.max(0, price - off);
          fixedDiscountNote = `הנחה קבועה ללקוחה (${fixedDiscountPercent}%) · -₪${off}`;
        }
      }
    }

    // Optional: cover the first hour using an active studio-visit pass
    // (e.g. the 5-entry card) instead of paying for it. Extra hours beyond
    // the first are never covered — always paid separately, per the offer.
    // Eligibility is checked now (against passesWithEntries fetched above,
    // filtered to the ones whose validity actually covers THIS session
    // date — a booking is often made well ahead of the session itself), but
    // the entry is only actually redeemed after the booking row below is
    // successfully created — same two-phase pattern as the coupon above,
    // so a failed booking never burns an entry. If no pass covers this
    // specific date (expired, or booked past its window), this falls back
    // to the normal price with an explanatory note instead of throwing —
    // the customer still gets her booking, just without the pass discount.
    let passIdToRedeem: string | null = null;
    let passSessionDateForRedeem: string | null = null;
    let passNote: string | null = null;
    if (data.use_pass) {
      if (isMorning) throw new Error(NEWBORN_PACKAGE_NO_STACK);
      const usable = passesWithEntries.find((p) => data.session_date <= String(p.expires_at).slice(0, 10));
      if (usable) {
        const firstHourValue = Math.min(price, FIRST_HOUR_PRICE);
        price = Math.max(0, price - firstHourValue);
        const remaining = Math.max(0, Number(usable.total_entries) - Number(usable.entries_used) - 1);
        passNote = `כניסה מהכרטיסייה · שעה ראשונה מכוסה (₪${firstHourValue}) · נותרו ${remaining} כניסות`;
        passIdToRedeem = usable.id;
        passSessionDateForRedeem = data.session_date;
      } else {
        passNote = "לכרטיסייה שלך אין כניסות שמכסות את תאריך הצילום הזה — חויבת במחיר רגיל.";
      }
    }

    // Optional store credit from the customer's cashback loyalty balance —
    // not redeemable while a studio-visit pass is active: any balance
    // earned before the pass was opened is preserved, just not spendable
    // until the pass itself runs out or expires.
    let creditUsed = 0;
    let creditNote: string | null = null;
    if (isMorning && data.use_credit && data.use_credit > 0) throw new Error(NEWBORN_PACKAGE_NO_STACK);
    if (!hasActivePass && data.use_credit && data.use_credit > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { previewCreditUse } = await import("@/lib/loyalty");
      creditUsed = await previewCreditUse(supabaseAdmin, userId, data.use_credit, price);
      if (creditUsed > 0) {
        price = Math.max(0, price - creditUsed);
        creditNote = `קרדיט לקוחה · ₪${creditUsed}`;
      }
    }

    // Overlap check — uses the same bookingBlocksSlot rule as the public
    // calendar and the chat's availability check, so all three can never
    // disagree about whether a given pending-deposit hold still counts.
    const { data: existing, error: exErr } = await supabase
      .from("bookings")
      .select("id, start_time, end_time, status, deposit_status, created_at, notes")
      .eq("session_date", data.session_date)
      .neq("status", "cancelled");
    if (exErr) throw new Error(exErr.message);
    const startMin = h * 60 + m;
    for (const b of (existing ?? []).filter((b) => bookingBlocksSlot(b))) {
      const [bh, bm] = String(b.start_time).split(":").map(Number);
      const [eh, em] = String(b.end_time).split(":").map(Number);
      const bs = bh * 60 + bm;
      const be = eh * 60 + em;
      if (startMin < be && endMin > bs) {
        throw new Error("הזמן שבחרת כבר תפוס. בחרי שעה אחרת.");
      }
    }

    // Also honour the studio owner's real Google Calendar: any non-transparent
    // event (studio session, photography session, personal block) blocks the
    // slot. Prop-rental pickups are created as transparent → they never block.
    try {
      const { listGoogleCalendarBusy } = await import("@/integrations/google/calendar.server");
      const gbusy = await listGoogleCalendarBusy(data.session_date, data.session_date);
      for (const [bs, be] of gbusy[data.session_date] ?? []) {
        if (startMin < be && endMin > bs) {
          throw new Error("הזמן שבחרת כבר תפוס ביומן הסטודיו. בחרי שעה אחרת.");
        }
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes("תפוס")) throw e;
      console.error("[SWEETBABY] calendar conflict check failed", e);
    }

    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
    const sameDay = data.session_date === today;
    const deposit = sameDay ? price : 90;

    const { data: booking, error } = await supabase
      .from("bookings")
      .insert({
        user_id: userId,
        session_date: data.session_date,
        start_time: data.start_time,
        end_time: endTime,
        slots: data.slots,
        package: isMorning ? "morning" : "regular",
        price,
        deposit_amount: deposit,
        balance_amount: Math.max(0, price - deposit),
        status: "pending",
        deposit_status: "pending",
        coupon_code: couponCodeUsed,
        coupon_discount: couponDiscount,
        subscription_pass_id: passIdToRedeem,
        contact_name: data.contact_name,
        contact_phone: data.contact_phone,
        contact_email: data.contact_email.trim(),
        notes: [
          guidanceFee > 0 ? `חבילת הדרכה: ${GUIDANCE_LABELS[guidanceKey]} (+₪${guidanceFee})` : null,
          customRateNote,
          couponNote,
          fixedDiscountNote,
          passNote,
          creditNote,
          data.notes,
        ]
          .filter(Boolean)
          .join("\n") || null,
        reserved_items: data.reserved_items ?? [],
        terms_accepted_at: new Date().toISOString(),
      })
      .select("id, price")
      .single();
    if (error || !booking) throw new Error(error?.message ?? "יצירת שריון נכשלה");

    // Booking is committed at this point — burn the single-use coupon so
    // it can't be redeemed again.
    if (couponIdToRedeem) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("coupons").update({ redeemed_at: new Date().toISOString() }).eq("id", couponIdToRedeem);
    }

    // Same for the pass entry — redeem it now that the booking that
    // consumed it really exists. Atomic RPC (not read-then-write) so two
    // bookings racing for the same pass's last entry can't both succeed —
    // see redeem_subscription_pass_entry's own doc comment. On the
    // extremely rare chance this returns false here (the entry got taken
    // by a concurrent booking in the gap between the eligibility check
    // above and this call), the booking itself still stands at the
    // already-discounted price — logged for admin visibility rather than
    // failing a booking that's already been created.
    if (passIdToRedeem && passSessionDateForRedeem) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: redeemed, error: redeemErr } = await supabaseAdmin.rpc("redeem_subscription_pass_entry", {
        p_pass_id: passIdToRedeem,
        p_session_date: passSessionDateForRedeem,
      });
      if (redeemErr || !redeemed) {
        console.error("[SWEETBABY] subscription pass redemption failed after booking created", redeemErr, {
          bookingId: booking.id,
          passIdToRedeem,
        });
      }
    }

    if (creditUsed > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { deductCredit } = await import("@/lib/loyalty");
      const { spentCashback, spentManual } = await deductCredit(supabaseAdmin, userId, creditUsed);
      await supabaseAdmin
        .from("bookings")
        .update({ credit_used_cashback: spentCashback, credit_used_manual: spentManual })
        .eq("id", booking.id);
    }

    // Lock the reserved props for the session date so the separate props
    // rental catalog can't double-book the exact same items.
    if (data.reserved_items && data.reserved_items.length > 0) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: propRows } = await supabaseAdmin
          .from("items")
          .select("id, sku, stock_quantity")
          .in("sku", data.reserved_items);
        for (const it of propRows ?? []) {
          const stock = Number(it.stock_quantity ?? 1);
          for (let slot = 0; slot < stock + 4; slot++) {
            const { error: lockErr } = await supabaseAdmin.from("item_availability").insert({
              item_id: it.id,
              booking_id: booking.id,
              date: data.session_date,
              start_date: data.session_date,
              end_date: data.session_date,
              slot_index: slot,
            });
            if (!lockErr) break;
            const isConflict =
              (lockErr as { code?: string }).code === "23505" || /duplicate|unique/i.test(lockErr.message ?? "");
            if (!isConflict || slot + 1 >= stock) break;
          }
        }
      } catch (e) {
        console.error("[SWEETBABY] prop lock for booking failed", e);
      }
    }

    // Customer email — used both for the calendar invitation and the summary mail.
    let customerEmail: string | undefined = data.contact_email?.trim() || undefined;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      customerEmail = customerEmail ?? pickBookingEmail(null, user?.email);
    } catch {
      /* ignore */
    }

    // NOTE: the Google Calendar event is intentionally NOT created here.
    // The slot is only written to the studio calendar after the deposit is
    // paid (bank transfer / Bit receipt uploaded, or online card payment) —
    // see `confirmBookingDeposit` below, called from the payment page.

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("admin_notifications").insert({
        type: "booking",
        title: `שריון סטודיו חדש · ₪${price}`,
        body: {
          booking_id: booking.id,
          session_date: data.session_date,
          start_time: data.start_time,
          end_time: endTime,
          slots: data.slots,
          package: isMorning ? "morning" : "regular",
          price,
          deposit,
          contact_name: data.contact_name,
          contact_phone: data.contact_phone,
          notes: data.notes ?? null,
        },
      });
      console.log("[SWEETBABY] New booking", { id: booking.id, price, deposit });
    } catch (e) {
      console.error("[SWEETBABY] admin notify failed", e);
    }

    // Send the "request received" summary email (customer + studio). The date
    // is NOT reserved yet at this point — that only happens once the deposit
    // is paid/receipted, in confirmBookingDeposit below, which sends its own
    // (fuller) confirmation email with the receipt attached.
    try {
      const intakePayload = await fetchLatestIntake(supabase, userId);
      const reservedItemDetails = await resolveReservedItemDetails(supabase, data.reserved_items);
      const html = buildBookingSummaryHtml({
        heading: "בקשת השריון התקבלה 📋",
        guestSignupHtml: await (await import("@/lib/guest-claim.server")).guestSignupBlock(userId, "booking", booking.id, Number(price)),
        intro: /אשלם בהמשך/.test(String(data.notes ?? "")) ? `קיבלנו את בקשת השריון שלך לסטודיו Sweetbaby. <strong>התאריך עדיין לא סופי</strong> — כדי לאשר ולשריין אותו בפועל, יש להשלים את תשלום המקדמה (או לצרף אסמכתא) בקישור שלמטה. עד אז התאריך עלול להשתחרר ללקוחות אחרות. ברגע שהתשלום יאושר, יישלח אליך אישור שריון נוסף עם סיכום מלא.` : `קיבלנו את בקשת השריון שלך לסטודיו Sweetbaby. <strong>התאריך עדיין לא סופי</strong> — כדי לאשר ולשריין אותו בפועל, יש להשלים את תשלום המקדמה (או לצרף אסמכתא לתשלום) בעמוד הבא <strong>תוך ${PENDING_HOLD_MINUTES / 60} שעות</strong> — עד אז התאריך שמור לך, ואחר כך הוא עלול להשתחרר ללקוחות אחרות. <strong>גם אם את מתכננת לשלם באשראי, ההזמנה לא סגורה עד שמשלימים אותה בעמוד התשלום.</strong> ברגע שהתשלום יאושר, יישלח אליך אישור שריון נוסף עם סיכום מלא.`,
        booking: {
          id: booking.id,
          contact_name: data.contact_name,
          session_date: data.session_date,
          start_time: data.start_time,
          end_time: endTime,
          price,
          deposit_amount: deposit,
          balance_amount: Math.max(0, price - deposit),
          notes: data.notes,
          reserved_items: data.reserved_items ?? [],
          reserved_item_details: reservedItemDetails,
        },
        intakePayload,
        continueUrl: `https://sweetbabyphoto.shop/deposit/booking/${booking.id}`,
      });
      const { sendStudioAndCustomer } = await import("@/integrations/google/gmail.server");
      await sendStudioAndCustomer({
        customerEmail,
        subject: `בקשת שריון #${booking.id.slice(0, 8)} · Sweetbaby`,
        html,
      });
    } catch (e) {
      console.error("[SWEETBABY] booking confirmation email failed", e);
    }

    // Tie the visitor's browsing history to this booking (consent only, best-effort, never throws).
    try {
      const { linkVisitorFromRequest } = await import("@/lib/visitor-tracking.server");
      await linkVisitorFromRequest({ kind: "booking", refId: booking.id, name: data.contact_name, phone: data.contact_phone, email: data.contact_email });
    } catch {
      /* ignore */
    }

    return { id: booking.id, price, deposit, balance: Math.max(0, price - deposit), end_time: endTime };
  });

// ---------- Recurring weekly series ----------

const recurringInputSchema = z.object({
  start_date: z.string().min(10), // first session, YYYY-MM-DD
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  slots: z.number().int().min(2).max(30),
  weeks: z.number().int().min(2).max(13), // total sessions, one per week — capped so a series can't run past ~3 months
  contact_name: z.string().min(1).max(120),
  contact_phone: z.string().min(5).max(40),
  contact_email: z.string().email().max(160),
  notes: z.string().max(1000).optional().nullable(),
  guidance: z.string().max(60).optional().nullable(),
  /** The shoot type the customer chose; missing = read from her latest questionnaire (same rule as placeBooking). */
  session_type: z.string().max(200).optional().nullable(),
  terms_accepted: z.literal(true),
});

/**
 * Books the same weekly time slot, once a week, for N weeks in one go — for
 * a customer who needs a standing recurring session (e.g. a weekly class or
 * project) instead of booking each week separately. Deliberately scoped
 * down from placeBooking: no coupon/credit/subscription-pass redemption
 * here (ambiguous whether those should apply once or per session — keep the
 * series simple), and no reserved props. Honors a personal custom hourly
 * rate exactly like placeBooking does. Each week becomes its own normal
 * `bookings` row (own status/deposit/cancellation — a customer can cancel
 * a single occurrence without touching the rest of the series), tagged with
 * a shared `recurring_series_id` so they're visibly grouped together.
 * Dates that turn out to be unavailable are skipped, not fatal — the
 * response lists what was actually booked vs. skipped so the UI can show
 * the customer exactly what happened.
 */
export const placeRecurringBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => recurringInputSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { assertNotBlocked } = await import("./customer-block.server");
    await assertNotBlocked({ userId, phone: (data as any).contact_phone });
    const { fetchAvailabilityBatch } = await import("./availability.server");

    const { data: loyaltyRow } = await supabase
      .from("customer_loyalty")
      .select("custom_hourly_rate, can_book_recurring")
      .eq("user_id", userId)
      .maybeSingle();
    if (!loyaltyRow?.can_book_recurring) {
      throw new Error("סדרה שבועית חוזרת פתוחה רק ללקוחות מאושרות — פני לסטודיו כדי לבקש אישור.");
    }
    const customHourlyRate = loyaltyRow?.custom_hourly_rate ? Number(loyaltyRow.custom_hourly_rate) : null;

    // The whole series must land within ~3 months out, not just be ≤13
    // sessions — a start_date already far in the future could otherwise
    // still push the last session well past that window.
    const lastSessionDate = new Date(`${data.start_date}T00:00:00`);
    lastSessionDate.setDate(lastSessionDate.getDate() + (data.weeks - 1) * 7);
    const threeMonthsOut = new Date();
    threeMonthsOut.setDate(threeMonthsOut.getDate() + 92);
    if (lastSessionDate.getTime() > threeMonthsOut.getTime()) {
      throw new Error("סדרה שבועית יכולה להשתרע עד 3 חודשים קדימה בלבד — תבחרי פחות שבועות או תאריך התחלה קרוב יותר.");
    }

    const [h, m] = data.start_time.split(":").map(Number);
    const endMin = h * 60 + m + data.slots * 30;
    const endTime = `${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;
    const wantedSlots = Array.from({ length: data.slots }, (_, i) => {
      const t = h * 60 + m + i * 30;
      return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
    });

    const guidanceKey = (data.guidance ?? "basic") as keyof typeof GUIDANCE_FEES;
    const guidanceFee = GUIDANCE_FEES[guidanceKey] ?? 0;
    const sessionType = data.session_type?.trim() || (await fetchRecentIntakeSessionType(supabase, userId));
    const price = priceForBooking(data.slots, data.start_time, customHourlyRate, qualifiesForNewbornPackage(data.slots, data.start_time, sessionType)) + guidanceFee;

    const seriesId = crypto.randomUUID();
    const created: { id: string; date: string }[] = [];
    const skipped: { date: string; reason: string }[] = [];
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });

    const base = new Date(`${data.start_date}T00:00:00`);

    // All `weeks` dates (always exactly 7 days apart) are independent of
    // each other for availability purposes — booking week 1 can never
    // affect whether week 2's slot is free, since they're different dates
    // — so it's safe to fetch the whole series' availability data ONCE
    // up front (3 network calls total, including one Google Calendar read)
    // instead of once per week (up to 13 × 3 = 39 calls for a full series).
    const lastSessionIso = new Date(base.getTime() + (data.weeks - 1) * 7 * 86400000).toISOString().slice(0, 10);
    const { freeSlotsFor, isClosed } = await fetchAvailabilityBatch(data.start_date, lastSessionIso);

    for (let i = 0; i < data.weeks; i++) {
      const d = new Date(base);
      d.setDate(d.getDate() + i * 7);
      const iso = d.toISOString().slice(0, 10);

      try {
        if (isClosed(iso)) {
          skipped.push({ date: iso, reason: "הסטודיו סגור בתאריך זה" });
          continue;
        }
        const freeSlots = freeSlotsFor(iso);
        if (!wantedSlots.every((slot) => freeSlots.includes(slot))) {
          skipped.push({ date: iso, reason: "התאריך/שעה תפוסים" });
          continue;
        }

        const deposit = iso === today ? price : 90;
        const { data: booking, error } = await supabase
          .from("bookings")
          .insert({
            user_id: userId,
            session_date: iso,
            start_time: data.start_time,
            end_time: endTime,
            slots: data.slots,
            package: "regular",
            price,
            deposit_amount: deposit,
            balance_amount: Math.max(0, price - deposit),
            status: "pending",
            deposit_status: "pending",
            contact_name: data.contact_name,
            contact_phone: data.contact_phone,
            contact_email: data.contact_email.trim(),
            notes: [
              guidanceFee > 0 ? `חבילת הדרכה: ${GUIDANCE_LABELS[guidanceKey]} (+₪${guidanceFee})` : null,
              customHourlyRate ? `תעריף אישי: ₪${customHourlyRate}/שעה` : null,
              `סדרה שבועית · מפגש ${i + 1} מתוך ${data.weeks}`,
              data.notes,
            ]
              .filter(Boolean)
              .join("\n") || null,
            reserved_items: [],
            terms_accepted_at: new Date().toISOString(),
            recurring_series_id: seriesId,
          })
          .select("id")
          .single();
        if (error || !booking) {
          skipped.push({ date: iso, reason: heError(error, "יצירת השריון נכשלה") });
          continue;
        }
        created.push({ id: booking.id, date: iso });
      } catch (e: any) {
        skipped.push({ date: iso, reason: heError(e, "יצירת השריון נכשלה") });
      }
    }

    if (created.length === 0) {
      throw new Error("לא נוצר אף שריון בסדרה — כל התאריכים תפוסים או לא זמינים. נסי תאריך התחלה או שעה אחרת.");
    }

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("admin_notifications").insert({
        type: "booking",
        title: `סדרה שבועית חדשה · ${created.length} מפגשים · ₪${price} כל אחד`,
        body: { series_id: seriesId, contact_name: data.contact_name, contact_phone: data.contact_phone, created, skipped, price },
      });
    } catch (e) {
      console.error("[SWEETBABY] admin notify for recurring series failed", e);
    }

    try {
      let customerEmail = data.contact_email?.trim() || undefined;
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        customerEmail = customerEmail ?? pickBookingEmail(null, user?.email);
      } catch {
        /* ignore */
      }
      const dateLines = created.map((c) => `<li>${new Date(c.date).toLocaleDateString("he-IL")} · ${data.start_time}–${endTime}</li>`).join("");
      const skippedLines = skipped.length
        ? `<p>לא נוצרו (תפוסים/לא זמינים): ${skipped.map((s) => new Date(s.date).toLocaleDateString("he-IL")).join(", ")}</p>`
        : "";
      const html = buildStudioMailHtml({ title: `סדרת שריונים שבועית התקבלה`, innerHtml: `
        <p>נקבעו ${created.length} מפגשים שבועיים, ₪${price} כל אחד. <strong>עדיין לא מאושרים</strong> — יש לשלם מקדמה של ₪90 לכל מפגש (או את מלוא הסכום למפגש שהוא היום) כדי לאשר אותו סופית, דרך "השריונים שלי" בעמוד /account.</p>
        <ul>${dateLines}</ul>
        ${skippedLines}
        ${buildContinueOrderHtml("https://sweetbabyphoto.shop/account")}` });
      const { sendStudioAndCustomer } = await import("@/integrations/google/gmail.server");
      await sendStudioAndCustomer({ customerEmail, subject: `סדרת שריונים שבועית · Sweetbaby`, html });
    } catch (e) {
      console.error("[SWEETBABY] recurring series confirmation email failed", e);
    }

    return { ok: true, seriesId, price, created, skipped };
  });

// ---------- Cancellation ----------

async function deleteGoogleEvent(eventId: string) {
  const { deleteGoogleCalendarEvent } = await import("@/integrations/google/calendar.server");
  await deleteGoogleCalendarEvent(eventId);
}

export const cancelBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: b, error } = await supabase
      .from("bookings")
      .select("id, user_id, status, google_event_id, credit_used_cashback, credit_used_manual, subscription_pass_id, cashback_awarded, session_date")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !b) throw new Error("השריון לא נמצא");
    if (b.user_id !== userId) throw new Error("אין הרשאה לבטל שריון זה");
    if (b.status === "cancelled") return { ok: true };
    // Only pending bookings can be self-cancelled — active/confirmed/returned
    // require admin intervention so we don't free live inventory by accident.
    if (b.status !== "pending") throw new Error("לא ניתן לבטל שריון פעיל — נא לפנות לצוות הסטודיו");

    // Free any props reserved through this studio booking.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("item_availability").delete().eq("booking_id", data.id);

    const { error: upErr } = await supabase.from("bookings").update({ status: "cancelled" }).eq("id", data.id);
    if (upErr) throw new Error(upErr.message);

    // Refund the pass entry this booking consumed, if any — atomic
    // (clamped at 0, single UPDATE) via the same RPC redemption uses, not
    // read-then-write.
    const passId = (b as { subscription_pass_id?: string | null }).subscription_pass_id;
    if (passId) {
      await supabaseAdmin.rpc("adjust_subscription_pass_entries", { p_pass_id: passId, p_delta: -1 });
    }

    // Refund any loyalty credit applied at checkout — into whichever bucket
    // it actually came from (see credit_used_cashback/manual), each an
    // atomic +delta so it can't race with a concurrent award/grant/spend.
    const refundCashback = Number((b as { credit_used_cashback?: number }).credit_used_cashback ?? 0);
    const refundManual = Number((b as { credit_used_manual?: number }).credit_used_manual ?? 0);
    try {
      if (refundCashback > 0) {
        await supabaseAdmin.rpc("adjust_loyalty_credit", { p_user_id: userId, p_delta: refundCashback, p_source: "cashback" });
      }
      if (refundManual > 0) {
        await supabaseAdmin.rpc("adjust_loyalty_credit", { p_user_id: userId, p_delta: refundManual, p_source: "manual" });
      }
    } catch (e) {
      console.error("[SWEETBABY] credit refund on booking cancel failed", e);
    }

    // Claw back cashback this booking itself earned (if any) — the
    // counterpart to the refund above, see clawBackCashback's own comment.
    const { clawBackCashback } = await import("@/lib/loyalty");
    await clawBackCashback(supabaseAdmin, userId, (b as { cashback_awarded?: number }).cashback_awarded ?? 0);

    if ((b as { google_event_id?: string }).google_event_id) {
      try {
        await deleteGoogleEvent((b as { google_event_id: string }).google_event_id);
      } catch (e) {
        console.error("[SWEETBABY] gcal delete failed", e);
      }
    }

    // Let anyone waiting for this now-freed date know. Awaited (not
    // fire-and-forget) — this runs on Cloudflare Workers, where an
    // un-awaited promise can be torn down the moment the response is sent,
    // same reasoning as every other async call in this handler.
    // notifyWaitlistForFreedSlot itself never throws, so this can't turn an
    // otherwise-successful cancellation into an error.
    const { notifyWaitlistForFreedSlot } = await import("@/lib/waitlist.functions");
    await notifyWaitlistForFreedSlot((b as { session_date: string }).session_date);

    return { ok: true };
  });

export const cancelOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: o, error } = await supabase
      .from("orders")
      .select("id, user_id, status, credit_used_cashback, credit_used_manual, cashback_awarded")
      .eq("id", data.id)
      .maybeSingle();
    if (error || !o) throw new Error("ההזמנה לא נמצאה");
    if (o.user_id !== userId) throw new Error("אין הרשאה לבטל הזמנה זו");
    if (o.status === "cancelled") return { ok: true };
    // Only pending orders can be self-cancelled — once an order is active
    // (picked up), returning inventory to the pool while items are still in
    // the customer's hands would let a second customer double-book.
    if (o.status !== "pending") throw new Error("לא ניתן לבטל הזמנה פעילה — נא לפנות לצוות הסטודיו");

    // Free reserved units, then mark cancelled. Use admin client to ensure the
    // availability rows are removed regardless of policy scoping.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("item_availability").delete().eq("order_id", data.id);
    const { error: upErr } = await supabaseAdmin.from("orders").update({ status: "cancelled" }).eq("id", data.id);
    if (upErr) throw new Error(upErr.message);

    // Refund any loyalty credit applied at checkout — into whichever bucket
    // it actually came from, each an atomic +delta.
    const refundCashback = Number((o as { credit_used_cashback?: number }).credit_used_cashback ?? 0);
    const refundManual = Number((o as { credit_used_manual?: number }).credit_used_manual ?? 0);
    try {
      if (refundCashback > 0) {
        await supabaseAdmin.rpc("adjust_loyalty_credit", { p_user_id: userId, p_delta: refundCashback, p_source: "cashback" });
      }
      if (refundManual > 0) {
        await supabaseAdmin.rpc("adjust_loyalty_credit", { p_user_id: userId, p_delta: refundManual, p_source: "manual" });
      }
    } catch (e) {
      console.error("[SWEETBABY] credit refund on order cancel failed", e);
    }

    // Claw back cashback this order itself earned (if any).
    const { clawBackCashback } = await import("@/lib/loyalty");
    await clawBackCashback(supabaseAdmin, userId, (o as { cashback_awarded?: number }).cashback_awarded ?? 0);

    return { ok: true };
  });

// ---------- Calendar sync + full reservation-confirmed email after the deposit is paid ----------

/** Guesses a MIME type for the uploaded receipt from its file extension. */
function receiptContentType(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    heic: "image/heic",
  };
  return map[ext] ?? "application/octet-stream";
}

/** Downloads the uploaded payment receipt from the `receipts` bucket and base64-encodes it for email attachment (best-effort). */
async function fetchReceiptAttachment(
  supabaseAdmin: any,
  path: string | null | undefined,
): Promise<{ filename: string; contentType: string; base64Data: string } | null> {
  if (!path) return null;
  try {
    const { data: blob, error } = await supabaseAdmin.storage.from("receipts").download(path);
    if (error || !blob) {
      console.error("[SWEETBABY] receipt download failed", error);
      return null;
    }
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (const b of buf) bin += String.fromCharCode(b);
    const base64Data = btoa(bin);
    const filename = path.split("/").pop() || "receipt";
    return { filename, contentType: receiptContentType(path), base64Data };
  } catch (e) {
    console.error("[SWEETBABY] receipt attachment build failed", e);
    return null;
  }
}

type ConfirmableBooking = {
  id: string;
  user_id: string;
  session_date: string;
  start_time: string;
  end_time: string;
  price: number;
  deposit_amount: number;
  balance_amount: number;
  balance_method?: string | null;
  notes: string | null;
  reserved_items: string[] | null;
  contact_name: string | null;
  contact_phone: string | null;
  deposit_receipt_url?: string | null;
  /** "morning" = the newborn 3-hour package (fixed price, no cashback). */
  package?: string | null;
};

/**
 * The actual "you're reserved" work, done once a deposit is confirmed paid:
 * writes the Google Calendar event, issues a real TTLock door passcode,
 * awards cashback, sends the FULL order-summary confirmation email (price
 * breakdown, questionnaire, arrival details, receipt attached, door code),
 * and places a short Yemot voice call reading back the booking + code.
 *
 * Shared by two very different triggers: confirmBookingDeposit (the
 * customer's own browser, on the /deposit page, after a website booking)
 * and adminConfirmPhoneBookingDeposit (a staff member manually confirming a
 * phone-booked customer's bank transfer/Bit payment — a phone booking's
 * user_id is a server-minted anonymous account she never actually signs
 * into in her own browser, so she can never reach the customer-triggered
 * path at all; see that function's own comment for the full story). Always
 * uses supabaseAdmin (never the customer's own request-scoped client) so it
 * works identically regardless of which of those two callers invoked it.
 */
async function finalizeBookingConfirmation(
  b: ConfirmableBooking,
  customerEmail: string | undefined,
): Promise<{ doorCode: string | null; cashbackEarned: number }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { createGoogleCalendarEvent } = await import("@/integrations/google/calendar.server");
  const event = await createGoogleCalendarEvent({
    summary: `סטודיו · ${b.contact_name ?? ""}`.trim(),
    description: [
      `טלפון: ${b.contact_phone ?? ""}`,
      customerEmail ? `מייל לקוחה: ${customerEmail}` : null,
      `מחיר: ₪${b.price}`,
      "מקדמה שולמה ✓",
      b.notes ? `הערות: ${b.notes}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
    startISO: `${b.session_date}T${String(b.start_time).slice(0, 5)}:00`,
    endISO: `${b.session_date}T${String(b.end_time).slice(0, 5)}:00`,
    location: "תלמוד ירושלמי 24, בית שמש",
    attendees: customerEmail ? [customerEmail] : [],
  });
  if (event) {
    await supabaseAdmin.from("bookings").update({ google_event_id: event.id }).eq("id", b.id);
  }

  // Award cashback loyalty credit (if this customer is enrolled) on the
  // real amount paid, now that payment is actually confirmed — but never
  // for a customer who currently has an active, non-expired studio-visit
  // pass with entries left: per the pass's terms, no cashback accrues on
  // ANY booking while it's active, extra hours included. Re-checked fresh
  // here (not threaded through from placeBooking) since deposit
  // confirmation can happen well after the booking was first created.
  let cashbackEarned = 0;
  try {
    const { data: activePasses } = await supabaseAdmin
      .from("subscription_passes")
      .select("entries_used, total_entries, expires_at")
      .eq("user_id", b.user_id)
      .eq("status", "active");
    const hasActivePass = (activePasses ?? []).some(
      (p) => Number(p.entries_used) < Number(p.total_entries) && new Date(p.expires_at) >= new Date(),
    );
    // The newborn 3-hour package is a fixed final price: no cashback accrues on it.
    if (!hasActivePass && b.package !== "morning") {
      const { awardCashback } = await import("@/lib/loyalty");
      const earned = await awardCashback(supabaseAdmin, b.user_id, Number(b.price));
      if (earned > 0) {
        await supabaseAdmin.from("bookings").update({ cashback_awarded: earned }).eq("id", b.id);
        cashbackEarned = earned;
      }
    }
  } catch (e) {
    console.error("[SWEETBABY] cashback award (booking) failed", e);
  }

  // Issues a real temporary door passcode (TTLock) for the booked window,
  // best-effort — never blocks the confirmation itself if it fails.
  let doorCode: string | null = null;
  if (b.contact_phone) {
    try {
      const { issueDoorCodeForBooking } = await import("@/integrations/ttlock/client.server");
      const doorCodeResult = await issueDoorCodeForBooking({
        phone: b.contact_phone,
        date: b.session_date,
        startTime: String(b.start_time).slice(0, 5),
        endTime: String(b.end_time).slice(0, 5),
        label: b.contact_name ? `${b.contact_name} סטודיו` : `הזמנה ${b.id.slice(0, 8)}`,
      });
      if (doorCodeResult) {
        doorCode = doorCodeResult.code;
        await supabaseAdmin
          .from("bookings")
          .update({
            door_code: doorCodeResult.code,
            ttlock_keyboard_pwd_id: doorCodeResult.keyboardPwdId,
            ttlock_lock_id: doorCodeResult.lockId,
          })
          .eq("id", b.id);
      }
    } catch (e) {
      console.error("[SWEETBABY] TTLock door code issue (booking) failed", e);
    }
  }

  // This is the actual "you're reserved" confirmation — sent only now,
  // after payment/receipt was confirmed, never earlier. It's a FULL order
  // summary: price breakdown, the signed questionnaire, arrival directions,
  // door code, and the uploaded payment receipt attached as a file.
  try {
    const intakePayload = await fetchLatestIntake(supabaseAdmin, b.user_id);
    const receiptAttachment = await fetchReceiptAttachment(supabaseAdmin, b.deposit_receipt_url ?? null);
    const reservedItemDetails = await resolveReservedItemDetails(supabaseAdmin, b.reserved_items);

    const html = buildBookingSummaryHtml({
      heading: "אישור הזמנה — השכרת סטודיו ✓",
        guestSignupHtml: await (await import("@/lib/guest-claim.server")).guestSignupBlock(b.user_id, "booking", b.id, Number(b.price ?? 0)),
      familyRoomSlots: (b as any).family_room_slots ?? null,
      intro:
        "קיבלנו את התשלום/האסמכתא, וההזמנה מאושרת — התאריך שוריין עבורך בפועל ביומן הסטודיו. למטה תמצאי סיכום מלא של ההזמנה, פרטי הגעה, וקובץ האסמכתא ששלחת מצורף להמשך תיעוד. מחכות לפגוש אותך!",
      booking: {
        id: b.id,
        contact_name: b.contact_name,
        session_date: b.session_date,
        start_time: b.start_time,
        end_time: b.end_time,
        price: b.price,
        deposit_amount: b.deposit_amount,
        balance_amount: b.balance_amount,
        balance_method: b.balance_method ?? null,
        notes: b.notes,
        reserved_items: b.reserved_items ?? [],
        reserved_item_details: reservedItemDetails,
      },
      intakePayload,
      footerNote: receiptAttachment ? "קובץ האסמכתא שצירפת מופיע כקובץ מצורף למייל זה." : undefined,
      doorCode,
      cashbackEarned,
    });

    const { sendStudioAndCustomer } = await import("@/integrations/google/gmail.server");
    await sendStudioAndCustomer({
      customerEmail,
      subject: `אישור הזמנה — השכרת סטודיו #${b.id.slice(0, 8)} · Sweetbaby`,
      html,
      attachments: receiptAttachment ? [receiptAttachment] : undefined,
    });
  } catch (e) {
    console.error("[SWEETBABY] deposit confirmation email failed", e);
  }

  // A real phone call from the studio's line reading back the booking +
  // door code — best-effort, never blocks the confirmation.
  if (b.contact_phone) {
    try {
      const { sendYemotVoiceMessage } = await import("@/integrations/yemot/campaign.server");
      const text = `שלום ${b.contact_name || ""}, ההזמנה שלך בסטודיו סוויט בייבי אושרה. התאריך ${b.session_date} בשעה ${String(b.start_time).slice(0, 5)}.${
        doorCode ? ` קוד הכניסה שלך הוא ${doorCode.split("").join(" ")}. לחצי סולמית אחרי הקשת הקוד.` : ""
      } מחכות לך, ביי!`;
      const outboundText = "שלום, ההזמנה שלך בסטודיו סוויט בייבי אושרה. תתקשרי בבקשה חזרה לשמיעת כל הפרטים.";
      await sendYemotVoiceMessage({ phone: b.contact_phone, text, outboundText, label: `אישור הזמנה ${b.id.slice(0, 8)}` });
    } catch (e) {
      console.error("[SWEETBABY] Yemot confirmation call (booking) failed", e);
    }
  }

  return { doorCode, cashbackEarned };
}

/**
 * Writes the studio booking into the Google Calendar and sends the FULL
 * order-summary "reservation confirmed" email (price breakdown, questionnaire,
 * arrival details, and the uploaded payment receipt attached as a file).
 * Called only once the customer has actually paid the deposit (bank transfer
 * / Bit receipt or an online card payment), so unpaid holds never block the
 * calendar or trigger this email.
 */
export const confirmBookingDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: b, error } = await supabase
      .from("bookings")
      .select(
        "id, user_id, session_date, start_time, end_time, price, deposit_amount, balance_amount, balance_method, notes, reserved_items, contact_name, contact_phone, contact_email, deposit_receipt_url, google_event_id, door_code",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (error || !b) throw new Error("השריון לא נמצא");
    if (b.user_id !== userId) throw new Error("אין הרשאה");
    if (b.google_event_id) {
      // Already confirmed on an earlier visit (calendar/email already sent).
      // If she's revisiting this exact confirmation screen and no door code
      // was ever issued (e.g. this booking predates the TTLock feature, or
      // the first attempt failed), backfill one now instead of just
      // returning null forever — this is exactly the "no code, no error"
      // symptom reported live: re-confirming an already-confirmed booking
      // used to skip issuance entirely, silently.
      let doorCode = ((b as any).door_code as string | null) ?? null;
      if (!doorCode && b.contact_phone) {
        try {
          const { issueDoorCodeForBooking } = await import("@/integrations/ttlock/client.server");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const doorCodeResult = await issueDoorCodeForBooking({
            phone: b.contact_phone,
            date: b.session_date,
            startTime: String(b.start_time).slice(0, 5),
            endTime: String(b.end_time).slice(0, 5),
            label: b.contact_name ? `${b.contact_name} סטודיו` : `הזמנה ${b.id.slice(0, 8)}`,
          });
          if (doorCodeResult) {
            doorCode = doorCodeResult.code;
            await supabaseAdmin
              .from("bookings")
              .update({
                door_code: doorCodeResult.code,
                ttlock_keyboard_pwd_id: doorCodeResult.keyboardPwdId,
                ttlock_lock_id: doorCodeResult.lockId,
              })
              .eq("id", b.id);
            // A freshly-backfilled code was never spoken on the original
            // confirmation call (that already happened, without a code) —
            // send one now so she actually hears it, not just sees it on
            // this revisit of the screen.
            try {
              const { sendYemotVoiceMessage } = await import("@/integrations/yemot/campaign.server");
              const text = `שלום ${b.contact_name || ""}, קוד הכניסה שלך לסטודיו סוויט בייבי הוא ${doorCode.split("").join(" ")}. לחצי סולמית אחרי הקשת הקוד. מחכות לך!`;
              const outboundText = "שלום, יש לך קוד כניסה חדש לסטודיו סוויט בייבי. תתקשרי בבקשה חזרה לשמיעתו.";
              await sendYemotVoiceMessage({ phone: b.contact_phone, text, outboundText, label: `קוד כניסה ${b.id.slice(0, 8)}` });
            } catch (e) {
              console.error("[SWEETBABY] Yemot backfilled door code call (booking) failed", e);
            }
          }
        } catch (e) {
          console.error("[SWEETBABY] TTLock door code backfill (booking) failed", e);
        }
      }
      return { ok: true, already: true, doorCode, cashbackEarned: 0 };
    }

    let customerEmail: string | undefined;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      customerEmail = pickBookingEmail((b as any).contact_email, user?.email);
    } catch {
      /* ignore */
    }

    try {
      const { doorCode, cashbackEarned } = await finalizeBookingConfirmation(b as unknown as ConfirmableBooking, customerEmail);
      return { ok: true, already: false, doorCode, cashbackEarned };
    } catch (e) {
      console.error("[SWEETBABY] deposit calendar sync failed", e);
      return { ok: false, already: false, doorCode: null as string | null, cashbackEarned: 0 };
    }
  });

/**
 * Admin-triggered equivalent of confirmBookingDeposit, for a booking that
 * came in through the phone bot (voice-booking.server.ts). A phone booking's
 * user_id is a fresh anonymous account minted server-side purely so the
 * `bookings` row satisfies its NOT NULL constraint — it's never actually
 * signed into in the customer's own browser, so she can never reach the
 * customer-triggered /deposit page (its auth check requires her session's
 * userId to match the booking's user_id). The generic "pay now" button in
 * her confirmation email also isn't booking-specific (see
 * buildPaymentButtonHtml — a flat constant URL), so there is currently no
 * automatic way to detect her payment either.
 *
 * This closes that gap the way the studio already handles phone/bank-
 * transfer payments in practice: a staff member sees the transfer/Bit
 * receipt actually arrive and confirms it here — same door code + full
 * order-summary email + Yemot voice call as a website booking gets, just
 * admin-triggered instead of customer-triggered. contactEmail is passed in
 * explicitly (from the admin_notifications row that createPhoneBooking
 * already wrote) since `bookings` itself has no email column — the address
 * the caller gave was never persisted anywhere else.
 */
const adminConfirmBookingInput = z.object({ id: z.string().uuid(), contactEmail: z.string().email().optional() });

export const adminConfirmPhoneBookingDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => adminConfirmBookingInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!roles?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: b, error } = await supabaseAdmin
      .from("bookings")
      .select(
        "id, user_id, session_date, start_time, end_time, price, deposit_amount, balance_amount, balance_method, notes, reserved_items, contact_name, contact_phone, contact_email, deposit_receipt_url, google_event_id, door_code",
      )
      .eq("id", data.id)
      .maybeSingle();
    if (error || !b) throw new Error("השריון לא נמצא");
    if (b.google_event_id) return { ok: true, already: true, doorCode: (b as any).door_code ?? null, cashbackEarned: 0 };

    try {
      const { doorCode, cashbackEarned } = await finalizeBookingConfirmation(b as unknown as ConfirmableBooking, data.contactEmail);
      return { ok: true, already: false, doorCode, cashbackEarned };
    } catch (e) {
      console.error("[SWEETBABY] admin phone-booking confirmation failed", e);
      return { ok: false, already: false, doorCode: null as string | null, cashbackEarned: 0 };
    }
  });

// ---------- pending phone-booking confirmation nudge ----------

// Grace period before nudging — long enough that a normal "she said she'd
// transfer it in a few minutes" isn't a false alarm, short enough that a
// booking doesn't sit forgotten for a whole day.
const PHONE_CONFIRM_REMINDER_AFTER_MINUTES = 120;
const STUDIO_OWNER_PHONE = "0548529277";

/**
 * A phone booking only ever reaches "confirmed" (door code + full email +
 * calendar event) through a staff member manually clicking "אשר תשלום
 * והנפק קוד" in /admin/notifications (see adminConfirmPhoneBookingDeposit's
 * own comment for why there's no automatic path). A notification sitting
 * unread/forgotten there means the customer's slot silently never gets
 * finalized. This scans for phone bookings still pending
 * PHONE_CONFIRM_REMINDER_AFTER_MINUTES after they came in, and places a
 * short Yemot voice call to the STUDIO'S OWN phone (not the customer's) —
 * an actual ring, not just another easy-to-miss notification. Fires at most
 * once per booking (tracked via a dedicated admin_notifications row, so a
 * repeat cron run never calls twice for the same booking). Meant to run
 * alongside runDueBookingReminders/runDueOrderReminders from the same
 * periodic /api/send-booking-reminders cron hit — no separate scheduler
 * needed.
 */
/** Owner decision 2026-11-16: automatic tzintuks are OFF (manual button only). */
const TZINTUK_AUTO_ENABLED = false;

export async function notifyPendingPhoneBookingConfirmations(): Promise<{ checked: number; called: number }> {
  // Owner decision 2026-11-16: no automatic tzintuks (also none to the owner herself).
  if (!(TZINTUK_AUTO_ENABLED as boolean)) return { checked: 0, called: 0 };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - PHONE_CONFIRM_REMINDER_AFTER_MINUTES * 60 * 1000).toISOString();

  const { data: candidates, error } = await supabaseAdmin
    .from("bookings")
    .select("id, contact_name, session_date, start_time, price, notes, created_at")
    .is("google_event_id", null)
    .neq("status", "cancelled")
    .lte("created_at", cutoff)
    .ilike("notes", "%התקבל בשיחה טלפונית%"); // set verbatim by createPhoneBooking — see voice-booking.server.ts
  if (error) {
    console.error("[SWEETBABY] pending phone booking scan failed", error);
    return { checked: 0, called: 0 };
  }

  let called = 0;
  for (const b of (candidates ?? []) as any[]) {
    try {
      // Already nudged for this exact booking? Skip — never call twice.
      const { data: already } = await supabaseAdmin
        .from("admin_notifications")
        .select("id")
        .eq("type", "phone_booking_reminder_call")
        .contains("body", { booking_id: b.id })
        .limit(1);
      if (already && already.length > 0) continue;

      const { sendYemotVoiceMessage } = await import("@/integrations/yemot/campaign.server");
      const text = `שלום, יש הזמנה טלפונית ממתינה לאישור תשלום בסטודיו סוויט בייבי. ${b.contact_name || "לקוחה"}, תאריך ${b.session_date} בשעה ${String(b.start_time).slice(0, 5)}, סכום ${b.price} שקל. אם ההעברה התקבלה, יש לאשר בממשק הניהול.`;
      const outboundText = "שלום, יש הזמנה טלפונית ממתינה לאישור תשלום. תתקשרי בבקשה חזרה לפרטים, או תבדקי בממשק הניהול.";
      await sendYemotVoiceMessage({ phone: STUDIO_OWNER_PHONE, text, outboundText, label: `תזכורת אישור טלפוני ${b.id.slice(0, 8)}` });
      called++;

      // Logged even though it's a call, not a written notification — this
      // row's only real job is the dedup check above (never call twice),
      // but it also leaves a visible trail of when each nudge went out.
      await supabaseAdmin.from("admin_notifications").insert({
        type: "phone_booking_reminder_call",
        title: `📞 תזכורת טלפונית: הזמנה ממתינה לאישור · ${b.contact_name ?? ""}`,
        body: { booking_id: b.id, session_date: b.session_date, start_time: b.start_time },
      });
    } catch (e) {
      console.error("[SWEETBABY] pending phone booking reminder call failed", e);
    }
  }
  return { checked: (candidates ?? []).length, called };
}

// ---------- pending props-rental phone request nudge ----------

// Same grace period as the phone-booking confirmation nudge above — long
// enough that a message left minutes ago isn't a false alarm.
const PROPS_REQUEST_REMINDER_AFTER_MINUTES = 120;

/**
 * Mirrors notifyPendingPhoneBookingConfirmations above, but for props-only
 * phone requests (voice-chat.server.ts's request_props_rental tool) — those
 * never create a booking row, only an admin_notifications row of type
 * "voice_message" with body.context === PROPS_REQUEST_CONTEXT_MARKER, so
 * "still pending" here means that row's read_at is still null (nobody in
 * /admin/notifications has marked it read/handled yet). Fires at most once
 * per notification (tracked via a dedicated admin_notifications row, exactly
 * like the phone-booking version). Meant to run alongside the other reminder
 * scans from the same periodic /api/send-booking-reminders cron hit.
 */
export async function notifyPendingPropsRequests(): Promise<{ checked: number; called: number }> {
  // Owner decision 2026-11-16: no automatic tzintuks (also none to the owner herself).
  if (!(TZINTUK_AUTO_ENABLED as boolean)) return { checked: 0, called: 0 };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const cutoff = new Date(Date.now() - PROPS_REQUEST_REMINDER_AFTER_MINUTES * 60 * 1000).toISOString();

  const { data: candidates, error } = await supabaseAdmin
    .from("admin_notifications")
    .select("id, body, created_at")
    .eq("type", "voice_message")
    .is("read_at", null)
    .lte("created_at", cutoff)
    .contains("body", { context: PROPS_REQUEST_CONTEXT_MARKER });
  if (error) {
    console.error("[SWEETBABY] pending props request scan failed", error);
    return { checked: 0, called: 0 };
  }

  let called = 0;
  for (const n of (candidates ?? []) as any[]) {
    try {
      // Already nudged for this exact notification? Skip — never call twice.
      const { data: already } = await supabaseAdmin
        .from("admin_notifications")
        .select("id")
        .eq("type", "props_request_reminder_call")
        .contains("body", { notification_id: n.id })
        .limit(1);
      if (already && already.length > 0) continue;

      const phone = n.body?.phone ?? "";
      const { sendYemotVoiceMessage } = await import("@/integrations/yemot/campaign.server");
      const text = `שלום, יש בקשה טלפונית להשכרת אביזרים שממתינה לטיפול בסטודיו סוויט בייבי, מהמספר ${phone || "לא ידוע"}. יש לבדוק בממשק הניהול.`;
      const outboundText = "שלום, יש בקשת אביזרים טלפונית שממתינה לטיפול. תבדקי בממשק הניהול.";
      await sendYemotVoiceMessage({ phone: STUDIO_OWNER_PHONE, text, outboundText, label: `תזכורת בקשת אביזרים ${n.id.slice(0, 8)}` });
      called++;

      await supabaseAdmin.from("admin_notifications").insert({
        type: "props_request_reminder_call",
        title: "📞 תזכורת טלפונית: בקשת השכרת אביזרים ממתינה לטיפול",
        body: { notification_id: n.id, phone },
      });
    } catch (e) {
      console.error("[SWEETBABY] pending props request reminder call failed", e);
    }
  }
  return { checked: (candidates ?? []).length, called };
}

// ---------- opt-in reminder, customer-chosen hours-before ----------

// Half an hour of slack either side of her chosen "hours before" — the
// scheduler runs every 15-30 min, not continuously, so the exact instant
// almost never lines up perfectly.
const REMINDER_WINDOW_SLACK_HOURS = 0.5;

/**
 * Scans for confirmed bookings where the customer opted into a reminder on
 * the deposit/checkout screen (reminder_hours_before set) and hasn't had it
 * sent yet, and — once her chosen "hours before" window arrives — emails her
 * the full order summary AND places a short Yemot voice call. Replaces the
 * old fixed-12h/4h automatic reminders: now nobody gets a reminder unless
 * she asked for one, at the timing she picked. Meant to be called
 * periodically (e.g. every 30 min) by an external scheduler hitting
 * /api/send-booking-reminders — see that route. Not wrapped in
 * createServerFn/requireSupabaseAuth on purpose: this runs as a trusted
 * service job, not on behalf of a logged-in user.
 */
export async function runDueBookingReminders(): Promise<{ checked: number; sent: number }> {
  // Owner rule: no automatic mail on Shabbat / yom tov or in the hours around it — sent on a later run.
  if (isQuietForMail()) return { checked: 0, sent: 0 };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Bound the query to the next 3 days so we don't scan the whole table
  // (a reminder can be asked for up to 48h ahead — see the deposit page);
  // the precise per-booking window is checked in JS below.
  const today = new Date();
  const windowEnd = new Date(today.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const { data: candidates, error } = await supabaseAdmin
    .from("bookings")
    .select(
      "id, user_id, session_date, start_time, end_time, price, deposit_amount, balance_amount, balance_method, notes, reserved_items, contact_name, contact_phone, contact_email, google_event_id, reminder_sent_at, reminder_hours_before, status",
    )
    .is("reminder_sent_at", null)
    .not("reminder_hours_before", "is", null) // opt-in only
    .neq("status", "cancelled")
    .not("google_event_id", "is", null) // only actually-confirmed bookings
    .gte("session_date", today.toISOString().slice(0, 10))
    .lte("session_date", windowEnd);

  if (error) {
    console.error("[SWEETBABY] reminder scan failed", error);
    return { checked: 0, sent: 0 };
  }

  const now = Date.now();
  let sent = 0;

  for (const b of candidates ?? []) {
    const hoursBefore = Number((b as any).reminder_hours_before);
    if (!hoursBefore || hoursBefore <= 0) continue;
    const startISO = `${b.session_date}T${String(b.start_time).slice(0, 5)}:00`;
    const startMs = new Date(startISO).getTime();
    const hoursUntil = (startMs - now) / (1000 * 60 * 60);
    // Not too early; and if a quiet period (Shabbat) made us miss the exact window, still send until the session starts.
    if (hoursUntil > hoursBefore + REMINDER_WINDOW_SLACK_HOURS || hoursUntil <= 0) continue;

    try {
      const {
        data: { user },
      } = await supabaseAdmin.auth.admin.getUserById(b.user_id);
      const customerEmail = pickBookingEmail((b as any).contact_email, user?.email);

      const intakePayload = await fetchLatestIntake(supabaseAdmin, b.user_id);
      const reservedItemDetails = await resolveReservedItemDetails(supabaseAdmin, b.reserved_items as string[] | null);
      const html = buildBookingSummaryHtml({
        heading: "תזכורת: הצילומים שלך מתקרבים ⏰",
        familyRoomSlots: (b as any).family_room_slots ?? null,
        reminderActions: true,
        intro: `רק תזכורת חמה — הצילומים שלך בסטודיו Sweetbaby מתקיימים בעוד כ-${hoursBefore} שעות. למטה סיכום ההזמנה ופרטי ההגעה, שיהיה קל להתארגן.`,
        booking: {
          id: b.id,
          contact_name: b.contact_name,
          session_date: b.session_date,
          start_time: b.start_time,
          end_time: b.end_time,
          price: b.price,
          deposit_amount: b.deposit_amount,
          balance_amount: b.balance_amount,
          balance_method: b.balance_method,
          notes: b.notes,
          reserved_items: (b.reserved_items as string[] | null) ?? [],
          reserved_item_details: reservedItemDetails,
        },
        intakePayload,
      });

      const { sendStudioAndCustomer } = await import("@/integrations/google/gmail.server");
      await sendStudioAndCustomer({
        customerEmail,
        subject: `תזכורת לצילומים המתקרבים #${b.id.slice(0, 8)} · Sweetbaby`,
        html,
      });

      if (b.contact_phone) {
        try {
          const { sendYemotVoiceMessage } = await import("@/integrations/yemot/campaign.server");
          const text = `שלום ${b.contact_name || ""}, תזכורת מסטודיו סוויט בייבי — הצילומים שלך מתקיימים בעוד כ-${hoursBefore} שעות, ב-${String(b.start_time).slice(0, 5)}. מחכות לך!`;
          const outboundText = "שלום, תזכורת מסטודיו סוויט בייבי — יש לך צילומים בקרוב. תתקשרי בבקשה חזרה לפרטים.";
          await sendYemotVoiceMessage({ phone: b.contact_phone, text, outboundText, label: `תזכורת ${hoursBefore} שעות ${b.id.slice(0, 8)}` });
        } catch (e) {
          console.error("[SWEETBABY] Yemot reminder call (booking) failed", e);
        }
      }

      await supabaseAdmin.from("bookings").update({ reminder_sent_at: new Date().toISOString() }).eq("id", b.id);
      sent += 1;
    } catch (e) {
      console.error("[SWEETBABY] reminder send failed for booking", b.id, e);
    }
  }

  return { checked: (candidates ?? []).length, sent };
}

// How close to the hold's actual expiry (PENDING_HOLD_MINUTES) a booking
// has to be before it's reminded — wide enough to safely catch every
// eligible booking even if the cron that calls this only runs every
// 15-30 min (see api.send-booking-reminders.ts's own doc comment), without
// being so wide it reminds someone who still has plenty of time left.
// Studio hold = PENDING_HOLD_MINUTES (2h). Two reminders: ~45 min and ~100 min after the request (the 2nd = last call).
const STUDIO_HOLD_REMINDER_AT_MINUTES = [45, 100];

/**
 * A booking placed on the website but never paid for holds its slot for
 * PENDING_HOLD_MINUTES (availability.server.ts) before it's silently
 * released back to availability — today with no word to the customer at
 * all, even though she already showed real intent by picking a slot. This
 * sends one "your spot is still held, finish in X minutes" email shortly
 * before that silent release, with a link straight back to her deposit
 * page. Phone bookings are skipped — they have a much longer,
 * staff-confirmed hold (PHONE_BOOKING_HOLD_MINUTES) and no self-serve
 * deposit page to link back to.
 */
export async function runDueAbandonedHoldReminders(): Promise<{ checked: number; sent: number }> {
  // Owner rule: no automatic mail on Shabbat / yom tov or in the hours around it — sent on a later run.
  if (isQuietForMail()) return { checked: 0, sent: 0 };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Anything older than the hold window has either converted or already been released.
  const windowStart = new Date(Date.now() - PENDING_HOLD_MINUTES * 60_000).toISOString();

  const { data: candidates, error } = await supabaseAdmin
    .from("bookings")
    .select("id, user_id, session_date, start_time, contact_name, contact_email, notes, created_at, hold_reminders_sent")
    .eq("deposit_status", "pending")
    .neq("status", "cancelled")
    .lt("hold_reminders_sent", STUDIO_HOLD_REMINDER_AT_MINUTES.length)
    .gte("created_at", windowStart);

  if (error) {
    console.error("[SWEETBABY] abandoned-hold reminder scan failed", error);
    return { checked: 0, sent: 0 };
  }

  const now = Date.now();
  let sent = 0;

  for (const b of candidates ?? []) {
    if (b.notes?.includes(PHONE_BOOKING_NOTES_MARKER)) continue;
    const done = Number((b as any).hold_reminders_sent ?? 0);
    const ageMinutes = (now - new Date(b.created_at as string).getTime()) / 60_000;
    const minutesLeft = PENDING_HOLD_MINUTES - ageMinutes;
    if (minutesLeft <= 0 || ageMinutes < STUDIO_HOLD_REMINDER_AT_MINUTES[done]) continue;
    const isLast = done + 1 >= STUDIO_HOLD_REMINDER_AT_MINUTES.length;

    try {
      const {
        data: { user },
      } = await supabaseAdmin.auth.admin.getUserById(b.user_id);
      const customerEmail = pickBookingEmail((b as any).contact_email, user?.email);
      // A phone-only account's "email" is a synthetic placeholder nobody reads — still count it as reminded.
      if (customerEmail && !isPlaceholderEmail(customerEmail)) {
        const when = `${new Date(`${b.session_date}T00:00:00`).toLocaleDateString("he-IL", { day: "numeric", month: "long" })} בשעה ${String(b.start_time).slice(0, 5)}`;
        const html = buildStudioMailHtml({ title: isLast ? "תזכורת אחרונה — ההזמנה עדיין לא סגורה" : "ההזמנה שלך עדיין לא סגורה", innerHtml: `
          <p>שלום ${b.contact_name || ""},</p>
          <p>ביקשת לשריין את הסטודיו Sweetbaby ל-${when}. <strong>ההזמנה עדיין לא סגורה</strong> — כרגע התאריך רק נשמר זמנית ${isLast ? `ועוד כ-${Math.max(1, Math.round(minutesLeft))} דקות ישתחרר` : `לכמה שעות`}.</p>
          <p style="background:#fff4d6;border-radius:12px;padding:10px 14px"><strong>חשוב:</strong> גם אם שילמת או את מתכננת לשלם באשראי — בקשת ההזמנה לבדה לא סוגרת כלום. צריך להיכנס לעמוד התשלום ולהשלים אותו (תשלום מקדמה או צירוף אסמכתא). רק אז יש שריון סופי ואישור.</p>
          ${buildContinueOrderHtml(`https://sweetbabyphoto.shop/deposit/booking/${b.id}`)}` });
        const { sendGmail } = await import("@/integrations/google/gmail.server");
        // Customer only — the studio already got the request mail; a copy of every reminder would flood its inbox.
        await sendGmail({ to: customerEmail, subject: isLast ? "תזכורת אחרונה: ההזמנה שלך בסטודיו עדיין לא סגורה ⏳" : "ההזמנה שלך בסטודיו עדיין לא סגורה — להשלמה בלחיצה", html });
      }
      await supabaseAdmin.from("bookings").update({ hold_reminders_sent: done + 1, abandoned_hold_reminder_sent_at: new Date().toISOString() } as any).eq("id", b.id);
      sent += 1;
    } catch (e) {
      console.error("[SWEETBABY] abandoned-hold reminder send failed for booking", b.id, e);
    }
  }

  return { checked: (candidates ?? []).length, sent };
}


/** Admin button: emails the customer a "finish your deposit" reminder with the payment link (uses the booking's own email, else the account's). */
export const sendBookingPaymentReminder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    if (!roles?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: b } = await supabaseAdmin
      .from("bookings")
      .select("id, user_id, session_date, start_time, contact_name, contact_email, deposit_status, status")
      .eq("id", data.id)
      .maybeSingle();
    if (!b) throw new Error("ההזמנה לא נמצאה");
    if (b.deposit_status !== "pending" || b.status === "cancelled") return { sent: false as const, reason: "already_paid_or_cancelled" as const };

    let accountEmail: string | undefined;
    try {
      const {
        data: { user },
      } = await supabaseAdmin.auth.admin.getUserById(b.user_id);
      accountEmail = user?.email ?? undefined;
    } catch {
      /* ignore */
    }
    const customerEmail = pickBookingEmail(b.contact_email, accountEmail);
    if (!customerEmail) return { sent: false as const, reason: "no_email" as const };

    const when = `${new Date(`${b.session_date}T00:00:00`).toLocaleDateString("he-IL", { day: "numeric", month: "long" })} בשעה ${String(b.start_time).slice(0, 5)}`;
    const html = buildStudioMailHtml({ title: `תזכורת להשלמת ההזמנה`, innerHtml: `
      <p>שלום ${b.contact_name || ""},</p>
      <p>ההזמנה שלך לסטודיו Sweetbaby ל-${when} עדיין ממתינה לתשלום המקדמה. כדי שנוכל לשריין לך את המקום סופית — אפשר להשלים את התשלום בלחיצה:</p>
      ${buildContinueOrderHtml(`https://sweetbabyphoto.shop/deposit/booking/${b.id}`)}
      <p style="color:#6b8a63;font-size:13px">יש שאלה? אפשר להתקשר או לכתוב: 054-8529277</p>` });
    const { sendStudioAndCustomer } = await import("@/integrations/google/gmail.server");
    await sendStudioAndCustomer({ customerEmail, subject: "תזכורת: השלמת תשלום המקדמה · Sweetbaby", html });
    return { sent: true as const };
  });
