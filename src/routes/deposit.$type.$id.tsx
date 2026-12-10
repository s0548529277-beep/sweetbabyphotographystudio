import { ColorHeart } from "@/components/Heart";
import { FlowProgress, flowStepsFor } from "@/components/FlowProgress";
import { isImmediateOrder } from "@/lib/orderSummary";
import { createFileRoute, Link, useNavigate, useBlocker } from "@tanstack/react-router";
import { BackButton, MissingList } from "@/components/FlowHelpers";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { ArrivalDirections } from "@/components/ArrivalDirections";
import { PayOnlineButton } from "@/components/PayOnlineButton";
import { confirmBookingDeposit } from "@/lib/bookings.functions";
import { confirmOrderDeposit } from "@/lib/orders.functions";
import { Copy, Check, Upload, Banknote, CreditCard, Wallet, PlayCircle, Bell } from "lucide-react";
import { StudioGuideModal } from "@/components/StudioGuideModal";
import { PrizeWheel } from "@/components/PrizeWheel";
import { isEligibleForWheel } from "@/lib/wheel-prizes";
import { isWheelEnabled } from "@/lib/wheel.functions";
import { heError } from "@/lib/he-errors";


export const Route = createFileRoute("/deposit/$type/$id")({
  component: Deposit,
  head: () => ({ meta: [{ title: "סיום תשלום | Sweetbaby" }, { name: "robots", content: "noindex, nofollow" }] }),
});

const BANK = { bank: "12", branch: "533", account: "648912", name: "מיכל סיבוני" };
// Bit and PayBox transfer to different numbers — never the bank account
// details above, which is what this screen showed here before (the "bit"
// method fell through to the same transfer-details block as "transfer").
const BIT_PAYBOX = { bit: "0559840237", paybox: "0553173954" };

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="w-full flex items-center justify-between p-4 rounded-2xl border border-border bg-card hover:border-primary transition-colors text-right"
    >
      <div>
        <div className="text-[11px] tracking-[0.2em] uppercase text-muted-foreground">{label}</div>
        <div className="font-display text-2xl text-primary" dir="ltr">
          {value}
        </div>
      </div>
      {copied ? <Check className="h-5 w-5 text-forest" /> : <Copy className="h-5 w-5 text-muted-foreground" />}
    </button>
  );
}

function Deposit() {
  const { user, loading: authLoading } = useAuth();
  const { type, id } = Route.useParams();
  const nav = useNavigate();
  // Customers arrive here straight from the "request received" email's
  // button — if they're signed out, send them to log in and right back here.
  useEffect(() => {
    if (!authLoading && !user) {
      nav({ to: "/auth", search: { redirect: `/deposit/${type}/${id}` } as any });
    }
  }, [authLoading, user, type, id, nav]);
  const isStudio = type === "booking";
  const [record, setRecord] = useState<any>(null);
  const [file, setFile] = useState<File | null>(null);
  // Studio rentals are digital-payment only — no cash deposit.
  const [method, setMethod] = useState<"cash" | "transfer" | "bit" | "card">(isStudio ? "transfer" : "cash");
  const [uploading, setUploading] = useState(false);
  const [done, setDone] = useState(false);
  const [confirmedPaid, setConfirmedPaid] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [doorCode, setDoorCode] = useState<string | null>(null);
  const [cashbackEarned, setCashbackEarned] = useState(0);
  const [wantsReminder, setWantsReminder] = useState(false);
  const [reminderHoursBefore, setReminderHoursBefore] = useState("12");
  const confirmDeposit = useServerFn(confirmBookingDeposit);
  const confirmOrder = useServerFn(confirmOrderDeposit);
  const fetchWheelEnabled = useServerFn(isWheelEnabled);
  const [wheelEnabled, setWheelEnabled] = useState(false);
  // Props order lines — shown in the summary card only when she opens the list.
  const [orderLines, setOrderLines] = useState<Array<{ id: string; item_name: string; item_sku: string; quantity: number; price: number }>>([]);
  useEffect(() => {
    if (isStudio) return;
    (supabase.from("order_items") as any)
      .select("id, item_name, item_sku, quantity, price")
      .eq("order_id", id)
      .then(({ data }: any) => setOrderLines(data ?? []));
  }, [isStudio, id, user?.id]);

  useEffect(() => {
    const table = type === "booking" ? "bookings" : "orders";
    (supabase.from(table) as any)
      .select("*")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }: any) => setRecord(data));
  }, [type, id, user?.id]);

  useEffect(() => {
    if (isStudio) fetchWheelEnabled({}).then((r) => setWheelEnabled(r.enabled));
  }, [isStudio]);

  const total = record?.price ?? record?.total ?? 0;
  // Studio rentals only require a ₪90 deposit up front; the rest is paid at the studio.
  const payNow = isStudio ? Math.min(90, total) : total;
  const balanceLeft = Math.max(0, total - payNow);
  // Non-cash payments only reserve the date once a receipt is attached
  // OR the customer explicitly confirms the payment was made.
  const showReceiptUpload = method !== "cash";
  const pickupTime = record?.pickup_at
    ? String(record.pickup_at).slice(11, 16)
    : null;
  const timeText = isStudio
    ? record?.start_time
      ? `${new Date(record.session_date ?? Date.now()).toLocaleDateString("he-IL")} · ${String(record.start_time).slice(0, 5)}–${String(record.end_time).slice(0, 5)}`
      : ""
    : record?.session_date || record?.scheduled_date
      ? `${new Date(record.session_date ?? record.scheduled_date).toLocaleDateString("he-IL")}${pickupTime ? ` · ${pickupTime}` : ""}`
      : "";


  const submit = async () => {
    if (!user) return;
    if (showReceiptUpload && !file && !confirmedPaid) {
      toast.error("יש לצרף אסמכתא או לאשר שהתשלום בוצע כדי לשריין את התאריך");
      return;
    }
    setUploading(true);
    try {
      const table = type === "booking" ? "bookings" : "orders";
      let receiptPath: string | null = null;
      if (showReceiptUpload && file) {
        const ext =
          file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
        receiptPath = `${user.id}/${type}-${id}-${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from("receipts").upload(receiptPath, file, { upsert: false });
        if (upErr) throw upErr;
      }
      const { error: updErr } = await (supabase.from(table) as any)
        .update({
          deposit_receipt_url: receiptPath,
          deposit_status: method === "cash" ? "cash_pending" : "submitted",
          balance_method: method,
          deposit_amount: payNow,
          balance_amount: balanceLeft,
        })
        .eq("id", id);
      if (updErr) throw updErr;
      // Separate, best-effort update — the reminder opt-in must never be
      // able to block the actual payment confirmation above (e.g. if the
      // reminder_hours_before migration hasn't been run yet on this
      // database, this fails on its own instead of taking the whole
      // confirmation down with it).
      if (wantsReminder) {
        try {
          await (supabase.from(table) as any).update({ reminder_hours_before: Number(reminderHoursBefore) }).eq("id", id);
        } catch (e) {
          console.error("[SWEETBABY] reminder opt-in save failed", e);
        }
      }
      // The studio slot is written to the calendar only now — after the
      // deposit was actually transferred / a receipt was uploaded.
      if (isStudio && method !== "cash") {
        try {
          const res = await confirmDeposit({ data: { id } });
          if (res?.doorCode) setDoorCode(res.doorCode);
          if (res?.cashbackEarned) setCashbackEarned(res.cashbackEarned);
        } catch (e) {
          console.error("[SWEETBABY] calendar sync after deposit failed", e);
        }
      }
      // Props/equipment orders: send the final "אישור הזמנה — השכרת אביזרים"
      // email (with the receipt attached, if one was uploaded) once payment
      // is completed — any method, cash included.
      if (!isStudio) {
        try {
          const res = await confirmOrder({ data: { id } });
          if (res?.doorCode) setDoorCode(res.doorCode);
          if (res?.cashbackEarned) setCashbackEarned(res.cashbackEarned);
        } catch (e) {
          console.error("[SWEETBABY] order confirmation email trigger failed", e);
        }
      }
      toast.success(
        method === "cash"
          ? "מעולה! נחכה לך עם התשלום במזומן ביום האיסוף."
          : receiptPath
            ? "האסמכתא נשלחה והמועד נשמר ביומן. נאשר לך במייל תוך זמן קצר."
            : "התאריך נשמר ביומן. התשלום יאומת ויסומן כ'שולם' בהמשך, עד לסיום ההזמנה.",
      );
      setDone(true);

    } catch (err: any) {
      toast.error(heError(err, "שגיאה בשליחה"));
    } finally {
      setUploading(false);
    }
  };

  // Leaving this page before the order is closed: ask once more, explaining the hold is temporary (owner request 2026-11-22).
  const holdHours = isStudio ? 2 : 4;
  const stillOpen = !!record && record.deposit_status === "pending" && record.status !== "cancelled" && !done;
  const blocker: any = (useBlocker as any)({
    shouldBlockFn: () => stillOpen,
    enableBeforeUnload: () => stillOpen,
    withResolver: true,
  });

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      {blocker?.status === "blocked" && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" dir="rtl" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-3xl bg-card p-6 shadow-xl">
            <h2 className="font-display text-2xl text-primary mb-3">רגע, ההזמנה עדיין לא סגורה</h2>
            <p className="text-sm leading-relaxed mb-2">
              {isStudio ? "התאריך" : "האביזרים"} שמורים לך רק <strong>{holdHours} שעות</strong> מבקשת ההזמנה, ואחר כך {isStudio ? "הוא" : "הם"} עלולים להשתחרר ללקוחות אחרות.
            </p>
            <p className="text-sm leading-relaxed mb-5">
              גם אם שילמת או את מתכננת לשלם באשראי — צריך להשלים את ההזמנה בעמוד הזה כדי שתהיה סגורה. בלי זה אין שריון ואי אפשר לאסוף.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <Button className="rounded-full flex-1" onClick={() => blocker.reset?.()}>להשלים את ההזמנה עכשיו</Button>
              <Button variant="outline" className="rounded-full flex-1" onClick={() => blocker.proceed?.()}>אני בטוחה, לצאת בלי לסגור</Button>
            </div>
          </div>
        </div>
      )}
      <section className="container-page py-14 flex-1">
        <div className="max-w-4xl mx-auto">
          {!done && (
            <div className="mb-5 text-forest">
              <BackButton fallback={isStudio ? "/booking" : "/checkout"} label={isStudio ? "חזרה ליומן" : "חזרה להזמנה"} />
            </div>
          )}
          <FlowProgress steps={flowStepsFor(isStudio ? "studio" : "props")} current={isStudio ? 3 : 2} allDone={done} className="mb-6 max-w-2xl" onStepClick={(n) => { if (isStudio && n === 1) nav({ to: "/studio-rental" }); else nav({ to: "/edit-order", search: { kind: isStudio ? "booking" : "order", id } }); }} />
          <h1 className="font-display text-5xl text-primary mb-6">{done ? "ההזמנה אושרה ✓" : "סיום תשלום"}</h1>
          {isImmediateOrder(record?.session_date ?? record?.scheduled_date, record?.start_time ?? pickupTime) && (
            <div className="mb-6 rounded-2xl border-2 border-destructive/50 bg-destructive/10 p-4 text-sm leading-relaxed">
              <b>📞 בגלל שההזמנה בתוך 24 שעות — אנא התקשרי אלינו לוודא שהכול תקין.</b> מכיוון שמועד ההזמנה בתוך 24 השעות הקרובות, חשוב שתתקשרי בהקדם כדי לוודא שאין תקלה: <a href="tel:0548529277" className="font-bold underline">054-8529277</a>.
            </div>
          )}


          {done ? (
            <div className="space-y-6">
              <div className="glass-card rounded-3xl p-10 text-center">
                <div className="mx-auto h-14 w-14 rounded-full bg-forest/10 flex items-center justify-center mb-4">
                  <Check className="h-7 w-7 text-forest" />
                </div>
                <h2 className="font-display text-3xl text-primary mb-2">
                  {isStudio ? "אישור הזמנה — השכרת סטודיו ✓" : "אישור הזמנה — השכרת אביזרים ✓"}
                </h2>
                {timeText && (
                  <p className="text-primary font-medium mb-2">
                    {isStudio ? "השעות שלך הן " : "שעת האיסוף שלך: "}
                    <span dir="ltr">{timeText}</span> — יש להקפיד על הזמנים.
                  </p>
                )}
                {!isStudio && (
                  <p className="text-sm text-primary/80 mb-2">נא לתאם טלפונית איסוף אביזרים בשעה הרצויה · <span dir="ltr">054-8529277</span></p>
                )}
                <p className="text-muted-foreground mb-6">
                  {method === "cash"
                    ? `התשלום מראש — נא לבוא עם הסכום ₪${payNow} ולהביא סכום מדויק. אישור נשלח למייל.`
                    : file
                      ? "קיבלנו את האסמכתא ואישור נשלח למייל. מחכות לפגוש אותך!"
                      : "התאריך נשמר ואישור נשלח למייל. התשלום יאומת ויסומן כ'שולם' בהמשך, עד לסיום ההזמנה."}
                </p>
                {cashbackEarned > 0 && (
                  <div className="mx-auto max-w-sm mb-6 p-5 rounded-2xl text-center bg-gradient-to-br from-[#fdf3ec] to-[#f8e9d8] border border-[#f0d9b8] shadow-[0_6px_18px_-8px_rgba(201,153,74,0.35)]">
                    <p className="text-2xl leading-none mb-1">🎉✨🎊</p>
                    <p className="text-sm font-semibold text-[#6b4f1d] mb-0.5">צברת קאשבק!</p>
                    <p className="font-display text-3xl font-extrabold text-[#8a5a12]">₪{cashbackEarned.toFixed(0)}</p>
                    <p className="text-xs text-muted-foreground mt-1.5">זמין לשימוש בהזמנה הבאה שלך <ColorHeart kind="bot" /></p>
                  </div>
                )}
                {doorCode && (
                  <div className="mx-auto max-w-sm mb-6 p-4 rounded-2xl bg-[#faf7f4] border border-primary/10 text-center">
                    <p className="text-sm font-semibold text-primary mb-1">🔑 קוד כניסה לדלת הסטודיו</p>
                    <p className="font-display text-2xl tracking-widest text-primary mb-1" dir="ltr">
                      {doorCode}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      תקף רק בשעות ההשכרה שלך. אחרי הקשת הקוד יש ללחוץ על # לאישור. הקוד נשלח גם למייל.
                      {!isStudio && " הקוד לא פעיל בין 00:00 ל-07:00. אין לקחת או להחזיר אביזרים בלי לתאם טלפונית מראש · 054-8529277."}
                    </p>
                  </div>
                )}
                <Link to="/account">
                  <Button className="rounded-full">לחשבון שלי</Button>
                </Link>
                {isStudio && (
                  <div className="mt-6 pt-6 border-t border-primary/10 flex flex-col items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowGuide(true)}
                      className="inline-flex items-center gap-2 h-11 px-6 rounded-full bg-[#2d3d2b] text-[#f8ede4] text-sm font-semibold hover:bg-[#2d3d2b]/90 transition-colors"
                    >
                      <PlayCircle className="h-4 w-4" /> הדרכה מהסטודיו
                    </button>
                    <p className="text-xs text-muted-foreground max-w-sm text-center">
                      לפני ההגעה, כדאי לצפות בהדרכה הקצרה שלנו — איך להשתמש בציוד ובחלל הסטודיו.
                    </p>
                  </div>
                )}
              </div>
              {isStudio && record && isEligibleForWheel(record) && (wheelEnabled || record.wheel_prize) && (
                <PrizeWheel bookingId={record.id} initialPrizeId={record.wheel_prize} />
              )}
              <ArrivalDirections />
            </div>
          ) : (
            <>
            {record && (
              <div className="glass-card mb-6 rounded-3xl p-5 text-sm">
                <div className="mb-2 font-display text-xl text-primary">{isStudio ? "שריון סטודיו" : "השכרת אביזרים"}</div>
                <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 text-primary/80">
                  {record.contact_name && <div>שם: <b>{record.contact_name}</b></div>}
                  {timeText && <div>{isStudio ? "מועד" : "איסוף"}: <b dir="ltr">{timeText}</b></div>}
                  <div>סה״כ: <b>₪{total}</b>{isStudio && balanceLeft > 0 ? ` · יתרה ₪${balanceLeft} ביום הצילום` : ""}</div>
                </div>
                {!isStudio && orderLines.length > 0 && (
                  <details className="group mt-3 rounded-2xl border border-primary/10 bg-white/60 px-4 py-2">
                    <summary className="cursor-pointer select-none list-none text-primary font-medium flex items-center justify-between">
                      <span>רשימת הפריטים ({orderLines.reduce((a, l) => a + l.quantity, 0)})</span>
                      <span className="text-xs text-muted-foreground group-open:hidden">הצגה ▾</span>
                      <span className="hidden text-xs text-muted-foreground group-open:inline">הסתרה ▴</span>
                    </summary>
                    <ul className="mt-2 divide-y divide-border text-sm">
                      {orderLines.map((l) => (
                        <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                          <span className="min-w-0 truncate">{l.item_name} <span className="text-xs text-muted-foreground" dir="ltr">· {l.item_sku}{l.quantity > 1 ? ` ×${l.quantity}` : ""}</span></span>
                          <span className="font-display" dir="ltr">₪{Number(l.price) * l.quantity}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-6">
              <div className="glass-card rounded-3xl p-6 space-y-4">
                <div className="flex items-center gap-2 mb-2">
                  <CreditCard className="h-5 w-5 text-blush-deep" />
                  <h2 className="font-display text-xl text-primary">אופן תשלום</h2>
                </div>
                <div className={`grid gap-2 ${isStudio ? "grid-cols-3" : "grid-cols-4"}`}>
                  {(isStudio ? (["transfer", "bit", "card"] as const) : (["cash", "transfer", "bit", "card"] as const)).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMethod(m)}
                      className={`h-12 rounded-xl text-sm border transition-colors ${method === m ? "bg-primary text-primary-foreground border-primary" : "border-border bg-card hover:border-primary"}`}
                    >
                      {m === "cash" ? "מזומן" : m === "transfer" ? "העברה" : m === "bit" ? "Bit/PayBox" : "אשראי"}
                    </button>
                  ))}
                </div>

                {method === "cash" ? (

                  <div className="mt-2 p-5 rounded-2xl bg-blush/40 text-primary text-sm space-y-2">
                    <div className="flex items-center gap-2 font-medium">
                      <Wallet className="h-4 w-4 text-blush-deep" /> תשלום במזומן ביום האיסוף
                    </div>
                    <p className="text-muted-foreground">
                      התשלום מראש — נא לבוא עם הסכום <span className="text-primary font-semibold">{payNow}₪</span> ולהביא סכום מדויק. אין צורך באסמכתא.
                    </p>
                  </div>
                ) : (
                  method === "card" ? (
                  <div className="mt-2 space-y-3">
                    <div className="rounded-2xl border border-border p-4">
                      <PayOnlineButton
                        className="w-full"
                        label={`תשלום מאובטח באשראי · ₪${payNow}`}
                        note="החלון נפתח בתוך האתר. מיד לאחר התשלום אפשר לצרף כאן את אישור התשלום ולסיים את ההזמנה."
                      />
                    </div>
                    <div className="p-4 rounded-2xl bg-blush/40 text-primary text-sm">
                      אחרי התשלום באשראי — אפשר לצרף צילום מסך של אישור התשלום (מומלץ), או לאשר למטה שהתשלום בוצע. התאריך משתריין רק לאחר אחת מהשתיים.
                    </div>
                  </div>
                ) : method === "bit" ? (
                  <div className="space-y-3 pt-2">
                    <CopyRow label="ביט" value={BIT_PAYBOX.bit} />
                    <CopyRow label="פייבוקס" value={BIT_PAYBOX.paybox} />
                    <CopyRow label="על שם" value={BANK.name} />
                  </div>
                ) : (
                  <div className="space-y-3 pt-2">
                    <CopyRow label="בנק" value={BANK.bank} />
                    <CopyRow label="סניף" value={BANK.branch} />
                    <CopyRow label="חשבון" value={BANK.account} />
                    <CopyRow label="על שם" value={BANK.name} />
                  </div>
                ))}


                <div className="mt-2 p-4 rounded-2xl bg-primary text-primary-foreground text-center">
                  <div className="text-blush text-xs tracking-[0.3em] uppercase mb-1">{isStudio ? "מקדמה לתשלום עכשיו" : "סכום לתשלום"}</div>
                  <div className="font-display text-5xl text-blush">₪{payNow}</div>
                  {isStudio && balanceLeft > 0 && (
                    <div className="text-blush/80 text-xs mt-2">יתרה ₪{balanceLeft} תשולם ביום הצילום</div>
                  )}
                </div>
              </div>

              <div className="glass-card rounded-3xl p-6 space-y-4">
                <h2 className="font-display text-xl text-primary flex items-center gap-2">
                  <Upload className="h-5 w-5 text-blush-deep" />
                  {method === "cash" ? "אישור הזמנה" : "העלאת אסמכתא (מומלץ, לא חובה)"}
                </h2>

                {method === "cash" ? (
                  <div className="rounded-2xl border-2 border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                    בחרת בתשלום במזומן — לא נדרשת אסמכתא.
                    <br />
                    לחצי על "אישור הזמנה" למטה ונמתין לך ביום האיסוף.
                  </div>
                ) : (
                  <>
                    <p className="text-xs text-muted-foreground text-center -mt-1">
                      צילום מסך או PDF של אישור ההעברה/התשלום — הקובץ נגיש רק לצוות הסטודיו.
                    </p>
                    <label className="block border-2 border-dashed border-border rounded-2xl p-8 text-center cursor-pointer hover:border-primary transition-colors">
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      />
                      {file ? (
                        <div className="text-primary font-medium">{file.name}</div>
                      ) : (
                        <>
                          <Upload className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                          <div className="text-sm text-muted-foreground">צילום מסך של ההעברה (מומלץ, לא חובה)</div>
                        </>
                      )}
                    </label>

                    {!file && (
                      <label className="flex items-start gap-2 p-4 rounded-2xl border border-border bg-card cursor-pointer text-sm">
                        <input
                          type="checkbox"
                          checked={confirmedPaid}
                          onChange={(e) => setConfirmedPaid(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-primary"
                        />
                        <span className="text-muted-foreground">
                          אני מאשר/ת שביצעתי את התשלום ({method === "card" ? "אשראי" : method === "bit" ? "Bit/PayBox" : "העברה בנקאית"}) — בלי לצרף אסמכתא כרגע.
                        </span>
                      </label>
                    )}

                    <p className="text-xs text-muted-foreground text-center">
                      התאריך משתריין רק לאחר צירוף אסמכתא או אישור שהתשלום בוצע. התשלום עצמו יסומן כ'שולם' בהמשך, עד לסיום ההזמנה.
                    </p>
                  </>
                )}

                <div className="rounded-2xl border border-border p-4 space-y-3">
                  <label className="flex items-start gap-2 cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={wantsReminder}
                      onChange={(e) => setWantsReminder(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-primary"
                    />
                    <span className="flex items-center gap-1.5 text-primary font-medium">
                      <Bell className="h-4 w-4 text-blush-deep" /> תרצי תזכורת {isStudio ? "לפני הצילומים" : "לפני האיסוף"}?
                    </span>
                  </label>
                  {wantsReminder && (
                    <div className="pr-6">
                      <select
                        value={reminderHoursBefore}
                        onChange={(e) => setReminderHoursBefore(e.target.value)}
                        className="h-10 rounded-xl border border-border bg-card px-3 text-sm"
                      >
                        <option value="1">שעה לפני</option>
                        <option value="2">שעתיים לפני</option>
                        <option value="4">4 שעות לפני</option>
                        <option value="12">12 שעות לפני</option>
                        <option value="24">יום לפני</option>
                      </select>
                      <p className="text-xs text-muted-foreground mt-2">
                        נתקשר אלייך ממספר הסטודיו (077-2249299) עם תזכורת קצרה, וגם נשלח מייל.
                      </p>
                    </div>
                  )}
                </div>

                <MissingList
                  items={showReceiptUpload && !file && !confirmedPaid ? ["לצרף אסמכתא או צילום מסך של התשלום, או לסמן שביצעת את התשלום (התיבה למעלה)"] : []}
                />
                <Button
                  disabled={uploading || (showReceiptUpload && !file && !confirmedPaid)}
                  onClick={submit}
                  className="w-full h-12 rounded-full"
                >
                  {uploading
                    ? "שולח…"
                    : method === "cash"
                      ? "אישור הזמנה במזומן"
                      : file
                        ? "שליחת אסמכתא"
                        : "אישור תשלום ושריון התאריך"}
                </Button>
                <p className="text-[11px] text-muted-foreground text-center flex items-center justify-center gap-1">
                  <Banknote className="h-3 w-3" /> ביטול עד יום האירוע – ללא חיוב. ביום עצמו – חיוב מלא.
                </p>
              </div>
            </div>
            </>
          )}
        </div>
      </section>
      <Footer />
      <StudioGuideModal open={showGuide} onClose={() => setShowGuide(false)} />
    </div>
  );
}
