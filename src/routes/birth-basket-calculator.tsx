// מחשבון מימוש סל לידה, בנוי כמשפך (owner 2026-12-17: "תבנה אותו כמו משפך", בצבעי דף הלייף סטייל): one question on each screen with a progress bar,
// back / next, and the answer at the end. The customer picks her kupat holim, her supplementary insurance, how many earlier pregnancies she
// already redeemed the package in, whether part of this basket was already used (a doula, a prep course, recovery nights, ...), and the optional
// details Shulamit asks first; the last screen shows what is left, the receipts, the refund, the transfer difference and Michal's photo credit.
// Whoever cannot redeem (Meuhedet, a basket already used up, all pregnancies already redeemed) is offered a discount on the price list instead.
// Every number comes from the settings (birth-basket-calculator.ts; edited in /admin/birth-basket-calc), never from here; the colours are the
// lifestyle page's (HOUSE_VARS, the same scope as /lifestyle-home).
// 2026-12-17: the result says it is an estimate, NOT 100% exact (owner); Shulamit's answers of 13:38 / 13:50 are in the lib (numbers per kupa,
// refund 75% of the receipt, the usual consultation places, the highest insurance tier, a Leumit course already redeemed outside the basket).
// Linked from the birth-basket mail and the WhatsApp text. Not for search engines (it is a tool for people who got the link).
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AlertCircle, ArrowRight, Calculator, CheckCircle2, ClipboardList, Gift, Mail, MessageCircle, Phone } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { HOUSE_VARS } from "@/components/lifestyle/house-utils";
import { getBirthBasketCalc } from "@/lib/birth-basket-calculator.functions";
import {
  BIRTH_NUMBERS,
  CONSULTATION_PLACES_NOTE,
  ESTIMATE_NOTE,
  KUPOT,
  REFUND_FROM_RECEIPT_HINT,
  birthNeedsBasketCheck,
  birthNumberLabel,
  buildCalcSummary,
  calculate,
  countsAgainstBasket,
  discountedPrice,
  outsideBasketAmount,
  priceNumber,
  shekel,
  topInsuranceLabel,
  type CalcInput,
  type CalcResult,
  type KupaChoice,
} from "@/lib/birth-basket-calculator";
import { BASKET_CONTACTS, BIRTH_BASKET_FORM_URL, NEWBORN } from "@/lib/email-draft-design";

const WHATSAPP_LINE = "972534181051";
const MICHAL_EMAIL = "m0548529277@gmail.com";

export const Route = createFileRoute("/birth-basket-calculator")({
  loader: () => getBirthBasketCalc(),
  component: BirthBasketCalculator,
  head: () => ({
    meta: [
      { title: "מחשבון מימוש סל לידה | מיכל סיבוני" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "כמה נשאר לך בסל הלידה, על כמה קבלות משלמים וכמה חוזר אלייך. חישוב מהיר לפני מימוש ייעוץ שינה וצילום ניו בורן." },
      { property: "og:title", content: "מחשבון מימוש סל לידה" },
      { property: "og:url", content: "https://sweetbabyphoto.shop/birth-basket-calculator" },
    ],
    links: [{ rel: "canonical", href: "https://sweetbabyphoto.shop/birth-basket-calculator" }],
  }),
});

// the lifestyle page's look: cream page, forest header, sage progress, clay / sand accents, white cards with a warm line
const MUTED = "text-[var(--h-ink)] opacity-70";
const CHOICE_OFF = "border-[var(--h-line)] bg-white text-[var(--h-ink)] hover:border-[var(--h-forest)]";
const CHOICE_ON = "border-[var(--h-forest)] bg-[var(--h-forest)] text-[var(--h-cream)]";
const BTN_PRIMARY =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[var(--h-forest)] px-8 text-base font-medium text-[var(--h-cream)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-forest)]";
const BTN_SECONDARY =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-[var(--h-forest)] bg-white px-6 text-base font-medium text-[var(--h-forest)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-forest)]";
const FIELD = "mt-1 h-12 w-full rounded-xl border border-[var(--h-line)] bg-white px-3 text-base text-[var(--h-ink)]";

type StepId = "kupa" | "insurance" | "pregnancies" | "services" | "details" | "result";

function Row({ label, value, strong, note }: { label: string; value: string; strong?: boolean; note?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2.5 ${strong ? "" : "border-b border-[var(--h-line)]"}`}>
      <div className="min-w-0">
        <div className={strong ? "font-medium" : "text-sm"}>{label}</div>
        {note && <div className={`mt-0.5 text-xs ${MUTED}`}>{note}</div>}
      </div>
      <div className={`shrink-0 tabular-nums ${strong ? "font-display text-2xl text-[var(--h-forest)]" : "text-base"}`} dir="ltr">
        {value}
      </div>
    </div>
  );
}

function Choice({ on, onClick, children, className = "" }: { on: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`min-h-12 rounded-2xl border-2 px-5 text-base transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--h-forest)] ${on ? CHOICE_ON : CHOICE_OFF} ${className}`}
    >
      {children}
    </button>
  );
}

type NotEligible = Extract<CalcResult, { status: "not_eligible" }>;

/** The title and text for a customer who cannot redeem; the discount offer closes every one of them. */
function notEligibleCopy(r: NotEligible): { title: string; text: string } {
  const offer = r.discountPercent > 0 ? ` מיכל מציעה לך ${r.discountPercent}% הנחה מהמחירון.` : " מיכל תשמח לעזור לך לבחור חבילה.";
  if (r.reason === "meuhedet") {
    return { title: "מאוחדת", text: `מימוש סל הלידה דרך שולמית לא מתאים למבוטחות מאוחדת.${offer}` };
  }
  if (r.reason === "pregnancies") {
    return {
      title: "הזכאות כבר מומשה",
      text: `חבילת הריון ולידה של הקופה ניתנת עד ${r.maxPregnancies} הריונות, ולפי מה שסימנת היא כבר מומשה. כדאי לוודא מול הקופה.${offer}`,
    };
  }
  return r.remaining > 0
    ? { title: `נשאר בסל ${shekel(r.remaining)}`, text: `זה פחות מהמינימום למימוש (${shekel(r.minPartial)} בסל).${offer}` }
    : { title: "הסל כבר מומש", text: `לפי מה שסימנת, לא נשאר בסל כלום.${offer}` };
}

/** The regular newborn packages with the discount taken off (the prices come from the price list itself). */
function DiscountCard({ percent }: { percent: number }) {
  return (
    <div className="mt-5 rounded-2xl bg-[var(--h-wash)] p-4">
      <div className="flex items-center gap-2 font-display text-lg text-[var(--h-forest)]">
        <Gift className="size-5 text-[var(--h-clay)]" />
        {percent}% הנחה מהמחירון
      </div>
      <p className="mt-1 text-sm">על כל חבילות הניו בורן:</p>
      <ul className="mt-2 divide-y divide-[var(--h-line)]">
        {NEWBORN.pkgs.map((p) => {
          const base = priceNumber(p.price);
          return (
            <li key={p.name} className="flex items-baseline justify-between gap-4 py-2">
              <span className="text-sm">{p.name}</span>
              <span className="tabular-nums text-base" dir="ltr">
                <s className="mr-2 text-sm opacity-60">{shekel(base)}</s>
                {shekel(discountedPrice(base, percent))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}



/** "לשאלות ולתיאום": tap-to-call numbers (owner 2026-12-17: "מספרי טלפון תשים"); whoever cannot redeem sees only Michal's number. */
function ContactBox({ withShulamit }: { withShulamit: boolean }) {
  const rows = withShulamit ? BASKET_CONTACTS : BASKET_CONTACTS.filter((c) => c.name.startsWith("מיכל"));
  return (
    <div className="mt-6 rounded-2xl bg-[var(--h-wash)] p-4">
      <div className="mb-1 flex items-center gap-2 font-display text-lg text-[var(--h-forest)]">
        <Phone className="size-5 text-[var(--h-clay)]" />
        לשאלות ולתיאום
      </div>
      <ul className="divide-y divide-[var(--h-line)]">
        {rows.map((c) => (
          <li key={c.phone} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span>
              <strong className="font-medium">{c.name}</strong>, {c.role}
            </span>
            <a href={`tel:${c.phone.replace(/-/g, "")}`} dir="ltr" className="shrink-0 whitespace-nowrap text-base underline decoration-[var(--h-sage)] decoration-2 underline-offset-4">
              {c.phone}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BirthBasketCalculator() {
  const config = Route.useLoaderData();
  const [kupa, setKupa] = useState<KupaChoice | null>(null);
  const [previous, setPrevious] = useState(0);
  const [multiple, setMultiple] = useState(false);
  const [used, setUsed] = useState<CalcInput["used"]>({});
  const [insurance, setInsurance] = useState<CalcInput["insurance"]>(undefined);
  // what Shulamit asks first (all optional)
  const [birthNumber, setBirthNumber] = useState(0);
  const [city, setCity] = useState("");
  const [source, setSource] = useState("");
  const [step, setStep] = useState(0);

  const input: CalcInput = useMemo(
    () => ({ kupa, used, previousRedeemed: previous, multiple, birthNumber, city, source, insurance }),
    [kupa, used, previous, multiple, birthNumber, city, source, insurance],
  );
  const result = useMemo(() => calculate(config, input), [config, input]);
  const summary = useMemo(() => buildCalcSummary(config, input, result), [config, input, result]);
  const whatsappHref = `https://wa.me/${WHATSAPP_LINE}?text=${encodeURIComponent(summary)}`;
  const mailHref = `mailto:${MICHAL_EMAIL}?subject=${encodeURIComponent("מחשבון סל לידה: הפרטים שלי")}&body=${encodeURIComponent(summary)}`;
  const realKupa = !!kupa && kupa !== "meuhedet" && kupa !== "unknown";
  const kupaLabel = KUPOT.find((k) => k.id === kupa)?.label ?? "";
  // when the answer is already clear from the pregnancies or a multiple birth, the list of services would only confuse
  const skipServices = result.status === "multiple" || (result.status === "not_eligible" && result.reason === "pregnancies");
  const hasServices = config.services.length > 0;
  const steps = useMemo<StepId[]>(() => {
    const list: StepId[] = ["kupa"];
    if (realKupa) {
      list.push("insurance", "pregnancies");
      if (hasServices && !skipServices) list.push("services");
      list.push("details");
    }
    list.push("result");
    return list;
  }, [realKupa, hasServices, skipServices]);
  const idx = Math.min(step, steps.length - 1);
  const cur = steps[idx];
  const go = (n: number) => setStep(Math.max(0, Math.min(steps.length - 1, n)));
  // before a real kupa is chosen the list is only [kupa, result]; the bar and the "question N of M" count already show the whole flow
  const totalQuestions = realKupa ? steps.length - 1 : hasServices ? 5 : 4;
  const progressPct = cur === "result" ? 100 : Math.round(((idx + 1) / (totalQuestions + 1)) * 100);
  const pregnancyOptions = Array.from({ length: config.maxPregnancies + 1 }, (_, i) => i);
  const pregnancyLabel = (i: number) => (i === 0 ? "אף אחד" : i === config.maxPregnancies ? `${i} ומעלה` : String(i));

  const setService = (id: string, patch: Partial<CalcInput["used"][string]>) =>
    setUsed((o) => ({ ...o, [id]: { ...o[id], used: o[id]?.used ?? false, ...patch } }));

  // each new screen scrolls to the top of the card and puts the focus on its question
  const cardRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    headingRef.current?.focus({ preventScroll: true });
  }, [cur]);

  const Question = ({ children }: { children: React.ReactNode }) => (
    <h2 ref={headingRef} tabIndex={-1} className="font-display text-2xl leading-snug outline-none sm:text-3xl">
      {children}
    </h2>
  );

  const Nav = ({ next, label = "המשך" }: { next?: () => void; label?: string }) => (
    <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
      {idx > 0 ? (
        <button type="button" onClick={() => go(idx - 1)} className="inline-flex min-h-11 items-center gap-1 text-sm opacity-75 hover:opacity-100">
          <ArrowRight className="size-4" />
          חזרה
        </button>
      ) : (
        <span />
      )}
      <button type="button" onClick={next ?? (() => go(idx + 1))} className={BTN_PRIMARY}>
        {label}
      </button>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      <Header />
      <main id="main" dir="rtl" style={HOUSE_VARS as CSSProperties} className="house-page flex-1 bg-[var(--h-cream)] text-[var(--h-ink)]">
        <section className="px-4 py-10 md:py-16" aria-label="מחשבון מימוש סל לידה">
          <div className="mx-auto max-w-xl">
            <div className="mb-3 text-xs uppercase tracking-[0.3em] text-[var(--h-clay)]">Birth Basket</div>
            <h1 className="font-display text-4xl leading-tight sm:text-5xl">מחשבון מימוש סל לידה</h1>
            <p className={`mt-4 max-w-md ${MUTED}`}>כמה נשאר לך בסל, על כמה קבלות משלמים, כמה חוזר מהקופה וכמה אלייך בהעברה. שתי דקות, בלי להתחייב.</p>

            <div ref={cardRef} className="mt-8 scroll-mt-24 overflow-hidden rounded-3xl border border-[var(--h-line)] bg-white shadow-sm">
              {/* the forest band with the progress, like the lifestyle page's dark sections */}
              <div className="bg-[var(--h-forest)] px-6 pb-4 pt-5 text-[var(--h-cream)]">
                <div className="flex items-center justify-between text-sm">
                  <span>{cur === "result" ? "התוצאה" : `שאלה ${idx + 1} מתוך ${totalQuestions}`}</span>
                  <span className="tabular-nums opacity-80" dir="ltr">
                    {progressPct}%
                  </span>
                </div>
                <div
                  className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--h-cream)]/25"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progressPct}
                  aria-label="התקדמות במחשבון"
                >
                  <div className="h-full rounded-full bg-[var(--h-sage)] transition-all duration-300" style={{ width: `${Math.max(progressPct, 8)}%` }} />
                </div>
              </div>

              <div className="p-6 md:p-8" aria-live="polite">
                {/* 1. kupa */}
                {cur === "kupa" && (
                  <div>
                    <Question>באיזו קופה את?</Question>
                    <div className="mt-6 grid grid-cols-2 gap-3">
                      {KUPOT.map((k) => (
                        <Choice
                          key={k.id}
                          on={kupa === k.id}
                          onClick={() => {
                            setKupa(k.id);
                            setStep(1);
                          }}
                          className="min-h-14"
                        >
                          {k.label}
                        </Choice>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. supplementary insurance (Shulamit's "ביטוח הכי גבוה") */}
                {cur === "insurance" && (
                  <div>
                    <Question>איזה ביטוח משלים יש לך ב{kupaLabel}?</Question>
                    <p className={`mt-2 text-sm ${MUTED}`}>לא חובה. זה עוזר לשולמית להתכונן לשיחה איתך.</p>
                    <div className="mt-6 grid gap-3">
                      {(
                        [
                          ["top", `הגבוה ביותר (${topInsuranceLabel(kupa)})`],
                          ["other", "אחר"],
                        ] as const
                      ).map(([id, label]) => (
                        <Choice
                          key={id}
                          on={insurance === id}
                          onClick={() => {
                            setInsurance(id);
                            go(idx + 1);
                          }}
                          className="min-h-14 text-start"
                        >
                          {label}
                        </Choice>
                      ))}
                    </div>
                    <Nav label={insurance ? "המשך" : "דילוג"} />
                  </div>
                )}

                {/* 3. this pregnancy */}
                {cur === "pregnancies" && (
                  <div>
                    <Question>על ההריון הזה</Question>
                    <p className={`mt-2 text-sm ${MUTED}`}>
                      בכמה הריונות קודמים כבר קיבלת החזר מחבילת הריון ולידה של הקופה (דולה, קורס הכנה, הבראה, ייעוץ)? אם זה ההריון הראשון, או שאת לא בטוחה, בחרי &quot;אף אחד&quot;.
                    </p>
                    <div className="mt-5 flex flex-wrap gap-2">
                      {pregnancyOptions.map((i) => (
                        <Choice key={i} on={previous === i} onClick={() => setPrevious(i)} className="rounded-full">
                          {pregnancyLabel(i)}
                        </Choice>
                      ))}
                    </div>
                    <label className="mt-5 flex cursor-pointer items-center gap-3 rounded-2xl border border-[var(--h-line)] bg-[var(--h-cream)] p-4">
                      <input type="checkbox" checked={multiple} onChange={(ev) => setMultiple(ev.target.checked)} className="size-5 accent-[var(--h-forest)]" />
                      <span className="text-base">זה הריון מרובה עוברים (תאומים ומעלה)</span>
                    </label>
                    <Nav />
                  </div>
                )}

                {/* 4. what was already used */}
                {cur === "services" && (
                  <div>
                    <Question>האם כבר מימשת חלק מהסל?</Question>
                    <p className={`mt-2 text-sm ${MUTED}`}>
                      סמני מה מימשת בהריון הזה. אם הסכום לא קבוע, כתבי כמה הקופה החזירה לך על זה. אם לא מימשת כלום, המשיכי הלאה.
                    </p>
                    <div className="mt-5 space-y-3">
                      {config.services.map((s) => {
                        if (!countsAgainstBasket(s, kupa)) {
                          return (
                            <div key={s.id} className={`rounded-2xl border border-dashed border-[var(--h-line)] p-4 text-sm ${MUTED}`}>
                              {s.label}: ב{kupaLabel} ההחזר על זה לא יורד מהסל, אין צורך לסמן.
                            </div>
                          );
                        }
                        const e = used[s.id];
                        const on = !!e?.used;
                        return (
                          <div key={s.id} className="rounded-2xl border border-[var(--h-line)] bg-[var(--h-cream)] p-4">
                            <label className="flex cursor-pointer items-center gap-3">
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={(ev) => setService(s.id, { used: ev.target.checked })}
                                className="size-5 accent-[var(--h-forest)]"
                              />
                              <span className="text-base">מימשתי {s.label}</span>
                              {s.amount !== null && on && <span className={`mr-auto text-sm ${MUTED}`}>{shekel(s.amount)} מהסל</span>}
                            </label>
                            {on && s.amount === null && (
                              <label className="mt-3 flex items-center gap-3 text-sm">
                                <span className="shrink-0">כמה הקופה החזירה לי על זה (₪)</span>
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  value={e?.amount ?? ""}
                                  onChange={(ev) => setService(s.id, { amount: ev.target.value })}
                                  placeholder="0"
                                  dir="ltr"
                                  className="h-11 w-full min-w-0 max-w-[10rem] rounded-xl border border-[var(--h-line)] bg-white px-3 text-base"
                                />
                              </label>
                            )}
                            {on && s.amount === null && <p className={`mt-2 text-xs ${MUTED}`}>{REFUND_FROM_RECEIPT_HINT}</p>}
                            {on && outsideBasketAmount(s, kupa) > 0 && (
                              <>
                                <p className={`mt-2 text-xs ${MUTED}`}>
                                  ב{kupaLabel} עד כ-{shekel(outsideBasketAmount(s, kupa))} מזה הם מחוץ לסל, ורק מה שמעל זה יורד מהסל. כתבי את הסכום כולו, אנחנו מחשבים לבד.
                                </p>
                                <label className="mt-2 flex cursor-pointer items-center gap-3 text-sm">
                                  <input
                                    type="checkbox"
                                    checked={!!e?.outsideUsedBefore}
                                    onChange={(ev) => setService(s.id, { outsideUsedBefore: ev.target.checked })}
                                    className="size-5 accent-[var(--h-forest)]"
                                  />
                                  <span>כבר מימשתי את זה מחוץ לסל בעבר, ולכן הפעם הכול יורד מהסל</span>
                                </label>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <Nav />
                  </div>
                )}

                {/* 5. what Shulamit asks first: optional, goes into the WhatsApp text to Michal */}
                {cur === "details" && (
                  <div>
                    <Question>עוד כמה פרטים לשולמית</Question>
                    <p className={`mt-2 text-sm ${MUTED}`}>לא חובה. אלה השאלות שהיא שואלת כל לקוחה בהתחלה, ומה שתמלאי יישלח למיכל יחד עם החישוב.</p>
                    <div className="mt-5 text-sm font-medium">איזו לידה זו?</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {BIRTH_NUMBERS.map((n) => (
                        <Choice key={n} on={birthNumber === n} onClick={() => setBirthNumber(birthNumber === n ? 0 : n)} className="rounded-full">
                          {birthNumberLabel(n)}
                        </Choice>
                      ))}
                    </div>
                    {birthNeedsBasketCheck(birthNumber) && <p className={`mt-2 text-xs ${MUTED}`}>בלידה חמישית ומעלה שולמית בודקת איתך שהסל עדיין קיים.</p>}
                    <label className="mt-5 block text-sm font-medium">
                      מאיפה את?
                      <input type="text" value={city} maxLength={60} onChange={(ev) => setCity(ev.target.value)} placeholder="עיר או יישוב" className={FIELD} />
                    </label>
                    <p className={`mt-1 text-xs ${MUTED}`}>{CONSULTATION_PLACES_NOTE}</p>
                    <label className="mt-5 block text-sm font-medium">
                      ממי הגעת אלינו?
                      <input type="text" value={source} maxLength={60} onChange={(ev) => setSource(ev.target.value)} placeholder="חברה, קבוצה, מודעה..." className={FIELD} />
                    </label>
                    <Nav label="לתוצאה" />
                  </div>
                )}

                {/* the answer */}
                {cur === "result" && (
                  <div>
                    {result.status === "need_kupa" && (
                      <div>
                        <Question>בחרי קופה כדי לראות את החישוב</Question>
                        <Nav label="לבחירת קופה" next={() => setStep(0)} />
                      </div>
                    )}

                    {result.status === "unknown_kupa" && (
                      <div>
                        <Question>כדאי לבדוק את הקופה</Question>
                        <p className="mt-3 text-sm leading-relaxed">
                          אפשר לבדוק את הזכאות באתר הקופה או בטלפון שלה (מכבי, כללית, לאומית). כשתדעי, חזרי לכאן ובחרי אותה.
                        </p>
                        <Nav label="לבחירת קופה" next={() => setStep(0)} />
                      </div>
                    )}

                    {result.status === "multiple" && (
                      <div>
                        <Question>הריון מרובה עוברים</Question>
                        <p className="mt-3 text-sm leading-relaxed">
                          בהריון מרובה עוברים הסל של הקופה גדול יותר, ולכן החישוב נעשה אישית. ממלאים את טופס ההרשמה, ומיכל מבקשת משולמית לחזור אלייך עם המספרים.
                        </p>
                      </div>
                    )}

                    {result.status === "not_eligible" && (
                      <div>
                        <Question>{notEligibleCopy(result).title}</Question>
                        <p className="mt-3 text-sm leading-relaxed">{notEligibleCopy(result).text}</p>
                        {result.discountPercent > 0 && <DiscountCard percent={result.discountPercent} />}
                        <div className="mt-6 flex flex-wrap gap-3">
                          <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={BTN_PRIMARY}>
                            <MessageCircle className="size-5" />
                            שליחה למיכל בוואטסאפ
                          </a>
                          <a href={mailHref} className={BTN_SECONDARY}>
                            <Mail className="size-5" />
                            שליחה למיכל במייל
                          </a>
                        </div>
                        <ContactBox withShulamit={false} />
                      </div>
                    )}

                    {result.status === "ok" && (
                      <div>
                        <div className="mb-1 flex items-center gap-2 text-[var(--h-clay)]">
                          <Calculator className="size-5" />
                          <span className="text-sm">הערכה לפי הנתונים שמילאת</span>
                        </div>
                        <Question>{result.kind === "full" ? "סל מלא" : "סל חלקי"}</Question>
                        <div className="mt-4">
                          {result.usedTotal > 0 && <Row label="כבר מומש" value={shekel(result.usedTotal)} />}
                          <Row label="נשאר בסל למימוש" value={shekel(result.remaining)} />
                          <Row label="קבלות של שולמית (את משלמת)" value={shekel(result.receipts)} />
                          <Row label="החזר מהקופה" value={shekel(result.kupaRefund)} />
                          <Row label="הפרש שחוזר אלייך בהעברה" value={shekel(result.difference)} strong note="כך מכוסה מלוא ההוצאה" />
                        </div>

                        <div className="mt-5 rounded-2xl bg-[var(--h-wash)] p-4">
                          {result.free ? (
                            <>
                              <div className="font-display text-lg text-[var(--h-forest)]">הצילום אצל מיכל בחינם 🎁</div>
                              <p className="mt-1 text-sm">סל מלא מכסה את החבילה המפנקת במלואה (3 סטים, 12 תמונות מעובדות, קולאז׳ מעוצב, אלבום ודיסק און קי).</p>
                            </>
                          ) : (
                            <>
                              <div className="font-display text-lg text-[var(--h-forest)]">זיכוי לצילום אצל מיכל: {shekel(result.credit)}</div>
                              <p className="mt-1 text-sm">
                                {result.toPay > 0
                                  ? `החבילה המפנקת עולה ${shekel(result.packagePrice)}, ואת משלימה ${shekel(result.toPay)}. אפשר גם לבחור חבילה קטנה יותר.`
                                  : "הזיכוי מכסה את החבילה המפנקת במלואה."}
                              </p>
                            </>
                          )}
                        </div>

                        <div className="mt-4 flex gap-2 rounded-2xl border border-dashed border-[var(--h-clay)] p-3 text-sm" role="note">
                          <AlertCircle className="mt-0.5 size-4 shrink-0 text-[var(--h-clay)]" />
                          <span>{ESTIMATE_NOTE}</span>
                        </div>
                      </div>
                    )}

                    {/* next steps (only for whoever can redeem) */}
                    {(result.status === "ok" || result.status === "multiple") && (
                      <section className="mt-8 border-t border-[var(--h-line)] pt-6">
                        <h3 className="mb-4 flex items-center gap-2 font-display text-xl text-[var(--h-forest)]">
                          <ClipboardList className="size-5" />
                          מה עושים עכשיו
                        </h3>
                        <ol className="space-y-4">
                          <li className="flex gap-3">
                            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--h-forest)] text-sm text-[var(--h-cream)]">1</span>
                            <div>
                              <div className="text-base">קודם כול ממלאים את טופס ההרשמה</div>
                              <a href={BIRTH_BASKET_FORM_URL} target="_blank" rel="noopener noreferrer" className={`${BTN_PRIMARY} mt-2`}>
                                לטופס הרשמה לסל לידה
                              </a>
                            </div>
                          </li>
                          <li className="flex gap-3">
                            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--h-forest)] text-sm text-[var(--h-cream)]">2</span>
                            <div>
                              <div className="text-base">מעדכנות את מיכל שמילאת</div>
                              <div className="mt-2 flex flex-wrap gap-3">
                                <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
                                  <MessageCircle className="size-5" />
                                  שליחה למיכל בוואטסאפ
                                </a>
                                <a href={mailHref} className={BTN_SECONDARY}>
                                  <Mail className="size-5" />
                                  שליחה למיכל במייל
                                </a>
                              </div>
                            </div>
                          </li>
                          <li className="flex gap-3">
                            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--h-forest)] text-sm text-[var(--h-cream)]">3</span>
                            <div className="text-base">מיכל מבקשת משולמית בן נאים לחזור אלייך לתיאום הקורס (ייעוץ פרונטלי, בוקר אחד), ואחרי השיחה קובעים מועד צילומים</div>
                          </li>
                        </ol>
                        <ContactBox withShulamit />
                      </section>
                    )}

                    {(result.status === "ok" || result.status === "multiple" || result.status === "not_eligible") && (
                      <div className="mt-8 flex items-center justify-between gap-3 border-t border-[var(--h-line)] pt-4">
                        <button type="button" onClick={() => go(idx - 1)} className="inline-flex min-h-11 items-center gap-1 text-sm opacity-75 hover:opacity-100">
                          <ArrowRight className="size-4" />
                          חזרה לתשובות
                        </button>
                        <button type="button" onClick={() => setStep(0)} className="inline-flex min-h-11 items-center text-sm underline decoration-[var(--h-sage)] decoration-2 underline-offset-4">
                          חישוב חדש
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <p className={`mt-8 flex gap-2 text-xs leading-relaxed ${MUTED}`}>
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              <span>
                החישוב הוא הערכה ואינו מדויק ב-100%, לפי הנתונים הנוכחיים. הסכומים הסופיים נקבעים מול שולמית והקופה. הזכאות תלויה בקופה, בתוכנית הביטוח (הסל קיים בתוכנית המורחבת) ובתקופת המתנה, בדרך כלל 6 חודשים מההצטרפות. כדאי לבדוק מול הקופה שלך.
              </span>
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
