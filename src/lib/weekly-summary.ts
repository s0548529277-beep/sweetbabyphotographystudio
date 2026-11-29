// Pure date helpers for the weekly business summary (dates are "YYYY-MM-DD", Israel calendar days).

/** Adds whole days to a "YYYY-MM-DD" date. */
export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Given today (any day), the previous Sunday–Saturday week and the week that starts on this week's Sunday. */
export function weekBounds(today: string): { lastFrom: string; lastTo: string; nextFrom: string; nextTo: string } {
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  const nextFrom = addDaysISO(today, -dow);
  return { lastFrom: addDaysISO(nextFrom, -7), lastTo: addDaysISO(nextFrom, -1), nextFrom, nextTo: addDaysISO(nextFrom, 6) };
}

/** The first birthday ("YYYY-MM-DD") of a child born on the given date; 29 Feb -> 28 Feb. Null when not a date. */
export function firstBirthday(birth: unknown): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(birth ?? ""));
  if (!m) return null;
  const y = Number(m[1]) + 1;
  let day = m[3];
  if (m[2] === "02" && day === "29") day = "28";
  return `${y}-${m[2]}-${day}`;
}
