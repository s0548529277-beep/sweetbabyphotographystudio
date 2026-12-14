// Price and combination: a session "ruler" made of half-hour blocks. House blocks and studio blocks are picked
// separately and joined in one bar, so a visitor sees the day she is asking for and the price of it.
import { Link } from "@tanstack/react-router";
import type { LifestyleHomeConfig, LifestylePricing } from "@/lib/lifestyle-home";
import { halfHoursLabel, quoteLifestyle } from "@/lib/lifestyle-home";
import { fmtShekel, houseBlockPrice, rulerLabel, studioBlockPrice } from "./house-utils";

export type HouseSelection = { house: number; studio: number };

function Ruler({
  title,
  rate,
  count,
  value,
  min,
  tone,
  priceOf,
  onChange,
}: {
  title: string;
  rate: string;
  count: number;
  value: number;
  min: number;
  tone: "house" | "studio";
  priceOf: (index: number) => number;
  onChange: (n: number) => void;
}) {
  const cols = Math.min(count, 8);
  const on =
    tone === "house"
      ? "border-[var(--h-cream)] bg-[var(--h-cream)] text-[var(--h-ink)]"
      : "border-[var(--h-sage)] bg-[var(--h-sage)] text-[#1f2d1d]";
  return (
    <div role="group" aria-label={title}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="text-[clamp(1.5rem,2.4vw,2rem)] font-light leading-tight">{title}</h3>
        <p className="text-[15px] text-[var(--h-cream)]/75">{rate}</p>
      </div>
      <ul className="mt-5 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: count }, (_, i) => {
          const n = i + 1;
          const selected = n <= value;
          return (
            <li key={n} className="min-w-0">
              <button
                type="button"
                aria-pressed={selected}
                aria-label={`${title}: עד ${halfHoursLabel(n)}`}
                onClick={() => onChange(n === value && n > min ? n - 1 : n)}
                className={`h-11 w-full rounded-[3px] border text-[13px] font-medium tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--h-cream)] ${
                  selected ? on : "border-[var(--h-cream)]/30 text-[var(--h-cream)]/75 hover:border-[var(--h-cream)]/70"
                }`}
              >
                <span dir="ltr">{rulerLabel(n)}</span>
              </button>
              <span className="mt-1.5 block text-center text-[11px] tabular-nums text-[var(--h-cream)]/65">{priceOf(i)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function rateText(p: LifestylePricing, kind: "house" | "studio"): string {
  if (kind === "house") {
    return p.houseHour > 0
      ? `חצי שעה ${fmtShekel(p.houseFirstHalfHour)}, שעה ${fmtShekel(p.houseHour)}, כל חצי שעה נוספת ${fmtShekel(p.houseExtraHalfHour)}`
      : `חצי שעה ראשונה ${fmtShekel(p.houseFirstHalfHour)}, כל חצי שעה נוספת ${fmtShekel(p.houseExtraHalfHour)}`;
  }
  return p.comboHour > 0
    ? `בשני הסטודיואים ביחד: ${fmtShekel(p.comboHour)} לשעה על כל הזמן`
    : `שעה ראשונה ${fmtShekel(p.studioFirstHour)}, כל שעה נוספת ${fmtShekel(p.studioExtraHour)}`;
}

export function HousePricing({
  config,
  sel,
  onChange,
}: {
  config: LifestyleHomeConfig;
  sel: HouseSelection;
  onChange: (s: HouseSelection) => void;
}) {
  const p = config.pricing;
  const q = quoteLifestyle(sel.house, sel.studio, p);

  return (
    <section id="price" className="scroll-mt-24 bg-[var(--h-ink)] py-20 text-[var(--h-cream)] md:py-32" aria-labelledby="house-price-title">
      <div className="mx-auto grid w-full max-w-[1320px] gap-14 px-6 md:px-10 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-7">
          <h2 id="house-price-title" className="text-balance text-[clamp(2.4rem,5.2vw,4.2rem)] font-light leading-[1.02] tracking-[-0.01em]">
            כמה זמן בסטודיו לייפסטייל, וכמה בסטודיו הקלאסי
          </h2>
          {config.pricingNote && <p className="mt-6 max-w-[48ch] text-[17px] font-light leading-[1.8] text-[var(--h-cream)]/85">{config.pricingNote}</p>}

          <div className="mt-12 space-y-12">
            <Ruler
              title="בסטודיו לייפסטייל"
              rate={rateText(p, "house")}
              count={p.maxHouseHalfHours}
              value={sel.house}
              min={1}
              tone="house"
              priceOf={(i) => houseBlockPrice(i, p)}
              onChange={(n) => onChange({ ...sel, house: n })}
            />
            {p.maxStudioHalfHours > 0 && (
              <Ruler
                title="ובסטודיו הקלאסי, אם רוצים"
                rate={rateText(p, "studio")}
                count={p.maxStudioHalfHours}
                value={sel.studio}
                min={0}
                tone="studio"
                priceOf={(i) => studioBlockPrice(i, p)}
                onChange={(n) => onChange({ ...sel, studio: n })}
              />
            )}
          </div>

          {config.comboNote && (
            <p className="mt-12 max-w-[52ch] border-s-2 border-[var(--h-sage)] ps-5 text-[15px] leading-[1.8] text-[var(--h-cream)]/80">
              {config.comboNote}{" "}
              <Link
                to="/studio-rental"
                className="font-medium text-[var(--h-cream)] underline decoration-[var(--h-sage)] decoration-2 underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--h-cream)]"
              >
                לפרטי השכרת הסטודיו
              </Link>
            </p>
          )}
        </div>

        <div className="lg:col-span-5 lg:pt-6">
          <div className="lg:sticky lg:top-28">
            <p className="text-[15px] text-[var(--h-cream)]/75">הבקשה שלך</p>
            <p className="mt-2 text-[clamp(4.2rem,9vw,7.2rem)] font-light leading-none tracking-[-0.02em] tabular-nums" aria-live="polite">
              {fmtShekel(q.total)}
            </p>

            {/* the day as one bar: house time then studio time */}
            <div className="mt-8" role="img" aria-label={`זמן בסטודיו לייפסטייל ${halfHoursLabel(q.houseHalfHours)}${q.studioHalfHours ? `, זמן בסטודיו הקלאסי ${halfHoursLabel(q.studioHalfHours)}` : ""}`}>
              <div className="flex h-3 w-full gap-1 overflow-hidden">
                <div style={{ flexGrow: q.houseHalfHours }} className="min-w-0 bg-[var(--h-cream)] transition-[flex-grow] duration-300" />
                {q.studioHalfHours > 0 && (
                  <div style={{ flexGrow: q.studioHalfHours }} className="min-w-0 bg-[var(--h-sage)] transition-[flex-grow] duration-300" />
                )}
              </div>
            </div>

            <dl className="mt-6 divide-y divide-[var(--h-cream)]/15 border-y border-[var(--h-cream)]/15 text-[17px]">
              {q.lines.map((l) => (
                <div key={l.label} className="flex items-baseline justify-between gap-6 py-3.5">
                  <dt className="font-light">{l.label}</dt>
                  <dd className="font-medium tabular-nums">{fmtShekel(l.amount)}</dd>
                </div>
              ))}
            </dl>

            <a
              href="#book"
              className="mt-8 inline-flex h-12 items-center rounded-full bg-[var(--h-cream)] px-8 text-base font-medium text-[var(--h-ink)] transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-cream)]"
            >
              לבקשת הזמנה
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
