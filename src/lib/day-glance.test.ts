import test from "node:test";
import assert from "node:assert/strict";
import {
  SEASONS,
  describeWeather,
  goldenSummary,
  hmToMinutes,
  israelDateIso,
  israelMinutesOfDay,
  monthOfIso,
  metNoUrl,
  metSymbolToWmo,
  parseMetNo,
  parseOpenMeteo,
  seasonOfMonth,
  SPOTS_NOTE,
  sunInfo,
  weatherUrl,
} from "./day-glance";

const between = (hm: string, from: string, to: string) => {
  const m = hmToMinutes(hm);
  return m >= hmToMinutes(from) && m <= hmToMinutes(to);
};

test("sunrise and sunset in Beit Shemesh are right in winter (UTC+2) and in summer (UTC+3)", () => {
  const winter = sunInfo("2026-12-13");
  assert.ok(winter);
  assert.ok(between(winter!.sunrise, "06:15", "06:45"), winter!.sunrise);
  assert.ok(between(winter!.sunset, "16:25", "16:50"), winter!.sunset);
  const summer = sunInfo("2026-06-21");
  assert.ok(summer);
  assert.ok(between(summer!.sunrise, "05:25", "05:50"), summer!.sunrise);
  assert.ok(between(summer!.sunset, "19:35", "20:00"), summer!.sunset);
});

test("the golden hours are exactly one hour from the sun", () => {
  const s = sunInfo("2026-12-13")!;
  assert.equal(hmToMinutes(s.sunset) - hmToMinutes(s.eveningGoldenStart), 60);
  assert.equal(hmToMinutes(s.morningGoldenEnd) - hmToMinutes(s.sunrise), 60);
});

test("the golden hour line follows the time of day", () => {
  const s = { sunrise: "06:30", morningGoldenEnd: "07:30", eveningGoldenStart: "15:40", sunset: "16:40" };
  assert.match(goldenSummary(s, 5 * 60).text, /בבוקר \u206606:30–07:30\u2069/);
  assert.equal(goldenSummary(s, 7 * 60).now, true);
  assert.match(goldenSummary(s, 12 * 60).text, /בערב \u206615:40–16:40\u2069/);
  assert.equal(goldenSummary(s, 16 * 60).now, true);
  assert.match(goldenSummary(s, 18 * 60).text, /מחר בבוקר/);
});

test("Israel date and clock follow Israel time, not the server's", () => {
  // 22:30 UTC on 12 December is 00:30 on 13 December in Israel (winter time)
  const d = new Date("2026-12-12T22:30:00Z");
  assert.equal(israelDateIso(d), "2026-12-13");
  assert.equal(israelMinutesOfDay(d), 30);
  assert.equal(monthOfIso("2026-12-13"), 11);
  assert.equal(monthOfIso("not-a-date"), 0);
});

test("every month has produce text, December is oranges and wheat is in season in spring", () => {
  assert.equal(SEASONS.length, 12);
  for (const s of SEASONS) {
    assert.ok(s.emoji && s.short.length > 3 && s.long.length > 20);
  }
  assert.match(seasonOfMonth(11).short, /תפוזים/);
  assert.match(seasonOfMonth(11).long, /חיטה/);
  assert.match(seasonOfMonth(4).short, /חיטה/);
  assert.equal(seasonOfMonth(12), SEASONS[0]);
  assert.equal(seasonOfMonth(-1), SEASONS[11]);
});

test("an Open-Meteo answer is read, and a wrong answer gives null", () => {
  const ok = parseOpenMeteo({
    current: { temperature_2m: 17.4, apparent_temperature: 15.6, weather_code: 2, is_day: 1 },
    daily: { precipitation_probability_max: [35] },
  });
  assert.deepEqual(ok, { temp: 17, feels: 16, code: 2, isDay: true, rainChance: 35 });
  const night = parseOpenMeteo({ current: { temperature_2m: 9, weather_code: 0, is_day: 0 } });
  assert.deepEqual(night, { temp: 9, feels: null, code: 0, isDay: false, rainChance: null });
  assert.equal(parseOpenMeteo(null), null);
  assert.equal(parseOpenMeteo({}), null);
  assert.equal(parseOpenMeteo({ current: { temperature_2m: "hot", weather_code: 1 } }), null);
});

test("weather codes get Hebrew words and a night moon", () => {
  assert.deepEqual(describeWeather(0, true), { emoji: "☀️", text: "שמיים בהירים" });
  assert.equal(describeWeather(0, false).emoji, "🌙");
  assert.equal(describeWeather(63).text, "גשם");
  assert.equal(describeWeather(95).text, "סופת רעמים");
  assert.equal(describeWeather(73).text, "שלג");
  assert.ok(describeWeather(12345).text.length > 0);
});

test("the weather request asks only for Beit Shemesh and sends nothing about a visitor", () => {
  const u = new URL(weatherUrl());
  assert.equal(u.hostname, "api.open-meteo.com");
  assert.equal(u.searchParams.get("latitude"), "31.747");
  assert.equal(u.searchParams.get("timezone"), "Asia/Jerusalem");
  assert.deepEqual([...u.searchParams.keys()].sort(), ["current", "daily", "forecast_days", "latitude", "longitude", "timezone"]);
});

test("photo spots exist only for the months we have sources for, and are real short lines", () => {
  const withSpots = SEASONS.map((s, i) => [i, s.spots] as const).filter(([, sp]) => sp && sp.length > 0).map(([i]) => i);
  assert.deepEqual(withSpots, [0, 1, 2, 11]); // January, February, March, December
  for (const i of withSpots) {
    for (const line of SEASONS[i].spots!) assert.ok(line.length > 10 && line.length < 90, line);
  }
  assert.match(SEASONS[11].spots!.join(" "), /כרכומים/);
  assert.match(SEASONS[1].spots!.join(" "), /בית גוברין/);
  assert.match(SPOTS_NOTE, /דיווחי פריחה/);
  assert.equal(seasonOfMonth(6).spots, undefined);
});

test("MET Norway answer is read into the same weather shape", () => {
  const ok = parseMetNo({
    properties: {
      timeseries: [
        {
          data: {
            instant: { details: { air_temperature: 14.3 } },
            next_1_hours: { summary: { symbol_code: "partlycloudy_day" }, details: {} },
          },
        },
      ],
    },
  });
  assert.deepEqual(ok, { temp: 14, feels: null, code: 2, isDay: true, rainChance: null });
  // falls back to the longer outlook when there is no 1-hour symbol; night is read from the suffix
  const night = parseMetNo({
    properties: { timeseries: [{ data: { instant: { details: { air_temperature: 8.6 } }, next_6_hours: { summary: { symbol_code: "clearsky_night" } } } }] },
  });
  assert.equal(night?.temp, 9);
  assert.equal(night?.isDay, false);
  assert.equal(night?.code, 0);
  assert.equal(parseMetNo(null), null);
  assert.equal(parseMetNo({ properties: { timeseries: [] } }), null);
  assert.equal(parseMetNo({ properties: { timeseries: [{ data: { instant: { details: {} } } }] } }), null);
  assert.equal(parseMetNo({ properties: { timeseries: [{ data: { instant: { details: { air_temperature: 10 } } } }] } }), null);
});

test("MET Norway symbols map to codes the strip can describe", () => {
  assert.deepEqual(metSymbolToWmo("clearsky_day"), { code: 0, isDay: true });
  assert.deepEqual(metSymbolToWmo("lightrainshowers_night"), { code: 80, isDay: false });
  assert.deepEqual(metSymbolToWmo("heavyrainandthunder"), { code: 95, isDay: true });
  assert.deepEqual(metSymbolToWmo("snowshowersandthunder_day"), { code: 95, isDay: true });
  assert.equal(describeWeather(metSymbolToWmo("somethingnew_day").code, true).text, "מזג אוויר משתנה");
  assert.match(metNoUrl(), /^https:\/\/api\.met\.no\/weatherapi\/locationforecast\/2\.0\/compact\?lat=31\.747&lon=34\.988$/);
});
