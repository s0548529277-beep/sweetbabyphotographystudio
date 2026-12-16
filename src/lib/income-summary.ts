// "כמה נכנס" on the main admin page, as ROWS: every order / booking / package / manual income that makes up the big number,
// tagged with its business line and its client. The totals of the page are summed from these rows, so the client list that opens
// when she taps a figure always adds up to that figure (owner, 2026-12-15: "מפרט איזה לקוחות בדיוק הוא חישב שם").
//
// Two lists come out of the same rules (src/lib/income-done.ts):
//   done     = work that already HAPPENED in the chosen period (this is what "כמה נכנס" counts)
//   upcoming = work that is booked / reserved in the chosen period but did not happen yet ("צפוי עד סוף החודש")
// Pure and dependency-free, so the page and the tests share it.
import { isBookingDone, isPackageCounted, isPropsOrderDone, israelToday, packageAmount } from "./income-done";

export type IncomePeriod = "month" | "year" | "all";
export type IncomeLine = "packages" | "props" | "studio" | "other";

export const INCOME_LINE_LABELS: Record<IncomeLine, string> = {
  packages: "חבילות צילום",
  props: "אביזרים",
  studio: "סטודיו",
  other: "צילומים אחרים והכנסות ידניות",
};

export type IncomeRow = {
  id: string;
  line: IncomeLine;
  /** client name as saved on the order ("" when none: the list shows "ללא שם לקוח") */
  client: string;
  /** what it was: "השכרת אביזרים", "חבילת ניו בורן", "צילומי חוץ · קסם" ... */
  title: string;
  /** the day the work happens (YYYY-MM-DD); "" for manual income without a date */
  date: string;
  amount: number;
  /** a props order still waiting for the owner's approval (only on upcoming rows) */
  pending?: boolean;
};

export type IncomeSource = {
  orders: any[];
  bookings: any[];
  newborn: any[];
  outdoor: any[];
  studioCustom: any[];
  manual: any[];
};

export type IncomeResult = {
  done: IncomeRow[];
  upcoming: IncomeRow[];
  /** booked work with no usable date: not counted anywhere until it gets one (shown as a footnote) */
  undated: { count: number; amount: number };
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown): string => String(v ?? "").slice(0, 10);
const validDay = (v: unknown): boolean => DAY.test(day(v));
const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const name = (v: unknown): string => String(v ?? "").trim();

/** Is `dateStr` inside the chosen period (this month / this year / always), by Israel's calendar. */
export function inIncomePeriod(dateStr: string | null | undefined, period: IncomePeriod, now: Date = new Date()): boolean {
  if (period === "all") return true;
  if (!dateStr) return false;
  const d = day(dateStr);
  const today = israelToday(now);
  return period === "year" ? d.startsWith(today.slice(0, 4)) : d.startsWith(today.slice(0, 7));
}

export function buildIncome(src: Partial<IncomeSource> | null | undefined, period: IncomePeriod, now: Date = new Date()): IncomeResult {
  const done: IncomeRow[] = [];
  const upcoming: IncomeRow[] = [];
  const undated = { count: 0, amount: 0 };
  const s = src ?? {};

  /** Sort a booked row into done / upcoming / undated. */
  const place = (row: IncomeRow, isDone: boolean, hasDate: boolean) => {
    if (isDone) done.push(row);
    else if (hasDate) upcoming.push(row);
    else {
      undated.count += 1;
      undated.amount += row.amount;
    }
  };

  // Props orders: the period follows the order's scheduled date, "done" follows the return (income-done.ts).
  for (const o of s.orders ?? []) {
    if (o.status === "cancelled") continue;
    if (!inIncomePeriod(o.scheduled_date ?? o.created_at, period, now)) continue;
    const workDate = o.return_date ?? o.scheduled_date ?? o.session_date ?? null;
    place(
      {
        id: `o-${o.id}`,
        line: "props",
        client: name(o.contact_name),
        title: "השכרת אביזרים",
        date: day(workDate ?? o.created_at),
        amount: num(o.total),
        pending: o.status === "pending",
      },
      isPropsOrderDone(o, now),
      validDay(workDate),
    );
  }

  // Studio rentals and photography bookings. package "newborn" is the studio-blocking mirror of a newborn order (counted below).
  for (const b of s.bookings ?? []) {
    if (b.status === "cancelled" || b.package === "newborn") continue;
    if (!inIncomePeriod(b.session_date ?? b.created_at, period, now)) continue;
    const photography = b.package === "photography";
    place(
      {
        id: `b-${b.id}`,
        line: photography ? "other" : "studio",
        client: name(b.contact_name),
        title: photography ? "צילום" : "השכרת סטודיו",
        date: day(b.session_date ?? b.created_at),
        amount: num(b.price),
      },
      isBookingDone(b, now),
      validDay(b.session_date),
    );
  }

  // Newborn, outdoor and custom-studio packages (the same titles /admin/finance uses).
  const packageLists: Array<[any[] | undefined, string, string]> = [
    [s.newborn, "n", "חבילת ניו בורן"],
    [s.outdoor, "x", "צילומי חוץ"],
    [s.studioCustom, "c", "סטודיו מותאם"],
  ];
  for (const [list, prefix, label] of packageLists) {
    for (const p of list ?? []) {
      if (!inIncomePeriod(p.session_date ?? p.created_at, period, now)) continue;
      const pkg = name(p.package_name);
      place(
        {
          id: `${prefix}-${p.id}`,
          line: "packages",
          client: name(p.contact_name),
          title: prefix === "n" || !pkg ? label : `${label} · ${pkg}`,
          date: day(p.session_date ?? p.created_at),
          amount: packageAmount(p),
        },
        isPackageCounted(p, now),
        validDay(p.session_date),
      );
    }
  }

  // Manual income is money that already arrived: always "done", by the day it was received.
  for (const m of s.manual ?? []) {
    if (!inIncomePeriod(m.received_on, period, now)) continue;
    const title = name(m.title);
    done.push({
      id: `m-${m.id}`,
      line: "other",
      // same convention as /admin/finance: the free-text note holds the client, the title is the fallback
      client: name(m.notes) || title,
      title: title ? `הכנסה ידנית · ${title}` : "הכנסה ידנית",
      date: day(m.received_on),
      amount: num(m.amount),
    });
  }

  return { done, upcoming, undated };
}

export type IncomeTotals = Record<IncomeLine, number> & { total: number };

export function sumIncome(rows: IncomeRow[]): IncomeTotals {
  const t: IncomeTotals = { packages: 0, props: 0, studio: 0, other: 0, total: 0 };
  for (const r of rows) {
    t[r.line] += r.amount;
    t.total += r.amount;
  }
  return t;
}
