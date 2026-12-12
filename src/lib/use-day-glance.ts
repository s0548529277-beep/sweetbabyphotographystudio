// Data for the small "היום בבית שמש" strip. Nothing is computed during the server render (it depends on the
// visitor's moment), so the strip appears right after the page loads. Same file in the studio and the photographer repo.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getWeatherNow } from "./weather.functions";
import {
  goldenSummary,
  israelDateIso,
  israelMinutesOfDay,
  monthOfIso,
  seasonOfMonth,
  sunInfo,
  type Season,
  type SunInfo,
  type WeatherNow,
} from "./day-glance";

export type DayGlanceData = {
  sun: SunInfo | null;
  golden: { emoji: string; text: string; now: boolean } | null;
  season: Season;
  /** null while loading or when the weather service did not answer */
  weather: WeatherNow | null;
};

export function useDayGlance(): DayGlanceData | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const weatherQ = useQuery({
    queryKey: ["weather-now"],
    queryFn: () => getWeatherNow(),
    enabled: now !== null,
    staleTime: 10 * 60_000,
    retry: 0,
    refetchOnWindowFocus: false,
  });
  const weather = weatherQ.data ?? null;

  return useMemo(() => {
    if (!now) return null;
    const dateIso = israelDateIso(now);
    const sun = sunInfo(dateIso);
    return {
      sun,
      golden: sun ? goldenSummary(sun, israelMinutesOfDay(now)) : null,
      season: seasonOfMonth(monthOfIso(dateIso)),
      weather,
    };
  }, [now, weather]);
}
