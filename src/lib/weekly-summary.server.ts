// Weekly business summary + first-birthday drafts (owner request 2026-11-29).
// Once a week, on Sunday from 08:00 Israel time, ONE mail to the owner: last week's done income and expenses,
// new orders / leads, next week's schedule, open balances and upcoming first birthdays.
// The same run prepares a Gmail DRAFT (never sent) to every newborn / outdoor client whose child turns one in the
// next 14 days, using the birth date she filled in the album details (album_birth_date).
import { addDaysISO, firstBirthday, weekBounds } from "@/lib/weekly-summary";

const TO = "m0548529277@gmail.com";
const SITE = "https://sweetbabyphoto.shop";
const STATE_KEY = "weekly_summary_state";
const BDAY_KEY = "birthday_drafts_done";
const BDAY_AHEAD_DAYS = 14;

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const ils = (n: number) => `₪${Math.round(n).toLocaleString("he-IL")}`;
const num = (v: unknown) => (isFinite(Number(v)) ? Number(v) : 0);
const dShort = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;
const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const dayName = (iso: string) => DAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()];

function israelNow(now = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false, weekday: "short" }).formatToParts(now);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, hour: Number(g("hour")) % 24, weekday: g("weekday") };
}

async function readJson<T>(db: any, key: string, fallback: T): Promise<T> {
  try {
    const { data } = await db.from("app_settings").select("value").eq("key", key).maybeSingle();
    return data?.value ? (JSON.parse(data.value) as T) : fallback;
  } catch {
    return fallback;
  }
}
async function writeJson(db: any, key: string, value: unknown) {
  await db.from("app_settings").upsert({ key, value: JSON.stringify(value), updated_at: new Date().toISOString() });
}

type Row = Record<string, any>;
async function rows(db: any, table: string, cols: string, build?: (q: any) => any): Promise<Row[]> {
  try {
    let q = db.from(table).select(cols);
    if (build) q = build(q);
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  } catch (e) {
    console.error(`[SWEETBABY] weekly summary: ${table} read failed`, e);
    return [];
  }
}

type Bday = { id: string; kind: "newborn" | "outdoor"; child: string; parent: string; email: string; phone: string; birth: string; birthday: string };

async function upcomingBirthdays(db: any, today: string, aheadDays: number): Promise<Bday[]> {
  const until = addDaysISO(today, aheadDays);
  const out: Bday[] = [];
  for (const kind of ["newborn", "outdoor"] as const) {
    const table = kind === "newborn" ? "newborn_package_orders" : "outdoor_package_orders";
    const list = await rows(db, table, "id,contact_name,contact_email,contact_phone,album_child_name,album_birth_date", (q) => q.not("album_birth_date", "is", null));
    for (const r of list) {
      const bd = firstBirthday(r.album_birth_date);
      if (!bd || bd < today || bd > until) continue;
      out.push({ id: r.id, kind, child: String(r.album_child_name ?? "").trim(), parent: String(r.contact_name ?? "").trim(), email: String(r.contact_email ?? "").trim(), phone: String(r.contact_phone ?? ""), birth: String(r.album_birth_date).slice(0, 10), birthday: bd });
    }
  }
  return out.sort((a, b) => a.birthday.localeCompare(b.birthday));
}

/** Gmail drafts (not sent) for first birthdays coming up. Each order gets at most one draft. */
export async function prepareBirthdayDrafts(db: any, today: string): Promise<{ created: number; skipped: string[] }> {
  const done = new Set(await readJson<string[]>(db, BDAY_KEY, []));
  const list = await upcomingBirthdays(db, today, BDAY_AHEAD_DAYS);
  const skipped: string[] = [];
  let created = 0;
  const g = await import("@/integrations/google/gmail.server");
  const acc = (await g.resolveGmailAccount(TO)) ?? (await g.resolveGmailAccount());
  if (!acc) return { created: 0, skipped: ["gmail not connected"] };
  const { buildBrandedMailHtml } = await import("@/lib/email-draft-design");
  for (const b of list) {
    if (done.has(b.id)) continue;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email)) {
      skipped.push(`${b.child || b.parent}: אין מייל`);
      continue;
    }
    const first = b.parent.split(/\s+/)[0] || "";
    const child = b.child || "הקטנטן/ה";
    const paras = [
      `היי${first ? ` ${esc(first)}` : ""},`,
      `רציתי לאחל מזל טוב ל${esc(child)} לקראת יום ההולדת הראשון! 🎂`,
      `שנה שלמה עברה מאז שצילמנו את ${esc(child)} בימים הראשונים, ואני עדיין זוכרת את הצילום הזה באהבה.`,
      `אם תרצו לחגוג את גיל שנה עם צילומי סמאש קייק או צילומי גיל שנה בסטודיו, אשמח מאוד לראות אתכם שוב.`,
      `מאחלת המון בריאות ונחת,<br>מיכל`,
    ];
    const inner = paras.map((p) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.8">${p}</p>`).join("");
    const html = buildBrandedMailHtml({ title: `מזל טוב ל${child}!`, innerHtml: inner });
    const text = paras.map((p) => p.replace(/<br>/g, "\n")).join("\n\n");
    const id = await g.createGmailHtmlDraft({ connKey: acc.connKey, fromEmail: acc.email, fromName: "Michal Siboni", to: b.email, subject: `מזל טוב ל${child} לקראת יום ההולדת הראשון 🎂`, html, text });
    if (id) {
      created++;
      done.add(b.id);
    } else skipped.push(`${child}: יצירת הטיוטה נכשלה`);
  }
  await writeJson(db, BDAY_KEY, [...done].slice(-500));
  return { created, skipped };
}

export async function runWeeklyBusinessSummary(opts: { force?: boolean } = {}): Promise<{ sent: boolean; reason?: string; birthdays?: { created: number; skipped: string[] } }> {
  const now = israelNow();
  if (!opts.force && (now.weekday !== "Sun" || now.hour < 8)) return { sent: false, reason: "not_sunday_morning" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as any;
  const { lastFrom, lastTo, nextFrom, nextTo } = weekBounds(now.date);
  const state = await readJson<{ week?: string }>(db, STATE_KEY, {});
  if (!opts.force && state.week === nextFrom) return { sent: false, reason: "already_sent" };

  const inRange = (d: unknown, a: string, b: string) => {
    const s = String(d ?? "").slice(0, 10);
    return s >= a && s <= b;
  };

  // ---- last week: income of work done, expenses
  const [orders, bookings, newborn, outdoor, custom, income, expenses, leads, funnel] = await Promise.all([
    rows(db, "orders", "id,total,status,created_at,scheduled_date,session_date,return_date,contact_name"),
    rows(db, "bookings", "id,price,status,package,created_at,session_date,start_time,end_time,contact_name"),
    rows(db, "newborn_package_orders", "id,total_price,amount_paid,session_date,session_time,contact_name,created_at"),
    rows(db, "outdoor_package_orders", "id,total_price,amount_paid,session_date,session_time,contact_name,package_name,created_at"),
    rows(db, "studio_custom_orders", "*"),
    rows(db, "manual_income", "*"),
    rows(db, "expenses", "*"),
    rows(db, "inquiry_leads", "id,status,created_at,name"),
    rows(db, "funnel_leads", "id,is_hot,created_at"),
  ]);
  const live = (r: Row) => r.status !== "cancelled";
  const propsDone = orders.filter((o) => live(o) && inRange(o.return_date ?? o.scheduled_date ?? o.session_date, lastFrom, lastTo));
  const studioDone = bookings.filter((b) => live(b) && b.package !== "newborn" && inRange(b.session_date, lastFrom, lastTo));
  const nbDone = newborn.filter((n) => inRange(n.session_date, lastFrom, lastTo));
  const odDone = outdoor.filter((n) => inRange(n.session_date, lastFrom, lastTo));
  const csDone = custom.filter((n) => inRange(n.session_date, lastFrom, lastTo));
  const manual = income.filter((m) => inRange(m.received_on, lastFrom, lastTo));
  const exp = expenses.filter((e) => inRange(e.spent_on, lastFrom, lastTo));
  const sum = (list: Row[], f: string) => list.reduce((s, r) => s + num(r[f]), 0);
  const lines = [
    { label: "השכרת אביזרים", n: propsDone.length, v: sum(propsDone, "total") },
    { label: "השכרת סטודיו", n: studioDone.length, v: sum(studioDone, "price") },
    { label: "צילומי ניו בורן", n: nbDone.length, v: sum(nbDone, "total_price") },
    { label: "צילומי חוץ", n: odDone.length, v: sum(odDone, "total_price") },
    { label: "סטודיו מותאם", n: csDone.length, v: sum(csDone, "total_price") },
    { label: "הכנסות ידניות", n: manual.length, v: sum(manual, "amount") },
  ].filter((l) => l.n > 0);
  const incomeTotal = lines.reduce((s, l) => s + l.v, 0);
  const expTotal = sum(exp, "amount");

  // ---- last week: what came in
  const created = (list: Row[]) => list.filter((r) => inRange(new Date(r.created_at ?? 0).toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" }), lastFrom, lastTo));
  const newOrders = created(orders).filter(live).length;
  const newBookings = created(bookings).filter((b) => live(b) && b.package !== "newborn").length;
  const newPackages = created(newborn).length + created(outdoor).length;
  const newLeads = created(leads);
  const closedLeads = newLeads.filter((l) => l.status === "booked").length;
  const newFunnel = created(funnel);
  const hotFunnel = newFunnel.filter((f) => f.is_hot).length;

  // ---- next week: schedule
  type Item = { date: string; time: string; text: string };
  const sched: Item[] = [];
  for (const b of bookings) if (live(b) && b.package !== "newborn" && inRange(b.session_date, nextFrom, nextTo)) sched.push({ date: b.session_date, time: String(b.start_time ?? "").slice(0, 5), text: `סטודיו · ${b.contact_name ?? ""}${b.status === "pending" ? " (ממתין למקדמה)" : ""}` });
  for (const n of newborn) if (inRange(n.session_date, nextFrom, nextTo)) sched.push({ date: n.session_date, time: String(n.session_time ?? "").slice(0, 5), text: `ניו בורן · ${n.contact_name ?? ""}` });
  for (const n of outdoor) if (inRange(n.session_date, nextFrom, nextTo)) sched.push({ date: n.session_date, time: String(n.session_time ?? "").slice(0, 5), text: `צילומי חוץ · ${n.contact_name ?? ""}` });
  for (const n of custom) if (inRange(n.session_date, nextFrom, nextTo)) sched.push({ date: n.session_date, time: String(n.start_time ?? n.session_time ?? "").slice(0, 5), text: `סטודיו מותאם · ${n.contact_name ?? ""}` });
  for (const o of orders) if (live(o) && inRange(o.scheduled_date ?? o.session_date, nextFrom, nextTo)) sched.push({ date: String(o.scheduled_date ?? o.session_date).slice(0, 10), time: "", text: `איסוף אביזרים · ${o.contact_name ?? ""}` });
  sched.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

  // ---- open balances (shoot already took place)
  const owing = [...newborn, ...outdoor]
    .filter((r) => r.session_date && String(r.session_date).slice(0, 10) <= now.date && num(r.total_price) - num(r.amount_paid) > 0)
    .map((r) => ({ name: r.contact_name, left: num(r.total_price) - num(r.amount_paid) }))
    .sort((a, b) => b.left - a.left);
  const owingTotal = owing.reduce((s, o) => s + o.left, 0);

  // ---- first birthdays (next 30 days) + drafts
  const bdays = await upcomingBirthdays(db, now.date, 30);
  const bdayResult = await prepareBirthdayDrafts(db, now.date).catch((e) => ({ created: 0, skipped: [String(e?.message ?? e)] }));

  // ---- the mail
  const h = (t: string) => `<h3 style="margin:22px 0 8px;font-size:17px;color:#4a2f26;border-bottom:1px solid #e3d6c4;padding-bottom:4px">${t}</h3>`;
  const li = (t: string) => `<li style="margin:4px 0">${t}</li>`;
  const tile = (label: string, value: string, color: string) => `<td style="padding:6px"><div style="background:#fff;border:1px solid #e9dccb;border-radius:12px;padding:10px;text-align:center"><div style="font-size:12px;color:#7a6a5c">${label}</div><div style="font-size:20px;font-weight:700;color:${color}">${value}</div></div></td>`;
  const parts: string[] = [];
  parts.push(`<p style="margin:0 0 6px;font-size:14px;color:#7a6a5c">שבוע שעבר: ${dShort(lastFrom)}–${dShort(lastTo)} · השבוע: ${dShort(nextFrom)}–${dShort(nextTo)}</p>`);
  parts.push(`<table role="presentation" width="100%" style="border-collapse:collapse;table-layout:fixed"><tr>${tile("הכנסות (מה שבוצע)", ils(incomeTotal), "#2d6a3e")}${tile("הוצאות", ils(expTotal), "#a3412e")}${tile("נשאר", ils(incomeTotal - expTotal), "#4a2f26")}</tr></table>`);
  parts.push(h("💰 הכנסות בשבוע שעבר"));
  parts.push(lines.length ? `<ul style="padding:0 18px;margin:0">${lines.map((l) => li(`${l.label}: <b>${ils(l.v)}</b> (${l.n})`)).join("")}</ul>` : `<p style="margin:0">לא נרשמו הכנסות.</p>`);
  parts.push(h("📥 מה נכנס בשבוע שעבר"));
  parts.push(`<ul style="padding:0 18px;margin:0">${[
    li(`הזמנות אביזרים חדשות: <b>${newOrders}</b>`),
    li(`הזמנות סטודיו חדשות: <b>${newBookings}</b>`),
    li(`לקוחות צילום חדשות (ניו בורן / חוץ): <b>${newPackages}</b>`),
    li(`פניות ולידים: <b>${newLeads.length + newFunnel.length}</b>${hotFunnel ? ` (מתוכם ${hotFunnel} חמים)` : ""}${closedLeads ? ` · נסגרו: ${closedLeads}` : ""}`),
  ].join("")}</ul>`);
  parts.push(h(`📅 השבוע (${sched.length})`));
  parts.push(sched.length ? `<ul style="padding:0 18px;margin:0">${sched.map((s) => li(`יום ${dayName(s.date)} ${dShort(s.date)}${s.time ? ` · <span dir="ltr">${esc(s.time)}</span>` : ""} — ${esc(s.text)}`)).join("")}</ul>` : `<p style="margin:0">אין עדיין צילומים או השכרות השבוע.</p>`);
  if (owing.length) {
    parts.push(h(`💳 יתרות פתוחות (${ils(owingTotal)})`));
    parts.push(`<ul style="padding:0 18px;margin:0">${owing.slice(0, 10).map((o) => li(`${esc(o.name)} — ${ils(o.left)}`)).join("")}${owing.length > 10 ? li(`ועוד ${owing.length - 10}`) : ""}</ul>`);
  }
  if (bdays.length) {
    parts.push(h("🎂 ימי הולדת ראשונים בקרוב"));
    parts.push(`<ul style="padding:0 18px;margin:0">${bdays.map((b) => li(`${esc(b.child || "תינוק/ת")} (${esc(b.parent)}) — ${dShort(b.birthday)}${b.email ? "" : " · אין מייל"}`)).join("")}</ul>`);
  }
  if (bdayResult.created) parts.push(`<p style="margin:10px 0 0;font-size:14px">✍️ הוכנו ${bdayResult.created} טיוטות ברכה ביומן הטיוטות שלך ב-Gmail (לא נשלחו).</p>`);
  parts.push(`<p style="margin:18px 0 0;font-size:13px"><a href="${SITE}/admin/finance" style="color:#a3412e">לדוח הכספים המלא</a></p>`);

  const { buildStudioMailHtml } = await import("@/lib/email-draft-design");
  const html = buildStudioMailHtml({ title: "📊 הסיכום השבועי של העסק", innerHtml: `<div style="font-size:15px;line-height:1.7">${parts.join("")}</div>` });
  const { sendGmailDetailed } = await import("@/integrations/google/gmail.server");
  const res = await sendGmailDetailed({ to: TO, subject: `📊 סיכום שבועי — ${dShort(lastFrom)}–${dShort(lastTo)}`, html, fromName: "Sweetbaby · סיכום שבועי" });
  if (!res.ok) return { sent: false, reason: "send_failed", birthdays: bdayResult };
  await writeJson(db, STATE_KEY, { week: nextFrom, at: new Date().toISOString() });
  return { sent: true, birthdays: bdayResult };
}
