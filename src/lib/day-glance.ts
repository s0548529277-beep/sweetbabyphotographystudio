// "היום בבית שמש" — the small strip on the home page of both sites: weather now, golden hour (sunrise / sunset)
// and the produce of the season. Pure helpers only (no React, no network), so they can be tested.
// SAME FILE in the studio repo and in the photographer repo: keep the two copies byte-identical.

/** Beit Shemesh. The produce table below is for the Jerusalem / Beit Shemesh / Judean hills and Shfela area. */
export const GLANCE_PLACE = { lat: 31.747, lon: 34.988, label: "בית שמש" } as const;

const RAD = Math.PI / 180;

// ── Dates and clock (always Israel time) ──────────────────────────────

/** YYYY-MM-DD of the given moment in Israel. */
export function israelDateIso(now: Date): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
}

/** Month 0-11 of an ISO date (YYYY-MM-DD). */
export function monthOfIso(dateIso: string): number {
  const m = Number(dateIso.slice(5, 7));
  return Number.isInteger(m) && m >= 1 && m <= 12 ? m - 1 : 0;
}

const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "HH:MM" in Israel time for a moment. */
export function clockInIsrael(d: Date): string {
  return CLOCK.format(d);
}

export function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

/** Minutes after midnight, Israel time, of the given moment. */
export function israelMinutesOfDay(now: Date): number {
  return hmToMinutes(clockInIsrael(now));
}

// ── Sun (NOAA approximation, accurate to a minute or two) ─────────────

function toJulian(dateIso: string): number {
  return Date.parse(`${dateIso}T12:00:00Z`) / 86_400_000 + 2440587.5;
}

/** Sunrise / sunset as minutes after midnight UTC (solar zenith 90.833°). Null when the sun never rises / sets. */
export function sunMinutesUtc(dateIso: string, lat: number, lon: number): { sunrise: number; sunset: number } | null {
  const n = Math.round(toJulian(dateIso) - 2451545.0 + 0.0008);
  const jStar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const decl = Math.asin(Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD));
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(decl)) / (Math.cos(lat * RAD) * Math.cos(decl));
  if (cosH < -1 || cosH > 1) return null;
  const H = Math.acos(cosH) / RAD;
  const toUtcMin = (j: number) => ((j - toJulian(dateIso)) * 1440 + 720 + 1440) % 1440;
  return { sunrise: toUtcMin(jTransit - H / 360), sunset: toUtcMin(jTransit + H / 360) };
}

export type SunInfo = {
  sunrise: string;
  sunset: string;
  /** the hour after sunrise ends */
  morningGoldenEnd: string;
  /** the hour before sunset starts */
  eveningGoldenStart: string;
};

/** Sunrise, sunset and the two golden hours (the hour after sunrise, the hour before sunset), Israel clock times. */
export function sunInfo(dateIso: string, lat: number = GLANCE_PLACE.lat, lon: number = GLANCE_PLACE.lon): SunInfo | null {
  const t = sunMinutesUtc(dateIso, lat, lon);
  if (!t) return null;
  const midnight = Date.parse(`${dateIso}T00:00:00Z`);
  const at = (minUtc: number) => clockInIsrael(new Date(midnight + Math.round(minUtc) * 60_000));
  return {
    sunrise: at(t.sunrise),
    sunset: at(t.sunset),
    morningGoldenEnd: at(t.sunrise + 60),
    eveningGoldenStart: at(t.sunset - 60),
  };
}

/** Keeps "06:31–07:31" left-to-right inside Hebrew text (an LTR isolate), otherwise the two times appear swapped. */
export function ltrRange(from: string, to: string): string {
  return `\u2066${from}–${to}\u2069`;
}

/** One line about the golden hour that fits the moment of the day. */
export function goldenSummary(sun: SunInfo, nowMin: number): { emoji: string; text: string; now: boolean } {
  const sr = hmToMinutes(sun.sunrise);
  const me = hmToMinutes(sun.morningGoldenEnd);
  const es = hmToMinutes(sun.eveningGoldenStart);
  const ss = hmToMinutes(sun.sunset);
  if ((nowMin >= sr && nowMin <= me) || (nowMin >= es && nowMin <= ss)) return { emoji: "✨", text: "עכשיו שעת הזהב!", now: true };
  if (nowMin < sr) return { emoji: "🌅", text: `שעת זהב בבוקר ${ltrRange(sun.sunrise, sun.morningGoldenEnd)}`, now: false };
  if (nowMin < es) return { emoji: "🌇", text: `שעת זהב בערב ${ltrRange(sun.eveningGoldenStart, sun.sunset)}`, now: false };
  return { emoji: "🌅", text: `שעת זהב מחר בבוקר ${ltrRange(sun.sunrise, sun.morningGoldenEnd)}`, now: false };
}

// ── Produce of the season (Jerusalem, Beit Shemesh, Judean hills and Shfela) ──
// A general agricultural calendar of the area, NOT live data. Citrus orchards and olive groves of the area,
// winter wheat sown after the first rains. Edit the wording here when she wants something different.

export type Season = {
  emoji: string;
  short: string;
  long: string;
  /** Places near Beit Shemesh / the Judean hills where this month's bloom or green fields are photographed (only months we have sources for). */
  spots?: readonly string[];
};

/** Shown under the spots: the bloom moves from year to year with the rains. */
export const SPOTS_NOTE = "הפריחה זזה משנה לשנה לפי הגשמים. כדאי לבדוק דיווחי פריחה לפני שנוסעים.";

export const SEASONS: readonly Season[] = [
  { emoji: "🍊", short: "תפוזים, נרקיסים ורקפות", long: "הפרדסים מלאים בהדרים, שדות החיטה והשעורה ירוקים, בהרים פורחים נרקיסים, רקפות וכרכומים, הכלניות מתחילות, ובסוף החודש גם השקדיות.",
    spots: [
      "נרקיסים, כרכומים ורקפות: הרי ירושלים והרי יהודה",
      "כלניות: אזור לכיש (אמציה וכרמי קטיף)",
      "שדות חיטה ירוקים: עמק האלה",
    ],
  },
  { emoji: "🌸", short: "פריחת השקדיות", long: "השקדיות בפריחה לקראת ט״ו בשבט, כלניות ורקפות בהרים, ועדיין עונת ההדרים: תפוזים, אשכוליות ופומלות. החיטה ירוקה ועולה.",
    spots: [
      "שקדיות: הגן הלאומי בית גוברין, פארק בגין ועין כרם",
      "כלניות: אזור לכיש (אמציה וכרמי קטיף)",
      "תורמוסים, כלניות ורקפות: תל שוכה בעמק האלה",
    ],
  },
  { emoji: "🌼", short: "פריחת האביב", long: "פריחת הבר בשיאה, תורמוסים סגולים בעמק האלה, ושדות החיטה והשעורה ירוקים וגבוהים. אלה ימי הסיום של עונת ההדרים, ומתחילה עונת השסק.",
    spots: ["תורמוסים סגולים, כלניות ורקפות: תל שוכה בעמק האלה", "שדות חיטה ושעורה ירוקים: עמק האלה"],
  },
  { emoji: "🌾", short: "החיטה מזהיבה", long: "החיטה מתחילה להצהיב ולהתבשל, שדות הבר מלאי פרחים, ובמטעים מגיעים השסק והמשמש הראשון." },
  { emoji: "🌾", short: "קציר החיטה", long: "קציר החיטה והשעורה בשיאו לקראת חג השבועות, ובמטעים המשמש, השסק והאפרסק הראשון." },
  { emoji: "🍑", short: "משמש ואפרסקים", long: "עונת הפירות הקיציים: משמש, אפרסקים, שזיפים ותאנים ראשונות. הקציר מסתיים והשדות מתייבשים לצבע זהוב." },
  { emoji: "🍉", short: "אבטיח, תאנים וענבים", long: "עונת האבטיח והתאנים, והענבים הראשונים מבשילים בכרמי הרי יהודה." },
  { emoji: "🍇", short: "ענבים ותאנים", long: "הענבים מבשילים בכרמי הרי יהודה, התאנים בשיאן, ומגיעה עונת הצבר." },
  { emoji: "🍇", short: "בציר הענבים", long: "הבציר בכרמי הרי יהודה, הרימונים והתמרים מבשילים, ומתכוננים לראש השנה." },
  { emoji: "🍎", short: "רימונים ותחילת המסיק", long: "רימונים, תמרים ואתרוגים, תחילת מסיק הזיתים, ובחצי השני של החודש מחכים לגשמים הראשונים ולחריש." },
  { emoji: "🫒", short: "מסיק הזיתים", long: "מסיק הזיתים בשיאו, זריעת החיטה אחרי הגשמים הראשונים, ותחילת עונת הקלמנטינות והתפוזים." },
  { emoji: "🍊", short: "תפוזים, נרקיסים וכרכומים", long: "ההדרים מבשילים בפרדסים, מסיק הזיתים מסתיים, והחיטה שנזרעה מכסה את השדות בירוק רך. בהרים פורחים נרקיסים וכרכומים, בשיפולים הסתוניות והאירוסים הראשונים, ורקפות מתחילות לצוץ.",
    spots: [
      "כרכומים: דרך המשלטים בהרי יהודה וחורבת עקד בשפלה",
      "שדות חיטה ירוקים ונוף פתוח: עמק האלה",
    ],
  },
];

export function seasonOfMonth(monthIndex: number): Season {
  return SEASONS[((Math.trunc(monthIndex) % 12) + 12) % 12];
}

// ── Weather (Open-Meteo, free, no key; fetched by the site's server, see weather.functions.ts) ──

export type WeatherNow = {
  temp: number;
  feels: number | null;
  code: number;
  isDay: boolean;
  rainChance: number | null;
};

export function weatherUrl(lat: number = GLANCE_PLACE.lat, lon: number = GLANCE_PLACE.lon): string {
  const q = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: "temperature_2m,apparent_temperature,weather_code,is_day",
    daily: "precipitation_probability_max",
    timezone: "Asia/Jerusalem",
    forecast_days: "1",
  });
  return `https://api.open-meteo.com/v1/forecast?${q.toString()}`;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Reads an Open-Meteo answer. Null when the answer is not what we expect (the strip then shows no weather). */
export function parseOpenMeteo(json: unknown): WeatherNow | null {
  const cur = (json as { current?: Record<string, unknown> } | null)?.current;
  if (!cur || typeof cur !== "object") return null;
  const temp = num(cur.temperature_2m);
  const code = num(cur.weather_code);
  if (temp === null || code === null) return null;
  const feels = num(cur.apparent_temperature);
  const rainList = (json as { daily?: { precipitation_probability_max?: unknown } }).daily?.precipitation_probability_max;
  const rain = Array.isArray(rainList) ? num(rainList[0]) : null;
  return {
    temp: Math.round(temp),
    feels: feels === null ? null : Math.round(feels),
    code,
    isDay: cur.is_day === 0 ? false : true,
    rainChance: rain === null ? null : Math.max(0, Math.min(100, Math.round(rain))),
  };
}

// ── Second source: MET Norway (free, no key; it only asks for a User-Agent that names the site). The server tries it
// when Open-Meteo does not answer, e.g. when many sites on the same hosting address share Open-Meteo's free limit. ──

export function metNoUrl(lat: number = GLANCE_PLACE.lat, lon: number = GLANCE_PLACE.lon): string {
  return `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
}

/** MET Norway symbol name (without _day / _night) -> the nearest WMO code that describeWeather knows. */
const MET_SYMBOL_TO_WMO: Record<string, number> = {
  clearsky: 0,
  fair: 1,
  partlycloudy: 2,
  cloudy: 3,
  fog: 45,
  lightrain: 61,
  rain: 63,
  heavyrain: 65,
  lightrainshowers: 80,
  rainshowers: 81,
  heavyrainshowers: 82,
  lightsleet: 67,
  sleet: 67,
  heavysleet: 67,
  lightsleetshowers: 67,
  sleetshowers: 67,
  heavysleetshowers: 67,
  lightsnow: 71,
  snow: 73,
  heavysnow: 75,
  lightsnowshowers: 85,
  snowshowers: 85,
  heavysnowshowers: 86,
};

/** "partlycloudy_day" -> { code: 2, isDay: true }. Thunder in any form = 95; an unknown name = code 4 (shown as "changing weather"). */
export function metSymbolToWmo(symbol: string): { code: number; isDay: boolean } {
  const isDay = !/_night$/.test(symbol);
  const base = symbol.replace(/_(day|night|polartwilight)$/, "");
  if (base.includes("thunder")) return { code: 95, isDay };
  return { code: MET_SYMBOL_TO_WMO[base] ?? 4, isDay };
}

/** Reads a MET Norway "compact" answer (first hour). No feels-like and no rain chance in this answer, so both stay null. */
export function parseMetNo(json: unknown): WeatherNow | null {
  const list = (json as { properties?: { timeseries?: unknown } } | null)?.properties?.timeseries;
  if (!Array.isArray(list) || list.length === 0) return null;
  const data = (list[0] as { data?: Record<string, unknown> } | null)?.data;
  if (!data || typeof data !== "object") return null;
  const temp = num((data.instant as { details?: Record<string, unknown> } | undefined)?.details?.air_temperature);
  if (temp === null) return null;
  const sym = (key: string) =>
    ((data[key] as { summary?: { symbol_code?: unknown } } | undefined)?.summary?.symbol_code) as unknown;
  const symbol = [sym("next_1_hours"), sym("next_6_hours"), sym("next_12_hours")].find(
    (v): v is string => typeof v === "string" && v.length > 0,
  );
  if (!symbol) return null;
  const { code, isDay } = metSymbolToWmo(symbol);
  return { temp: Math.round(temp), feels: null, code, isDay, rainChance: null };
}

/** WMO weather code -> emoji + Hebrew words. */
export function describeWeather(code: number, isDay: boolean = true): { emoji: string; text: string } {
  if (code === 0) return { emoji: isDay ? "☀️" : "🌙", text: "שמיים בהירים" };
  if (code === 1) return { emoji: isDay ? "🌤️" : "🌙", text: "בהיר ברובו" };
  if (code === 2) return { emoji: isDay ? "⛅" : "☁️", text: "מעונן חלקית" };
  if (code === 3) return { emoji: "☁️", text: "מעונן" };
  if (code === 45 || code === 48) return { emoji: "🌫️", text: "ערפל" };
  if (code >= 51 && code <= 57) return { emoji: "🌦️", text: "טפטוף" };
  if (code === 61) return { emoji: "🌧️", text: "גשם קל" };
  if (code === 63) return { emoji: "🌧️", text: "גשם" };
  if (code === 65) return { emoji: "🌧️", text: "גשם חזק" };
  if (code === 66 || code === 67) return { emoji: "🌧️", text: "גשם קפוא" };
  if ((code >= 71 && code <= 75) || code === 77) return { emoji: "❄️", text: "שלג" };
  if (code === 80) return { emoji: "🌦️", text: "ממטרים קלים" };
  if (code === 81) return { emoji: "🌦️", text: "ממטרים" };
  if (code === 82) return { emoji: "⛈️", text: "ממטרים חזקים" };
  if (code === 85 || code === 86) return { emoji: "❄️", text: "ממטרי שלג" };
  if (code === 95) return { emoji: "⛈️", text: "סופת רעמים" };
  if (code === 96 || code === 99) return { emoji: "⛈️", text: "סופת רעמים וברד" };
  return { emoji: "🌤️", text: "מזג אוויר משתנה" };
}
