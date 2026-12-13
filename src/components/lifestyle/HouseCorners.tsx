// The corners of the house as an editorial series: a sticky "plan" index (desktop), one spread per corner
// (large photo, thumbnails, name, a button that adds the corner to the booking request) and a lightbox.
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Maximize2, Plus } from "lucide-react";
import { PhotoLightbox } from "@/components/PhotoLightbox";
import type { LifestyleCorner, LifestyleHomeConfig } from "@/lib/lifestyle-home";
import { cornerAnchor, prefersReducedMotion, thumbOf, visibleCorners } from "./house-utils";

function useActiveCorner(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || ids.length === 0) return;
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        let best: string | null = null;
        let bestRatio = 0;
        for (const id of ids) {
          const r = seen.get(cornerAnchor(id)) ?? 0;
          if (r > bestRatio) {
            best = id;
            bestRatio = r;
          }
        }
        if (best) setActive(best);
      },
      { rootMargin: "-35% 0px -35% 0px", threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] },
    );
    for (const id of ids) {
      const el = document.getElementById(cornerAnchor(id));
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [ids.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  return active;
}

function jumpTo(id: string) {
  const el = document.getElementById(cornerAnchor(id));
  if (!el) return;
  el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
}

function CornerSpread({
  corner,
  index,
  picked,
  onTogglePick,
}: {
  corner: LifestyleCorner;
  index: number;
  picked: boolean;
  onTogglePick: () => void;
}) {
  const [current, setCurrent] = useState(0);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [ratio, setRatio] = useState(4 / 5);
  const imgRef = useRef<HTMLImageElement>(null);
  const photos = corner.photos;
  const flip = index % 2 === 1;

  const readRatio = (img: HTMLImageElement | null) => {
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    setRatio(Math.min(1.5, Math.max(0.7, img.naturalWidth / img.naturalHeight)));
  };
  useEffect(() => {
    readRatio(imgRef.current);
  }, [current]);

  return (
    <article
      id={cornerAnchor(corner.id)}
      className="scroll-mt-24 border-t border-[var(--h-line)] py-14 first:border-t-0 first:pt-0 md:py-20"
      aria-labelledby={`${cornerAnchor(corner.id)}-name`}
    >
      <div className={`grid items-center gap-8 lg:grid-cols-12 lg:gap-10 ${flip ? "lg:[direction:ltr]" : ""}`}>
        {photos.length > 0 && (
          <div className={`lg:col-span-7 ${flip ? "lg:[direction:rtl]" : ""}`}>
            <button
              type="button"
              onClick={() => setLightbox(current)}
              className="group relative block w-full overflow-hidden bg-[var(--h-wash)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-clay)]"
              style={{ aspectRatio: String(ratio), maxHeight: "86svh" }}
              aria-label={`הגדלת התמונה של ${corner.name}`}
            >
              <img
                ref={imgRef}
                key={photos[current]}
                src={photos[current]}
                alt={`${corner.name}${corner.tagline ? `, ${corner.tagline}` : ""}`}
                loading={index === 0 ? "eager" : "lazy"}
                decoding="async"
                onLoad={(e) => readRatio(e.currentTarget)}
                className="absolute inset-0 h-full w-full object-cover object-[50%_35%] transition-opacity duration-500"
              />
              <span className="absolute bottom-3 end-3 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--h-cream)]/90 text-[var(--h-ink)] opacity-90 transition-opacity group-hover:opacity-100">
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
            {photos.length > 1 && (
              <ul className="mt-3 flex flex-wrap gap-2" aria-label={`תמונות של ${corner.name}`}>
                {photos.slice(0, 8).map((p, i) => (
                  <li key={p}>
                    <button
                      type="button"
                      onClick={() => setCurrent(i)}
                      aria-label={`תמונה ${i + 1} מתוך ${photos.length}`}
                      aria-current={i === current}
                      className={`relative block h-[68px] w-[52px] overflow-hidden bg-[var(--h-wash)] outline-offset-2 transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--h-clay)] md:h-[84px] md:w-[64px] ${
                        i === current ? "opacity-100 outline outline-2 outline-[var(--h-ink)]" : "opacity-60 hover:opacity-100"
                      }`}
                    >
                      <img src={thumbOf(p)} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className={`${photos.length > 0 ? "lg:col-span-5" : "lg:col-span-8"} ${flip ? "lg:[direction:rtl]" : ""}`}>
          <h3
            id={`${cornerAnchor(corner.id)}-name`}
            className="text-balance text-[clamp(2.1rem,4.4vw,3.6rem)] font-light leading-[1.05] tracking-[-0.008em] text-[var(--h-ink)]"
          >
            {corner.name}
          </h3>
          {corner.tagline && (
            <p className="mt-4 text-[clamp(1.1rem,1.7vw,1.35rem)] font-light leading-[1.55] text-[var(--h-clay)]">{corner.tagline}</p>
          )}
          {corner.description && (
            <p className="mt-6 max-w-[46ch] whitespace-pre-line text-[17px] leading-[1.85] text-[var(--h-ink)]/85">{corner.description}</p>
          )}
          <button
            type="button"
            onClick={onTogglePick}
            aria-pressed={picked}
            className={`mt-8 inline-flex h-11 items-center gap-2 rounded-full border px-5 text-[15px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-clay)] ${
              picked
                ? "border-[var(--h-ink)] bg-[var(--h-ink)] text-[var(--h-cream)]"
                : "border-[var(--h-ink)]/40 text-[var(--h-ink)] hover:border-[var(--h-ink)]"
            }`}
          >
            {picked ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
            {picked ? "הפינה בבקשה שלך" : "להוסיף את הפינה לבקשה"}
          </button>
        </div>
      </div>

      {lightbox !== null && (
        <PhotoLightbox
          images={photos.map((u, i) => ({ id: String(i), url: u }))}
          startIndex={lightbox}
          onClose={() => setLightbox(null)}
        />
      )}
    </article>
  );
}

export function HouseCorners({
  config,
  pickedIds,
  onTogglePick,
}: {
  config: LifestyleHomeConfig;
  pickedIds: string[];
  onTogglePick: (id: string) => void;
}) {
  const corners = useMemo(() => visibleCorners(config), [config]);
  const active = useActiveCorner(corners.map((c) => c.id));
  if (corners.length === 0) return null;

  return (
    <section id="corners" className="scroll-mt-24 bg-[var(--h-cream)] py-20 md:py-32" aria-labelledby="house-corners-title">
      <div className="mx-auto w-full max-w-[1320px] px-6 md:px-10">
        <div className="max-w-[760px]">
          <h2 id="house-corners-title" className="text-balance text-[clamp(2.4rem,5.4vw,4.4rem)] font-light leading-[1.02] tracking-[-0.01em]">
            {config.cornersTitle}
          </h2>
          {config.cornersIntro && (
            <p className="mt-6 max-w-[52ch] text-[clamp(1.05rem,1.5vw,1.25rem)] font-light leading-[1.75] text-[var(--h-ink)]/85">
              {config.cornersIntro}
            </p>
          )}
        </div>

        {/* phone: jump chips */}
        {corners.length > 1 && (
          <ul className="mt-8 flex flex-wrap gap-2 lg:hidden" aria-label="קפיצה לפינה">
            {corners.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => jumpTo(c.id)}
                  className="h-10 rounded-full border border-[var(--h-ink)]/30 px-4 text-[15px] text-[var(--h-ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--h-clay)]"
                >
                  {c.name}
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-14 lg:mt-20 lg:grid lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-14">
          {/* desktop: the plan index */}
          <nav aria-label="פינות הבית" className="hidden lg:block">
            {corners.length > 1 && (
              <ul className="sticky top-28 space-y-1">
                {corners.map((c) => {
                  const on = c.id === active;
                  return (
                    <li key={c.id}>
                      <a
                        href={`#${cornerAnchor(c.id)}`}
                        onClick={(e) => {
                          e.preventDefault();
                          jumpTo(c.id);
                        }}
                        aria-current={on ? "location" : undefined}
                        className={`group flex items-center gap-3 py-2 text-[16px] leading-snug transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--h-clay)] ${
                          on ? "text-[var(--h-ink)]" : "text-[var(--h-ink)]/55 hover:text-[var(--h-ink)]"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-px shrink-0 bg-[var(--h-clay)] transition-all duration-300 ${on ? "w-8" : "w-3 group-hover:w-5"}`}
                        />
                        <span>{c.name}</span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </nav>

          <div>
            {corners.map((c, i) => (
              <CornerSpread key={c.id} corner={c} index={i} picked={pickedIds.includes(c.id)} onTogglePick={() => onTogglePick(c.id)} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
