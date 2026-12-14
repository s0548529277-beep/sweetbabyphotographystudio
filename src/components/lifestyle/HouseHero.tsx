// Hero of /lifestyle-home: type-led, two layered photographs (cover of the first two corners), one reveal on load.
import type { LifestyleHomeConfig } from "@/lib/lifestyle-home";

const HERO_CSS = `
@keyframes house-reveal { from { clip-path: inset(0 0 100% 0); } to { clip-path: inset(0 0 0 0); } }
@keyframes house-rise { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
.house-photo-a { animation: house-reveal 1.15s cubic-bezier(.22,1,.36,1) both; }
.house-photo-b { animation: house-rise .9s .7s cubic-bezier(.22,1,.36,1) both; }
.house-line { animation: house-rise .85s cubic-bezier(.22,1,.36,1) both; }
.house-line-1 { animation-delay: .25s; }
.house-line-2 { animation-delay: .42s; }
.house-line-3 { animation-delay: .58s; }
@media (prefers-reduced-motion: reduce) {
  .house-photo-a, .house-photo-b, .house-line { animation: none; }
}
`;

export function HouseHero({ config, photos }: { config: LifestyleHomeConfig; photos: string[] }) {
  const [a, b] = photos;
  return (
    <section className="relative overflow-x-clip" aria-labelledby="house-title">
      <style>{HERO_CSS}</style>
      <div className="mx-auto grid w-full max-w-[1320px] gap-10 px-6 pb-16 pt-6 md:px-10 lg:min-h-[calc(100svh-6rem)] lg:grid-cols-12 lg:items-center lg:gap-6 lg:pb-24 lg:pt-10">
        <div className="order-2 lg:order-1 lg:col-span-7 lg:pe-8">
          <h1
            id="house-title"
            className="house-line house-line-1 text-balance text-[clamp(2.9rem,6.6vw,5.6rem)] font-light leading-[0.98] tracking-[-0.012em] text-[var(--h-ink)]"
          >
            {config.heroTitle}
          </h1>
          <p className="house-line house-line-2 mt-7 max-w-[34ch] text-[clamp(1.15rem,1.8vw,1.45rem)] font-light leading-[1.65] text-[var(--h-ink)]/85">
            {config.heroSubtitle}
          </p>
          <div className="house-line house-line-3 mt-9 flex flex-wrap items-center gap-x-8 gap-y-4">
            <a
              href="#book"
              className="inline-flex h-12 items-center rounded-full bg-[var(--h-ink)] px-8 text-base font-medium text-[var(--h-cream)] transition-colors hover:bg-[var(--h-clay)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-clay)]"
            >
              לבקשת הזמנה
            </a>
            <a
              href="#corners"
              className="text-base font-medium text-[var(--h-ink)] underline decoration-[var(--h-clay)] decoration-2 underline-offset-8 transition-colors hover:text-[var(--h-clay)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-clay)]"
            >
              לפינות הסטודיו
            </a>
          </div>
          {config.heroEyebrow && (
            <p className="house-line house-line-3 mt-12 max-w-[34ch] border-t border-[var(--h-line)] pt-4 text-[15px] text-[var(--h-ink)]/70">
              {config.heroEyebrow}
            </p>
          )}
        </div>

        {a && (
          <div className="order-1 lg:order-2 lg:col-span-5">
            <div className="relative ms-auto w-full max-w-[560px]">
              <div className="house-photo-a relative aspect-[5/6] w-full overflow-hidden bg-[var(--h-wash)] sm:aspect-[4/5]">
                <img
                  src={a}
                  alt=""
                  fetchPriority="high"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover object-[50%_35%]"
                />
              </div>
              {b && (
                <div className="house-photo-b absolute -bottom-8 start-4 w-[40%] max-w-[230px] border-[7px] border-[var(--h-cream)] bg-[var(--h-wash)] lg:-start-14">
                  <div className="relative aspect-[4/5] w-full overflow-hidden">
                    <img src={b} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover object-[50%_30%]" />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
