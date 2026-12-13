// Booking REQUEST form of /lifestyle-home. Nothing is booked here: the request goes to Michal (submitLifestyleInquiry), who answers
// and confirms the date. The selection of the price section and the corners picked above are carried into the request.
import { useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check } from "lucide-react";
import type { LifestyleHomeConfig } from "@/lib/lifestyle-home";
import { halfHoursLabel, quoteLifestyle } from "@/lib/lifestyle-home";
import { submitLifestyleInquiry } from "@/lib/lifestyle-home.functions";
import { heError } from "@/lib/he-errors";
import { hebrewDateInLetters } from "@/lib/hebrew-date";
import { fmtShekel, visibleCorners } from "./house-utils";
import type { HouseSelection } from "./HousePricing";

type Errors = Partial<Record<"name" | "phone" | "email" | "form", string>>;

const FIELD =
  "block w-full border-0 border-b border-[var(--h-ink)]/40 bg-transparent px-0 py-3 text-base text-[var(--h-ink)] placeholder:text-[var(--h-ink)]/45 focus:border-b-2 focus:border-[var(--h-clay)] focus:outline-none focus-visible:outline-none";
const LABEL = "mb-1 block text-[15px] font-medium text-[var(--h-ink)]";

function todayIsrael(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
}

export function HouseBooking({
  config,
  sel,
  pickedIds,
  onTogglePick,
}: {
  config: LifestyleHomeConfig;
  sel: HouseSelection;
  pickedIds: string[];
  onTogglePick: (id: string) => void;
}) {
  const submit = useServerFn(submitLifestyleInquiry);
  const corners = visibleCorners(config);
  const q = quoteLifestyle(sel.house, sel.studio, config.pricing);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [sentSummary, setSentSummary] = useState<null | { total: number; lines: string[] }>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  const validate = (): Errors => {
    const e: Errors = {};
    if (name.trim().length < 2) e.name = "נא לכתוב שם";
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) e.phone = "נא לכתוב מספר טלפון תקין";
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) e.email = "כתובת המייל לא נראית תקינה";
    return e;
  };

  const onSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (sending) return;
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    setSending(true);
    try {
      await submit({
        data: {
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          date: date || undefined,
          time: time.trim() || undefined,
          houseHalfHours: q.houseHalfHours,
          studioHalfHours: q.studioHalfHours,
          cornerIds: pickedIds,
          notes: notes.trim() || undefined,
          website,
        },
      });
      setSentSummary({ total: q.total, lines: q.lines.map((l) => l.label) });
      setTimeout(() => doneRef.current?.focus(), 50);
    } catch (err) {
      setErrors({ form: heError(err, "השליחה לא הצליחה. אפשר לנסות שוב, או לפנות אלינו דרך עמוד יצירת הקשר.") });
    } finally {
      setSending(false);
    }
  };

  const hebDate = date ? hebrewDateInLetters(date) : "";
  const err = (id: keyof Errors) => (errors[id] ? { "aria-invalid": true as const, "aria-describedby": `house-err-${id}` } : {});

  return (
    <section id="book" className="scroll-mt-24 bg-[var(--h-sand)] py-20 md:py-32" aria-labelledby="house-book-title">
      <div className="mx-auto grid w-full max-w-[1320px] gap-12 px-6 md:px-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-4">
          <h2 id="house-book-title" className="text-balance text-[clamp(2.2rem,4.6vw,3.6rem)] font-light leading-[1.04] tracking-[-0.01em]">
            בקשה להזמנה
          </h2>
          <p className="mt-5 max-w-[34ch] text-[17px] leading-[1.8] text-[var(--h-ink)]/85">
            זו בקשה ולא הזמנה סגורה. מיכל חוזרת אלייך לאשר מועד ופרטים, ורק אז הדברים נקבעים.
          </p>

          <div className="mt-8 border-t border-[var(--h-ink)]/25 pt-6">
            <p className="text-[15px] text-[var(--h-ink)]/75">מה שבחרת</p>
            <ul className="mt-2 space-y-1 text-[17px]">
              {q.lines.map((l) => (
                <li key={l.label}>{l.label}</li>
              ))}
            </ul>
            <p className="mt-4 text-[2.4rem] font-light leading-none tabular-nums">{fmtShekel(q.total)}</p>
            <a
              href="#price"
              className="mt-4 inline-block text-[15px] font-medium text-[var(--h-ink)] underline decoration-[var(--h-clay)] decoration-2 underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--h-clay)]"
            >
              לשנות את הזמן
            </a>
          </div>
        </div>

        <div className="lg:col-span-8">
          {sentSummary ? (
            <div role="status" className="max-w-[640px]">
              <h3
                ref={doneRef}
                tabIndex={-1}
                className="flex items-center gap-4 text-[clamp(2.2rem,4.4vw,3.4rem)] font-light leading-[1.05] focus:outline-none"
              >
                <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--h-ink)] text-[var(--h-cream)]">
                  <Check className="h-5 w-5" />
                </span>
                הבקשה נשלחה
              </h3>
              <p className="mt-6 text-[17px] leading-[1.85]">
                מיכל תחזור אלייך כדי לאשר מועד ופרטים. עד אז שום דבר עוד לא נקבע.
              </p>
              <p className="mt-4 text-[15px] text-[var(--h-ink)]/75">
                {sentSummary.lines.join(", ")}, בסך הכול {fmtShekel(sentSummary.total)}.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-3">
                <Link
                  to="/studio-rental"
                  className="inline-flex h-12 items-center rounded-full bg-[var(--h-ink)] px-8 text-base font-medium text-[var(--h-cream)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-clay)]"
                >
                  להשכרת הסטודיו
                </Link>
                <button
                  type="button"
                  onClick={() => setSentSummary(null)}
                  className="text-base font-medium underline decoration-[var(--h-clay)] decoration-2 underline-offset-8 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-clay)]"
                >
                  לשלוח בקשה נוספת
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="max-w-[720px]">
              <div className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
                <div>
                  <label htmlFor="house-name" className={LABEL}>
                    שם מלא
                  </label>
                  <input id="house-name" name="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={FIELD} {...err("name")} />
                  {errors.name && (
                    <p id="house-err-name" role="alert" className="mt-1.5 text-sm text-[#8a2f1d]">
                      {errors.name}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="house-phone" className={LABEL}>
                    טלפון
                  </label>
                  <input
                    id="house-phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={`${FIELD} text-right`}
                    {...err("phone")}
                  />
                  {errors.phone && (
                    <p id="house-err-phone" role="alert" className="mt-1.5 text-sm text-[#8a2f1d]">
                      {errors.phone}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="house-email" className={LABEL}>
                    מייל (לא חובה)
                  </label>
                  <input
                    id="house-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={`${FIELD} text-right`}
                    {...err("email")}
                  />
                  {errors.email && (
                    <p id="house-err-email" role="alert" className="mt-1.5 text-sm text-[#8a2f1d]">
                      {errors.email}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="house-date" className={LABEL}>
                    תאריך מועדף
                  </label>
                  <input id="house-date" name="date" type="date" min={todayIsrael()} value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} />
                  {hebDate && <p className="mt-1.5 text-sm text-[var(--h-ink)]/75">{hebDate}</p>}
                </div>
                <div>
                  <label htmlFor="house-time" className={LABEL}>
                    שעה מועדפת
                  </label>
                  <input
                    id="house-time"
                    name="time"
                    value={time}
                    maxLength={40}
                    placeholder="למשל: בבוקר או אחר הצהריים"
                    onChange={(e) => setTime(e.target.value)}
                    className={FIELD}
                  />
                </div>
              </div>

              {corners.length > 0 && (
                <fieldset className="mt-9">
                  <legend className={LABEL}>הפינות שמעניינות אותך</legend>
                  <div className="mt-2 flex flex-wrap gap-2.5">
                    {corners.map((c) => {
                      const on = pickedIds.includes(c.id);
                      return (
                        <label
                          key={c.id}
                          className={`relative inline-flex h-11 cursor-pointer items-center rounded-full border px-5 text-[15px] transition-colors focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--h-clay)] ${
                            on ? "border-[var(--h-ink)] bg-[var(--h-ink)] text-[var(--h-cream)]" : "border-[var(--h-ink)]/40 hover:border-[var(--h-ink)]"
                          }`}
                        >
                          <input type="checkbox" checked={on} onChange={() => onTogglePick(c.id)} className="sr-only" />
                          {c.name}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              <div className="mt-9">
                <label htmlFor="house-notes" className={LABEL}>
                  מה חשוב שנדע
                </label>
                <textarea
                  id="house-notes"
                  name="notes"
                  rows={3}
                  maxLength={1200}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={`${FIELD} resize-y`}
                />
              </div>

              {/* honeypot: people never see or fill this */}
              <div aria-hidden="true" className="absolute -start-[9999px] h-0 w-0 overflow-hidden">
                <label>
                  אל תמלאו שדה זה
                  <input tabIndex={-1} autoComplete="off" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
                </label>
              </div>

              {errors.form && (
                <p role="alert" className="mt-6 border-s-2 border-[#8a2f1d] ps-4 text-[15px] leading-[1.7] text-[#8a2f1d]">
                  {errors.form}{" "}
                  <Link to="/contact" className="font-medium underline underline-offset-4">
                    יצירת קשר
                  </Link>
                </p>
              )}

              <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex h-12 items-center rounded-full bg-[var(--h-ink)] px-9 text-base font-medium text-[var(--h-cream)] transition-colors hover:bg-[var(--h-clay)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-clay)] disabled:opacity-60"
                >
                  {sending ? "שולחים…" : "שליחת בקשה"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
