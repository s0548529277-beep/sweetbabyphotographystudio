// "היום בבית שמש": a small cute strip on the home page with the weather now, the golden hour of today
// and the produce of the season. The numbers come from lib/day-glance.ts; this file is only the look.
// Switch: "home_day_glance" in /admin/options. Same logic as the photographer site (its own colours there).
import { useState } from "react";
import { useDayGlance } from "@/lib/use-day-glance";
import { describeWeather } from "@/lib/day-glance";

export function DayGlance() {
  const g = useDayGlance();
  const [open, setOpen] = useState(false);
  if (!g) return null;
  const w = g.weather ? describeWeather(g.weather.code, g.weather.isDay) : null;

  return (
    <section className="container-page pb-2 pt-6 md:pt-8" dir="rtl" aria-label="היום בבית שמש">
      <div className="mx-auto max-w-2xl rounded-[28px] border border-[#e6d5c3] bg-white/70 px-4 py-3 text-center shadow-[0_2px_14px_rgba(45,61,43,0.07)]">
        <div className="text-[11px] font-medium tracking-wide text-[#6b8a63]">היום בבית שמש</div>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[14px] text-[#2d3d2b]">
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
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="mt-1 inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-[12px] text-[#6b8a63] hover:bg-[#6b8a63]/10"
        >
          {open ? "פחות" : "עוד פרטים"}
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className={open ? "rotate-180 transition-transform" : "transition-transform"}>
            <path d="M2 4.2 6 8l4-3.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        {open && (
          <div className="mt-2 grid gap-3 border-t border-[#efe1d1] pt-3 text-right text-[13px] leading-relaxed text-[#2d3d2b]/85 sm:grid-cols-3">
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
        )}
      </div>
    </section>
  );
}
