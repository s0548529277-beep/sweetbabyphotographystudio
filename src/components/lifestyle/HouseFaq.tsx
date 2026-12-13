// Questions and answers (config.faq) as native <details>, so it works without script and with the keyboard.
import type { LifestyleFaq } from "@/lib/lifestyle-home";

export function HouseFaq({ items }: { items: LifestyleFaq[] }) {
  if (items.length === 0) return null;
  return (
    <section className="bg-[var(--h-cream)] py-20 md:py-32" aria-labelledby="house-faq-title">
      <div className="mx-auto grid w-full max-w-[1320px] gap-10 px-6 md:px-10 lg:grid-cols-12 lg:gap-14">
        <h2 id="house-faq-title" className="text-balance text-[clamp(2.1rem,4.4vw,3.4rem)] font-light leading-[1.04] tracking-[-0.01em] lg:col-span-4">
          שאלות נפוצות
        </h2>
        <div className="lg:col-span-8">
          {items.map((f, i) => (
            <details key={`${i}-${f.q}`} className="group border-t border-[var(--h-line)] last:border-b">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 text-[clamp(1.1rem,1.6vw,1.3rem)] font-medium leading-snug marker:hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--h-clay)] [&::-webkit-details-marker]:hidden">
                <span>{f.q}</span>
                <span aria-hidden="true" className="relative h-4 w-4 shrink-0">
                  <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[var(--h-ink)]" />
                  <span className="absolute inset-y-0 start-1/2 w-px -translate-x-1/2 bg-[var(--h-ink)] transition-transform duration-200 group-open:scale-y-0" />
                </span>
              </summary>
              <p className="max-w-[62ch] whitespace-pre-line pb-7 text-[17px] leading-[1.85] text-[var(--h-ink)]/85">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
