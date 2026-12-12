// Public: the weather in Beit Shemesh right now, for the small "היום בבית שמש" strip on the home page.
// The site's SERVER asks the free Open-Meteo service (no key), not the visitor's browser: a filtered network cannot
// block it, nothing about the visitor is sent anywhere, and one answer is kept for 15 minutes for everybody.
// Same file in the studio and in the photographer repo.
import { createServerFn } from "@tanstack/react-start";
import { parseOpenMeteo, weatherUrl, type WeatherNow } from "./day-glance";

const FRESH_MS = 15 * 60_000;
const STALE_OK_MS = 3 * 60 * 60_000;

let cached: { at: number; data: WeatherNow } | null = null;

/** Never throws: any problem means "no weather" (the strip then shows only the golden hour and the season). */
export const getWeatherNow = createServerFn({ method: "GET" }).handler(async (): Promise<WeatherNow | null> => {
  const now = Date.now();
  if (cached && now - cached.at < FRESH_MS) return cached.data;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const res = await fetch(weatherUrl(), { signal: ctl.signal, headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`weather HTTP ${res.status}`);
    const data = parseOpenMeteo(await res.json());
    if (!data) throw new Error("weather answer not understood");
    cached = { at: now, data };
    return data;
  } catch (e) {
    console.warn("[SITE] weather read failed", e);
    return cached && now - cached.at < STALE_OK_MS ? cached.data : null;
  } finally {
    clearTimeout(timer);
  }
});
