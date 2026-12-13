// Public: the weather in Beit Shemesh right now, for the small "היום בבית שמש" strip on the home page.
// The site's SERVER asks a free weather service (no key), not the visitor's browser: a filtered network cannot
// block it, nothing about the visitor is sent anywhere, and one answer is kept for 15 minutes for everybody.
// Two sources are tried in turn (Open-Meteo, then MET Norway), because one of them may refuse a shared hosting address.
// Why a source failed is kept in app_settings "weather_last_status" so it can be read later without server logs.
// Same file in the studio and in the photographer repo.
import { createServerFn } from "@tanstack/react-start";
import { metNoUrl, parseMetNo, parseOpenMeteo, weatherUrl, type WeatherNow } from "./day-glance";

const FRESH_MS = 15 * 60_000;
const STALE_OK_MS = 3 * 60 * 60_000;
const NOTE_EVERY_MS = 20 * 60_000;
const TIMEOUT_MS = 4000;
// MET Norway asks every client to name itself; a web address is enough.
const USER_AGENT = "SweetbabySites/1.0 (+https://sweetbabyphoto.shop)";

type Source = { name: string; url: () => string; parse: (json: unknown) => WeatherNow | null };
const SOURCES: Source[] = [
  { name: "open-meteo", url: weatherUrl, parse: parseOpenMeteo },
  { name: "met-norway", url: metNoUrl, parse: parseMetNo },
];

let cached: { at: number; data: WeatherNow } | null = null;
let lastNote = 0;
let lastNoteOk = true;

function why(e: unknown): string {
  if (e instanceof Error) return e.name === "AbortError" ? "timeout" : `${e.name}: ${e.message}`.slice(0, 160);
  return String(e).slice(0, 160);
}

async function readSource(src: Source): Promise<WeatherNow> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(src.url(), {
      signal: ctl.signal,
      headers: { accept: "application/json", "user-agent": USER_AGENT },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = src.parse(await res.json());
    if (!data) throw new Error("answer not understood");
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** Best effort and rare: a failure (or the first success after one) is written down; never throws. */
async function noteStatus(ok: boolean, provider: string | null, errors: string[]): Promise<void> {
  const now = Date.now();
  if (ok && lastNoteOk && lastNote !== 0) return; // healthy and already noted once: stay quiet
  if (!ok && now - lastNote < NOTE_EVERY_MS) return;
  lastNote = now;
  lastNoteOk = ok;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as any)
      .from("app_settings")
      .upsert(
        { key: "weather_last_status", value: JSON.stringify({ at: new Date(now).toISOString(), ok, provider, errors }), updated_at: new Date(now).toISOString() },
        { onConflict: "key" },
      );
  } catch {
    /* only a diagnostic note */
  }
}

/** Never throws: any problem means "no weather" (the strip then shows only the golden hour and the season). */
export const getWeatherNow = createServerFn({ method: "GET" }).handler(async (): Promise<WeatherNow | null> => {
  const now = Date.now();
  if (cached && now - cached.at < FRESH_MS) return cached.data;
  const errors: string[] = [];
  for (const src of SOURCES) {
    try {
      const data = await readSource(src);
      cached = { at: now, data };
      await noteStatus(true, src.name, errors);
      return data;
    } catch (e) {
      errors.push(`${src.name}: ${why(e)}`);
    }
  }
  console.warn("[SITE] weather read failed", errors);
  await noteStatus(false, null, errors);
  return cached && now - cached.at < STALE_OK_MS ? cached.data : null;
});
