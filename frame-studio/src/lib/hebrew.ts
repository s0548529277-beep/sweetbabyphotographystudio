import { HDate, HebrewCalendar, Location, Zmanim, flags, gematriya } from '@hebcal/core';

// כל התאריכים העבריים במערכת נכתבים באותיות עבריות בלבד, בלי ספרות.

export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}
export function toISO(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function todayISO(): string {
  return toISO(new Date());
}
export function addDaysISO(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}
export function diffDays(aISO: string, bISO: string): number {
  return Math.round((parseISO(aISO).getTime() - parseISO(bISO).getTime()) / 86400000);
}

const MONTHS_HE: Record<string, string> = {
  Nisan: 'ניסן', Iyyar: 'אייר', Sivan: 'סיוון', Tamuz: 'תמוז', Av: 'אב', Elul: 'אלול',
  Tishrei: 'תשרי', Cheshvan: 'חשוון', Kislev: 'כסלו', Tevet: 'טבת', "Sh'vat": 'שבט',
  Adar: 'אדר', 'Adar I': 'אדר א׳', 'Adar II': 'אדר ב׳',
};

/** "י״ט בכסלו" */
export function hebDay(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  const h = new HDate(d);
  const month = MONTHS_HE[h.getMonthName()] ?? h.getMonthName();
  return `${gematriya(h.getDate())} ב${month}`;
}
/** "י״ט בכסלו תשפ״ז" */
export function hebFull(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return `${hebDay(d)} ${gematriya(new HDate(d).getFullYear())}`;
}
/** "יום ראשון" */
export function weekdayHe(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת'][d.getDay()];
}
/** "יום ראשון, י״ט בכסלו" (בלי תאריך לועזי במספרים) */
export function niceHebrewDay(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return `${weekdayHe(d)}, ${hebDay(d)}`;
}
/** תאריך לועזי קצר: 29.11 */
export function shortGreg(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return `${d.getDate()}.${d.getMonth() + 1}`;
}
export function fullGreg(date: Date | string): string {
  const d = typeof date === 'string' ? parseISO(date) : date;
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

function loc(lat = 31.7469, lon = 34.9886, tz = 'Asia/Jerusalem') {
  return new Location(lat, lon, false, tz, 'x', 'IL');
}

export interface DayCheck {
  shabbat: boolean;
  erevShabbat: boolean;
  holiday?: string;
  erevHoliday?: string;
  candleLighting?: string;
  havdalah?: string;
  sunset?: string;
  /** האם שעת הצילום המתוכננת נכנסת לשבת / חג / ערב עם כניסה */
  conflict?: string;
}

const hm = (d: Date | null | undefined) =>
  d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : undefined;

/** בדיקת שבת וחג לתאריך, כולל זמני כניסה ויציאה לפי מיקום */
export function checkDay(iso: string, time?: string, lat?: number, lon?: number, tz?: string): DayCheck {
  const date = parseISO(iso);
  const L = loc(lat, lon, tz);
  const out: DayCheck = { shabbat: date.getDay() === 6, erevShabbat: date.getDay() === 5 };
  const z = new Zmanim(L, date, false);
  out.sunset = hm(z.sunset());
  const events = HebrewCalendar.calendar({
    start: date, end: date, location: L, candlelighting: true, il: true, sedrot: false,
  });
  for (const e of events) {
    const f = e.getFlags();
    const text = e.render('he').replace(/[֑-ׇ]/g, '');
    if (text.startsWith('הדלקת נרות')) out.candleLighting = text.split(': ')[1];
    else if (text.startsWith('הבדלה')) out.havdalah = text.split(': ')[1];
    else if (f & flags.CHAG) out.holiday = text;
  }
  const next = new Date(date); next.setDate(next.getDate() + 1);
  const evNext = HebrewCalendar.calendar({ start: next, end: next, il: true, location: L });
  for (const e of evNext) {
    if (e.getFlags() & flags.CHAG) out.erevHoliday = e.render('he').replace(/[֑-ׇ]/g, '');
  }
  if (out.shabbat) out.conflict = 'שבת קודש';
  else if (out.holiday) out.conflict = out.holiday;
  else if (time && (out.erevShabbat || out.erevHoliday) && out.candleLighting) {
    if (time >= out.candleLighting) out.conflict = `אחרי הדלקת נרות (${out.candleLighting})`;
    else {
      const [h, m] = time.split(':').map(Number);
      const [ch, cm] = out.candleLighting.split(':').map(Number);
      if (h * 60 + m > ch * 60 + cm - 90) out.conflict = `קרוב מאוד להדלקת נרות (${out.candleLighting})`;
    }
  } else if (!time && (out.erevShabbat || out.erevHoliday) && out.candleLighting) {
    // ללא שעה: רק מידע
  }
  return out;
}

/** גיל בחודשים וימים בין תאריכים לועזיים */
export function ageMonths(birthISO: string, onISO = todayISO()): number {
  const b = parseISO(birthISO), t = parseISO(onISO);
  return (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth()) - (t.getDate() < b.getDate() ? 1 : 0);
}
