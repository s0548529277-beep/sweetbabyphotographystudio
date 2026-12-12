// "היום בבית שמש": a small cute pill inside the home-page hero (under the "סטודיו בוטיק" badge) with the weather now,
// the golden hour of today and the produce of the season. A tap opens a small card with the details and, in the
// months we have sources for, where the flowers bloom now ("איפה מצלמים עכשיו"). The numbers come from
// lib/day-glance.ts; this file is only the look. Switch: "home_day_glance" in /admin/options.
// Same logic as the photographer site (its own colours and position there).
import { useEffect, useRef, useState } from "react";
import { useDayGlance } from "@/lib/use-day-glance";
import { useSiteOptions } from "@/lib/use-site-options";
import { describeWeather, SPOTS_NOTE } from "@/lib/day-glance";

export function DayGlance() {
  const g = useDayGlance();
  const { on } = useSiteOptions();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // Close on a tap outside or on Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!on("home_day_glance")) return null;
  // Holds the place while the numbers are computed in the browser, so the hero does not jump.
  if (!g) return <div className="mt-3 min-h-9" aria-hidden="true" />;
  const w = g.weather ? describeWeather(g.weather.code, g.weather.isDay) : null;
  const spots = g.season.spots ?? [];

  return (
    <div ref={boxRef} className="relative mt-3" dir="rtl" aria-label="היום בבית שמש">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="היום בבית שמש — לחצי לפרטים"
        className="inline-flex min-h-9 max-w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-2xl border border-[#2d3d2b]/10 bg-white/70 px-3.5 py-1.5 text-[12.5px] text-[#2d3d2b] shadow-[0_2px_10px_rgba(45,61,43,0.06)] backdrop-blur transition-colors hover:bg-white/90 md:text-[13px]"
      >
        {g.weather && w && (
          <span className="whitespace-nowrap">
            <span aria-hidden="true">{w.emoji}</span> <bdi dir="ltr">{g.weather.temp}°</bdi> · {w.text}
          </span>
        )}
        {g.golden && (
          <span className="whitespace-nowrap">
            <span aria-hidden="true">{g.golden.emoji}</span> {g.golden.text}
          </span>
        )}
        <span className="whitespace-nowrap">
          <span aria-hidden="true">{g.season.emoji}</span> {g.season.short}
        </span>
        <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true" className={open ? "rotate-180 transition-transform" : "transition-transform"}>
          <path d="M2 4.2 6 8l4-3.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="היום בבית שמש — פרטים"
          className="absolute right-0 top-full z-30 mt-2 max-h-[70svh] w-[min(34rem,calc(100vw-2.5rem))] overflow-y-auto rounded-3xl border border-[#e6d5c3] bg-white/95 p-4 text-right text-[13px] leading-relaxed text-[#2d3d2b]/85 shadow-[0_10px_30px_rgba(45,61,43,0.16)] backdrop-blur"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <div className="font-medium text-[#2d3d2b]">🌡️ מזג האוויר</div>
              {g.weather && w ? (
                <>
                  <div>
                    {w.text}, <bdi dir="ltr">{g.weather.temp}°</bdi>
                  </div>
                  {g.weather.feels !== null && <div>מרגיש כמו <bdi dir="ltr">{g.weather.feels}°</bdi></div>}
                  {g.weather.rainChance !== null && <div>סיכוי לגשם היום: <bdi dir="ltr">{g.weather.rainChance}%</bdi></div>}
                </>
              ) : (
                <div>מזג האוויר לא זמין כרגע</div>
              )}
            </div>
            <div>
              <div className="font-medium text-[#2d3d2b]">🌅 שעות הזהב של היום</div>
              {g.sun ? (
                <>
                  <div>
                    זריחה <bdi dir="ltr">{g.sun.sunrise}</bdi> · שקיעה <bdi dir="ltr">{g.sun.sunset}</bdi>
                  </div>
                  <div>
                    בוקר <bdi dir="ltr">{g.sun.sunrise}–{g.sun.morningGoldenEnd}</bdi>
                  </div>
                  <div>
                    ערב <bdi dir="ltr">{g.sun.eveningGoldenStart}–{g.sun.sunset}</bdi>
                  </div>
                </>
              ) : (
                <div>אין נתונים להיום</div>
              )}
              <div className="text-[12px] text-[#2d3d2b]/60">שעה אחרי הזריחה ושעה לפני השקיעה, לפי בית שמש</div>
            </div>
            <div>
              <div className="font-medium text-[#2d3d2b]">
                {g.season.emoji} {g.season.short}
              </div>
              <div>{g.season.long}</div>
              <div className="text-[12px] text-[#2d3d2b]/60">באזור ירושלים, בית שמש והשפלה</div>
            </div>
          </div>

          {spots.length > 0 && (
            <div className="mt-3 border-t border-[#efe1d1] pt-3">
              <div className="font-medium text-[#2d3d2b]">📸 איפה מצלמים עכשיו</div>
              <ul className="mt-1 list-disc space-y-0.5 pr-5">
                {spots.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
              <div className="mt-1 text-[12px] text-[#2d3d2b]/60">{SPOTS_NOTE}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
