// Pure logic of the status designer (/admin/status-designer): ready layouts for WhatsApp-status images,
// the "free dates" chips written with Hebrew-LETTER dates, and small geometry / text helpers.
// Nothing here touches the DOM, so it is unit-tested (status-designer.test.ts). The drawing itself is in status-canvas.ts.
import { hebrewNumeral } from "./hebrew-date";

export type StatusTemplate = "dates" | "photo" | "frame" | "arch" | "text";
export type StatusPaletteKey = "cream" | "blush" | "sage" | "forest";
export type StatusFormat = "status" | "square";
export type StatusFont = "tlv" | "clean";

export const STATUS_FORMATS: Record<StatusFormat, { label: string; w: number; h: number }> = {
  status: { label: "סטטוס 1080×1920", w: 1080, h: 1920 },
  square: { label: "פוסט מרובע 1080×1080", w: 1080, h: 1080 },
};

export const STATUS_TEMPLATES: { key: StatusTemplate; label: string; hint: string; usesDates: boolean; usesPhoto: boolean }[] = [
  { key: "dates", label: "תאריכים פנויים", hint: "כותרת ותאריכים בעברית, עם תמונה בקשת", usesDates: true, usesPhoto: true },
  { key: "photo", label: "תמונה מלאה", hint: "הטקסט על גבי התמונה", usesDates: true, usesPhoto: true },
  { key: "frame", label: "מסגרת", hint: "תמונה ממוסגרת וכותרת", usesDates: false, usesPhoto: true },
  { key: "arch", label: "קשת", hint: "תמונה בקשת וכותרת", usesDates: false, usesPhoto: true },
  { key: "text", label: "טקסט בלבד", hint: "הודעה על רקע צבעוני, בלי תמונה", usesDates: true, usesPhoto: false },
];

/** Palettes are written as theme TOKENS (CSS variable names), resolved to real colours at draw time. */
export type PaletteTokens = { bg: string; fg: string; accent: string; chip: string };
export const STATUS_PALETTES: Record<StatusPaletteKey, { label: string; tokens: PaletteTokens }> = {
  cream: { label: "קרם", tokens: { bg: "--cream", fg: "--ink", accent: "--sand-deep", chip: "--card" } },
  blush: { label: "ורוד עדין", tokens: { bg: "--bone", fg: "--ink", accent: "--sand-deep", chip: "--cream" } },
  sage: { label: "מרווה", tokens: { bg: "--sand", fg: "--ink", accent: "--card", chip: "--cream" } },
  forest: { label: "ירוק כהה", tokens: { bg: "--ink", fg: "--cream", accent: "--bone", chip: "--ink-soft" } },
};

export type StatusPhotoCfg = { src: string; zoom: number; x: number; y: number };

export type StatusDesign = {
  template: StatusTemplate;
  palette: StatusPaletteKey;
  font: StatusFont;
  format: StatusFormat;
  title: string;
  subtitle: string;
  footer: string;
  badge: string;
  showLogo: boolean;
  showPhoto: boolean;
  /** 70-130, percent of the template's own title size */
  titleSize: number;
  photo: StatusPhotoCfg;
  /** ISO dates (yyyy-mm-dd), sorted */
  dates: string[];
};

/** A prop photo from the public catalog (a lantern): the default sample picture is never a photo of a person. */
export const DEFAULT_PHOTO_SRC = "/catalog-images/140.jpg";
export const BRAND_WORDMARK = "SWEET BABY";

export const DEFAULT_DESIGN: StatusDesign = {
  template: "dates",
  palette: "cream",
  font: "tlv",
  format: "status",
  title: "תאריכים פנויים לצילומים",
  subtitle: "לצילומי ניו בורן ומשפחה בסטודיו",
  footer: "לקביעה: 054-8529277",
  badge: "מקומות אחרונים",
  showLogo: true,
  showPhoto: true,
  titleSize: 100,
  photo: { src: DEFAULT_PHOTO_SRC, zoom: 1, x: 50, y: 50 },
  dates: [],
};

export type StatusIdea = { label: string; title: string; subtitle: string; template: StatusTemplate; badge: string };
export const STATUS_IDEAS: StatusIdea[] = [
  { label: "תאריכים פנויים", title: "תאריכים פנויים לצילומים", subtitle: "לצילומי ניו בורן ומשפחה בסטודיו", template: "dates", badge: "מקומות אחרונים" },
  { label: "התפנה תאריך", title: "התפנה תאריך", subtitle: "מי שרוצה לתפוס מקום, אני כאן", template: "dates", badge: "התפנה" },
  { label: "השכרת אביזרים", title: "השכרת אביזרים לצילומים", subtitle: "מאות אביזרים לבחירה, איסוף והחזרה בסטודיו", template: "photo", badge: "" },
  { label: "טיפ לצילומים", title: "טיפ קטן לצילומי ניו בורן", subtitle: "מחממים את החדר כדי שהתינוק ירגיש נעים", template: "frame", badge: "" },
  { label: "תודה", title: "תודה על האמון", subtitle: "שמחים ללוות אתכם ברגעים הכי מרגשים", template: "arch", badge: "" },
  { label: "הודעה", title: "הודעה חשובה", subtitle: "פרטים בהודעה פרטית", template: "text", badge: "" },
];

export function applyIdea(d: StatusDesign, idea: StatusIdea): StatusDesign {
  return { ...d, title: idea.title, subtitle: idea.subtitle, template: idea.template, badge: idea.badge };
}

export function templateInfo(key: StatusTemplate) {
  return STATUS_TEMPLATES.find((t) => t.key === key) ?? STATUS_TEMPLATES[0];
}

// ───────────────────────── dates (Hebrew letters) ─────────────────────────

/** Sunday-first weekday letters, as on a Hebrew calendar. */
export const DAY_LETTER = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "שבת"];

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Noon UTC of an ISO date, so formatting in any time zone from UTC-12 to UTC+11 stays on the same day. */
function noon(iso: string): Date {
  return new Date(`${iso}T12:00:00Z`);
}

/** Today's date in Israel as yyyy-mm-dd. */
export function israelTodayISO(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** 0 = Sunday ... 6 = Shabbat. */
export function weekdayOf(iso: string): number {
  return noon(iso).getUTCDay();
}

export function weekdayLetter(iso: string): string {
  return DAY_LETTER[weekdayOf(iso)] ?? "";
}

/** Hebrew day and month in LETTERS, no year: "ט״ז בכסלו". Empty string for an unreadable date. */
export function hebrewDayMonth(iso: string): string {
  if (!ISO.test(iso)) return "";
  const d = noon(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("he-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric" }).formatToParts(d);
    const day = Number(parts.find((p) => p.type === "day")?.value);
    const month = parts.find((p) => p.type === "month")?.value ?? "";
    if (!day || !month) return "";
    return `${hebrewNumeral(day)} ב${month}`;
  } catch {
    return "";
  }
}

export type DateChip = { iso: string; weekday: string; dayMonth: string; label: string };

/** One chip: weekday letter + Hebrew-letter date. label = "יום ג׳ · ט״ז בכסלו". */
export function dateChip(iso: string): DateChip {
  const weekday = weekdayLetter(iso);
  const dayMonth = hebrewDayMonth(iso);
  const dayName = weekdayOf(iso) === 6 ? "שבת" : `יום ${weekday}`;
  return { iso, weekday: dayName, dayMonth, label: [dayName, dayMonth].filter(Boolean).join(" · ") };
}

/**
 * The days of a month the owner may offer, without Shabbat: offset 0 = the rest of this month (after today),
 * 1 = the whole next month. Friday stays selectable.
 */
export function monthDays(todayIso: string, offset: number): string[] {
  if (!ISO.test(todayIso)) return [];
  const [y, m] = todayIso.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + offset, 1, 12));
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0, 12)).getUTCDate();
  const out: string[] = [];
  for (let day = 1; day <= count; day++) {
    const dt = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day, 12));
    const iso = dt.toISOString().slice(0, 10);
    if (iso <= todayIso || dt.getUTCDay() === 6) continue;
    out.push(iso);
  }
  return out;
}

/** The pre-selected dates: Sunday to Thursday, not already booked. */
export function freeSundayToThursday(days: string[], booked: string[]): string[] {
  const taken = new Set(booked);
  return days.filter((iso) => !taken.has(iso) && weekdayOf(iso) <= 4);
}

/** Add or remove a date; the result is unique and sorted. */
export function toggleDate(dates: string[], iso: string): string[] {
  return dates.includes(iso) ? dates.filter((x) => x !== iso) : [...dates, iso].sort();
}

/** How many chips fit on one image. */
export function maxChips(format: StatusFormat): number {
  return format === "status" ? 12 : 9;
}

/** Sorted, unique, readable, no Shabbat, and no more than fit the chosen format. */
export function chipsForDesign(dates: string[], format: StatusFormat): DateChip[] {
  const seen = new Set<string>();
  const clean = dates
    .filter((iso) => ISO.test(iso) && !seen.has(iso) && (seen.add(iso), true))
    .filter((iso) => weekdayOf(iso) !== 6)
    .sort();
  return clean.slice(0, maxChips(format)).map(dateChip);
}

/** Columns of the chip grid. Few dates are drawn big in two columns, many in three. */
export function chipColumns(count: number, format: StatusFormat): number {
  if (count <= 1) return 1;
  if (format === "square") return count <= 4 ? 2 : 3;
  return count <= 8 ? 2 : 3;
}

/** The text that goes with the picture when it is posted: title, subtitle, the dates line and the footer. */
export function statusCaption(d: StatusDesign): string {
  const dates = chipsForDesign(d.dates, d.format)
    .map((c) => c.label)
    .join(" | ");
  return [d.title, d.subtitle, dates, d.footer].map((s) => s.trim()).filter(Boolean).join("\n");
}

// ───────────────────────── text and geometry ─────────────────────────

/** Greedy word wrap. `measure` returns the width of a string in the final font. Explicit line breaks are kept. */
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      if (para === "" && out.length) out.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && measure(next) > maxWidth) {
        out.push(line);
        line = w;
      } else {
        line = next;
      }
    }
    if (line) out.push(line);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out;
}

/** Largest font size (from `start` down to `min`, step 2) at which the text still fits `maxWidth`. */
export function fitFontSize(widthAt: (size: number) => number, maxWidth: number, start: number, min: number): number {
  let size = start;
  while (size > min && widthAt(size) > maxWidth) size -= 2;
  return Math.max(size, min);
}

/** The part of an image (source pixels) that fills a box like CSS object-fit: cover, with zoom and focus point (0-100). */
export function coverRect(iw: number, ih: number, bw: number, bh: number, zoom = 1, fx = 50, fy = 50) {
  if (!(iw > 0 && ih > 0 && bw > 0 && bh > 0)) return { sx: 0, sy: 0, sw: Math.max(iw, 0), sh: Math.max(ih, 0) };
  const z = Math.min(Math.max(zoom, 1), 4);
  const scale = Math.max(bw / iw, bh / ih) * z;
  const sw = bw / scale;
  const sh = bh / scale;
  const cx = Math.min(Math.max(fx, 0), 100) / 100;
  const cy = Math.min(Math.max(fy, 0), 100) / 100;
  return { sx: (iw - sw) * cx, sy: (ih - sh) * cy, sw, sh };
}

/** A colour with an opacity, for gradients and soft shapes. Understands #rgb, #rrggbb and rgb(); anything else falls back to a neutral dark. */
export function withAlpha(color: string, alpha: number): string {
  const a = Math.min(Math.max(alpha, 0), 1);
  const c = color.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(c);
  if (m) {
    const [r, g, b] = m[1].split("").map((ch) => parseInt(ch + ch, 16));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  m = /^#([0-9a-f]{6})$/i.exec(c);
  if (m) {
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
  if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${a})`;
  return `rgba(0, 0, 0, ${a})`;
}
