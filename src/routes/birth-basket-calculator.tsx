// מחשבון מימוש סל לידה: the customer picks her kupat holim, says how many earlier pregnancies she already redeemed the package in, and
// whether part of this basket was already used (a doula, a prep course, recovery nights, ...); the page shows what is left, the
// receipts, the refund, the transfer difference and Michal's photo credit. Whoever cannot redeem (Meuhedet, a basket already used up,
// all pregnancies already redeemed) is offered a discount on the price list instead. Every number comes from the settings
// (birth-basket-calculator.ts; edited in /admin/birth-basket-calc), never from here.
// 2026-12-17: the result says it is an estimate, NOT 100% exact (owner), and the page asks what Shulamit asks first (which birth, where she lives,
// who sent her; all optional, all go into the WhatsApp text to Michal).
// Linked from the birth-basket mail and the WhatsApp text. Not for search engines (it is a tool for people who got the link).
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertCircle, Calculator, CheckCircle2, ClipboardList, Gift, MessageCircle } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { getBirthBasketCalc } from "@/lib/birth-basket-calculator.functions";
import {
  BIRTH_NUMBERS,
  ESTIMATE_NOTE,
  KUPOT,
  birthNeedsBasketCheck,
  birthNumberLabel,
  buildCalcSummary,
  calculate,
  countsAgainstBasket,
  discountedPrice,
  outsideBasketAmount,
  priceNumber,
  shekel,
  type CalcInput,
  type CalcResult,
  type KupaChoice,
} from "@/lib/birth-basket-calculator";
import { BIRTH_BASKET_FORM_URL, NEWBORN } from "@/lib/email-draft-design";

const WHATSAPP_LINE = "972534181051";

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

function Row({ label, value, strong, note }: { label: string; value: string; strong?: boolean; note?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2.5 ${strong ? "" : "border-b border-primary/5"}`}>
      <div className="min-w-0">
        <div className={strong ? "font-medium text-primary" : "text-sm text-foreground"}>{label}</div>
        {note && <div className="mt-0.5 text-xs text-muted-foreground">{note}</div>}
      </div>
      <div className={`shrink-0 tabular-nums ${strong ? "font-display text-2xl text-primary" : "text-base text-primary"}`} dir="ltr">
        {value}
      </div>
    </div>
  );
}

function StepNumber({ n }: { n: number }) {
  return <span className="grid size-7 place-items-center rounded-full bg-primary text-sm text-primary-foreground">{n}</span>;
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
    <div className="mt-5 rounded-2xl bg-[var(--sand)]/50 p-4">
      <div className="flex items-center gap-2 font-display text-lg text-primary">
        <Gift className="size-5 text-forest" />
        {percent}% הנחה מהמחירון
      </div>
      <p className="mt-1 text-sm text-foreground">על כל חבילות הניו בורן:</p>
      <ul className="mt-2 divide-y divide-primary/5">
        {NEWBORN.pkgs.map((p) => {
          const base = priceNumber(p.price);
          return (
            <li key={p.name} className="flex items-baseline justify-between gap-4 py-2">
              <span className="text-sm text-primary">{p.name}</span>
              <span className="tabular-nums text-base text-primary" dir="ltr">
                <s className="mr-2 text-sm text-muted-foreground">{shekel(base)}</s>
                {shekel(discountedPrice(base, percent))}
              </span>
            </li>
          );
        })}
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
  // what Shulamit asks first (all optional)
  const [birthNumber, setBirthNumber] = useState(0);
  const [city, setCity] = useState("");
  const [source, setSource] = useState("");

  const input: CalcInput = useMemo(
    () => ({ kupa, used, previousRedeemed: previous, multiple, birthNumber, city, source }),
    [kupa, used, previous, multiple, birthNumber, city, source],
  );
  const result = useMemo(() => calculate(config, input), [config, input]);
  const summary = useMemo(() => buildCalcSummary(config, input, result), [config, input, result]);
  const whatsappHref = `https://wa.me/${WHATSAPP_LINE}?text=${encodeURIComponent(summary)}`;
  const showKupaDetail = !!kupa && kupa !== "meuhedet" && kupa !== "unknown";
  const kupaLabel = KUPOT.find((k) => k.id === kupa)?.label ?? "";
  // when the answer is already clear from the pregnancies or a multiple birth, the list of services would only confuse
  const showServices =
    showKupaDetail && config.services.length > 0 && result.status !== "multiple" && !(result.status === "not_eligible" && result.reason === "pregnancies");
  const pregnancyOptions = Array.from({ length: config.maxPregnancies + 1 }, (_, i) => i);
  const pregnancyLabel = (i: number) => (i === 0 ? "אף אחד" : i === config.maxPregnancies ? `${i} ומעלה` : String(i));

  const setService = (id: string, patch: Partial<CalcInput["used"][string]>) =>
    setUsed((o) => ({ ...o, [id]: { ...o[id], used: o[id]?.used ?? false, ...patch } }));

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="container-page py-12 md:py-20">
        <div className="mx-auto max-w-2xl">
          <div className="mb-3 text-xs uppercase tracking-[0.3em] text-forest/70">Birth Basket</div>
          <h1 className="font-display text-4xl text-primary sm:text-5xl">מחשבון מימוש סל לידה</h1>
          <p className="mt-4 max-w-xl text-muted-foreground">
            כמה נשאר לך בסל, על כמה קבלות משלמים, כמה חוזר מהקופה וכמה אלייך בהעברה. שתי דקות, בלי להתחייב.
          </p>

          {/* 1. kupa */}
          <fieldset className="mt-10">
            <legend className="mb-3 flex items-center gap-2 font-display text-xl text-primary">
              <StepNumber n={1} />
              באיזו קופה את?
            </legend>
            <div className="flex flex-wrap gap-2">
              {KUPOT.map((k) => {
                const on = kupa === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setKupa(k.id)}
                    aria-pressed={on}
                    className={`min-h-11 rounded-full border px-5 text-base transition-colors ${
                      on ? "border-primary bg-primary text-primary-foreground" : "border-primary/15 bg-card text-primary hover:border-primary/40"
                    }`}
                  >
                    {k.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* 2. this pregnancy */}
          {showKupaDetail && (
            <fieldset className="mt-10">
              <legend className="mb-1 flex items-center gap-2 font-display text-xl text-primary">
                <StepNumber n={2} />
                על ההריון הזה
              </legend>
              <p className="mb-3 text-sm text-muted-foreground">
                בכמה הריונות קודמים כבר קיבלת החזר מחבילת הריון ולידה של הקופה (דולה, קורס הכנה, הבראה, ייעוץ)? אם זה ההריון הראשון, או שאת לא בטוחה, בחרי &quot;אף אחד&quot;.
              </p>
              <div className="flex flex-wrap gap-2">
                {pregnancyOptions.map((i) => {
                  const on = previous === i;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setPrevious(i)}
                      aria-pressed={on}
                      className={`min-h-11 rounded-full border px-5 text-base transition-colors ${
                        on ? "border-primary bg-primary text-primary-foreground" : "border-primary/15 bg-card text-primary hover:border-primary/40"
                      }`}
                    >
                      {pregnancyLabel(i)}
                    </button>
                  );
                })}
              </div>
              <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-2xl border border-primary/10 bg-card p-4">
                <input type="checkbox" checked={multiple} onChange={(ev) => setMultiple(ev.target.checked)} className="size-5 accent-[var(--ink)]" />
                <span className="text-base text-primary">זה הריון מרובה עוברים (תאומים ומעלה)</span>
              </label>
            </fieldset>
          )}

          {/* 3. what was already used */}
          {showServices && (
            <fieldset className="mt-10">
              <legend className="mb-1 flex items-center gap-2 font-display text-xl text-primary">
                <StepNumber n={3} />
                האם כבר מימשת חלק מהסל?
              </legend>
              <p className="mb-4 text-sm text-muted-foreground">
                סמני מה מימשת בהריון הזה. אם הסכום לא קבוע, כתבי כמה הקופה החזירה לך על זה.
              </p>
              <div className="space-y-3">
                {config.services.map((s) => {
                  if (!countsAgainstBasket(s, kupa)) {
                    return (
                      <div key={s.id} className="rounded-2xl border border-dashed border-primary/15 p-4 text-sm text-muted-foreground">
                        {s.label}: ב{kupaLabel} ההחזר על זה לא יורד מהסל, אין צורך לסמן.
                      </div>
                    );
                  }
                  const e = used[s.id];
                  const on = !!e?.used;
                  return (
                    <div key={s.id} className="rounded-2xl border border-primary/10 bg-card p-4">
                      <label className="flex cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(ev) => setService(s.id, { used: ev.target.checked })}
                          className="size-5 accent-[var(--ink)]"
                        />
                        <span className="text-base text-primary">מימשתי {s.label}</span>
                        {s.amount !== null && on && <span className="mr-auto text-sm text-muted-foreground">{shekel(s.amount)} מהסל</span>}
                      </label>
                      {on && s.amount === null && (
                        <label className="mt-3 flex items-center gap-3 text-sm text-foreground">
                          <span className="shrink-0">כמה הקופה החזירה לי על זה (₪)</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={e?.amount ?? ""}
                            onChange={(ev) => setService(s.id, { amount: ev.target.value })}
                            placeholder="0"
                            dir="ltr"
                            className="h-11 w-full min-w-0 max-w-[10rem] rounded-xl border border-primary/15 bg-background px-3 text-base text-primary"
                          />
                        </label>
                      )}
                      {on && outsideBasketAmount(s, kupa) > 0 && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          ב{kupaLabel} עד כ-{shekel(outsideBasketAmount(s, kupa))} מזה הם מחוץ לסל, ורק מה שמעל זה יורד מהסל. כתבי את הסכום כולו, אנחנו מחשבים לבד.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          )}

          {/* result */}
          <section aria-live="polite" className="mt-10">
            {result.status === "need_kupa" && (
              <div className="rounded-3xl border border-dashed border-primary/20 p-6 text-sm text-muted-foreground">בחרי קופה כדי לראות את החישוב.</div>
            )}

            {result.status === "unknown_kupa" && (
              <div className="rounded-3xl border border-primary/10 bg-card p-6">
                <p className="text-sm leading-relaxed text-foreground">
                  אפשר לבדוק את הזכאות באתר הקופה או בטלפון שלה (מכבי, כללית, לאומית). כשתדעי, חזרי לכאן ובחרי אותה.
                </p>
              </div>
            )}

            {result.status === "multiple" && (
              <div className="rounded-3xl border border-primary/10 bg-card p-6">
                <h2 className="mb-2 font-display text-xl text-primary">הריון מרובה עוברים</h2>
                <p className="text-sm leading-relaxed text-foreground">
                  בהריון מרובה עוברים הסל של הקופה גדול יותר, ולכן החישוב נעשה אישית. ממלאים את טופס ההרשמה, ומיכל מבקשת משולמית לחזור אלייך עם המספרים.
                </p>
              </div>
            )}

            {result.status === "not_eligible" && (
              <div className="rounded-3xl border border-primary/10 bg-card p-6 md:p-8">
                <h2 className="mb-2 font-display text-xl text-primary">{notEligibleCopy(result).title}</h2>
                <p className="text-sm leading-relaxed text-foreground">{notEligibleCopy(result).text}</p>
                {result.discountPercent > 0 && <DiscountCard percent={result.discountPercent} />}
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-6 text-base text-primary-foreground"
                >
                  <MessageCircle className="size-5" />
                  שליחה למיכל בוואטסאפ
                </a>
              </div>
            )}

            {result.status === "ok" && (
              <div className="rounded-3xl border border-primary/10 bg-card p-6 md:p-8">
                <div className="mb-3 flex items-center gap-2 text-forest">
                  <Calculator className="size-5" />
                  <h2 className="font-display text-xl text-primary">{result.kind === "full" ? "סל מלא" : "סל חלקי"}</h2>
                </div>
                {result.usedTotal > 0 && <Row label="כבר מומש" value={shekel(result.usedTotal)} />}
                <Row label="נשאר בסל למימוש" value={shekel(result.remaining)} />
                <Row label="קבלות של שולמית (את משלמת)" value={shekel(result.receipts)} />
                <Row label="החזר מהקופה" value={shekel(result.kupaRefund)} />
                <Row label="הפרש שחוזר אלייך בהעברה" value={shekel(result.difference)} strong note="כך מכוסה מלוא ההוצאה" />

                <div className="mt-5 rounded-2xl bg-[var(--sand)]/50 p-4">
                  {result.free ? (
                    <>
                      <div className="font-display text-lg text-primary">הצילום אצל מיכל בחינם 🎁</div>
                      <p className="mt-1 text-sm text-foreground">סל מלא מכסה את החבילה המפנקת במלואה (3 סטים, 12 תמונות מעובדות, קולאז׳ מעוצב, אלבום ודיסק און קי).</p>
                    </>
                  ) : (
                    <>
                      <div className="font-display text-lg text-primary">זיכוי לצילום אצל מיכל: {shekel(result.credit)}</div>
                      <p className="mt-1 text-sm text-foreground">
                        {result.toPay > 0
                          ? `החבילה המפנקת עולה ${shekel(result.packagePrice)}, ואת משלימה ${shekel(result.toPay)}. אפשר גם לבחור חבילה קטנה יותר.`
                          : "הזיכוי מכסה את החבילה המפנקת במלואה."}
                      </p>
                    </>
                  )}
                </div>

                <div className="mt-4 flex gap-2 rounded-2xl border border-dashed border-primary/25 p-3 text-sm text-primary" role="note">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-forest" />
                  <span>{ESTIMATE_NOTE}</span>
                </div>
              </div>
            )}
          </section>

          {/* what Shulamit asks first: optional, goes into the WhatsApp text to Michal */}
          {(result.status === "ok" || result.status === "multiple") && (
            <fieldset className="mt-10">
              <legend className="mb-1 font-display text-xl text-primary">עוד כמה פרטים לשולמית (לא חובה)</legend>
              <p className="mb-3 text-sm text-muted-foreground">אלה השאלות שהיא שואלת כל לקוחה בהתחלה. מה שתמלאי יישלח למיכל יחד עם החישוב.</p>
              <div className="text-sm text-primary">איזו לידה זו?</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {BIRTH_NUMBERS.map((n) => {
                  const on = birthNumber === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setBirthNumber(on ? 0 : n)}
                      aria-pressed={on}
                      className={`min-h-11 rounded-full border px-5 text-base transition-colors ${
                        on ? "border-primary bg-primary text-primary-foreground" : "border-primary/15 bg-card text-primary hover:border-primary/40"
                      }`}
                    >
                      {birthNumberLabel(n)}
                    </button>
                  );
                })}
              </div>
              {birthNeedsBasketCheck(birthNumber) && (
                <p className="mt-2 text-xs text-muted-foreground">בלידה חמישית ומעלה שולמית בודקת איתך שהסל עדיין קיים.</p>
              )}
              <label className="mt-4 block text-sm text-primary">
                מאיפה את?
                <input
                  type="text"
                  value={city}
                  maxLength={60}
                  onChange={(ev) => setCity(ev.target.value)}
                  placeholder="עיר או יישוב"
                  className="mt-1 h-11 w-full rounded-xl border border-primary/15 bg-background px-3 text-base text-primary"
                />
              </label>
              <p className="mt-1 text-xs text-muted-foreground">הייעוץ אצל שולמית הוא פרונטלי, לא בטלפון, ולכן המרחק משנה.</p>
              <label className="mt-4 block text-sm text-primary">
                ממי הגעת אלינו?
                <input
                  type="text"
                  value={source}
                  maxLength={60}
                  onChange={(ev) => setSource(ev.target.value)}
                  placeholder="חברה, קבוצה, מודעה..."
                  className="mt-1 h-11 w-full rounded-xl border border-primary/15 bg-background px-3 text-base text-primary"
                />
              </label>
            </fieldset>
          )}

          {/* next steps (only for whoever can redeem) */}
          {(result.status === "ok" || result.status === "multiple") && (
            <section className="mt-10">
              <h2 className="mb-4 flex items-center gap-2 font-display text-xl text-primary">
                <ClipboardList className="size-5 text-forest" />
                מה עושים עכשיו
              </h2>
              <ol className="space-y-3">
                <li className="flex gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm text-primary-foreground">1</span>
                  <div>
                    <div className="text-base text-primary">קודם כול ממלאים את טופס ההרשמה</div>
                    <a
                      href={BIRTH_BASKET_FORM_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex min-h-11 items-center rounded-full bg-primary px-6 text-base text-primary-foreground"
                    >
                      לטופס הרשמה לסל לידה
                    </a>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm text-primary-foreground">2</span>
                  <div>
                    <div className="text-base text-primary">מעדכנות את מיכל שמילאת</div>
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full border border-primary/20 bg-card px-6 text-base text-primary"
                    >
                      <MessageCircle className="size-5" />
                      שליחה למיכל בוואטסאפ
                    </a>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm text-primary-foreground">3</span>
                  <div className="text-base text-primary">מיכל מבקשת משולמית בן נאים לחזור אלייך לתיאום הקורס (ייעוץ פרונטלי, בוקר אחד), ואחרי השיחה קובעים מועד צילומים</div>
                </li>
              </ol>
            </section>
          )}

          <p className="mt-10 flex gap-2 text-xs leading-relaxed text-muted-foreground">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            <span>
              החישוב הוא הערכה ואינו מדויק ב-100%, לפי הנתונים הנוכחיים. הסכומים הסופיים נקבעים מול שולמית והקופה. הזכאות תלויה בקופה, בתוכנית הביטוח (הסל קיים בתוכנית המורחבת) ובתקופת המתנה, בדרך כלל 6 חודשים מההצטרפות. כדאי לבדוק מול הקופה שלך.
            </span>
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
