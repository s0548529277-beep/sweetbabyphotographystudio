import type { Brand, Client, Photo, Policy, StageNo } from './types';
import { SHOOT_TYPES, STAGES } from './types';
import { addDaysISO, ageMonths, diffDays, hebDay, hebFull, niceHebrewDay, parseISO, shortGreg, todayISO, checkDay, weekdayHe } from './hebrew';
import { MICHAL_OUTDOOR_CONTRACT_ID } from './content';
import type { ShootType } from './types';

// ---------- קישורים וקודים ----------
const HE2LAT: Record<string, string> = {
  א: 'A', ב: 'B', ג: 'G', ד: 'D', ה: 'H', ו: 'V', ז: 'Z', ח: 'H', ט: 'T', י: 'Y', כ: 'K', ך: 'K', ל: 'L', מ: 'M', ם: 'M', נ: 'N',
  ן: 'N', ס: 'S', ע: 'A', פ: 'P', ף: 'P', צ: 'T', ץ: 'T', ק: 'K', ר: 'R', ש: 'S', ת: 'T',
};
export function makeCode(name: string, taken: string[] = []): string {
  const clean = name.replace(/^משפחת\s+/, '').replace(/[^א-תa-zA-Z]/g, '');
  const lat = [...clean].map((ch) => HE2LAT[ch] ?? ch.toUpperCase()).filter((c) => /[A-Z]/.test(c));
  const prefix = (lat.slice(0, 3).join('') || 'CLT').padEnd(3, 'X');
  for (let i = 0; i < 50; i++) {
    const code = `${prefix}-${1000 + Math.floor(Math.random() * 9000)}`;
    if (!taken.includes(code)) return code;
  }
  return `${prefix}-${Date.now() % 10000}`;
}

export function portalUrl(code: string, base?: string): string {
  const b = base ?? (typeof location !== 'undefined' ? location.href.split('#')[0] : '');
  return `${b}#/c/${encodeURIComponent(code)}`;
}

// ---------- כספים ----------
export const paidTotal = (c: Client) => c.payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0);
export const dueTotal = (c: Client) => c.payments.filter((p) => p.status === 'due').reduce((s, p) => s + p.amount, 0);
export const billedTotal = (c: Client) => c.payments.reduce((s, p) => s + p.amount, 0);
export const money = (n: number) => `${Math.round(n).toLocaleString('he-IL')} ₪`;

export function correctionStats(c: Client, policy: Policy) {
  const album = c.corrections.filter((x) => x.albumVersion >= 0);
  const free = c.pkg.freeAlbumCorrections;
  const used = album.length;
  const chargeable = album.filter((x) => x.chargeable);
  return {
    free, used,
    freeLeft: Math.max(0, free - used),
    chargeableCount: chargeable.length,
    chargeableTotal: chargeable.reduce((s, x) => s + x.price, 0),
    price: policy.albumCorrection,
  };
}

// ---------- שלבים ----------
export function stageLabel(n: StageNo | number) { return STAGES.find((s) => s.no === n)?.label ?? ''; }

export function daysSince(ts?: number) { return ts ? Math.floor((Date.now() - ts) / 86400000) : 0; }

// ---------- תזכורות ----------
export type Severity = 'urgent' | 'soon' | 'info';
export interface Reminder {
  id: string;
  clientId: string;
  severity: Severity;
  icon: string;
  title: string;
  sub: string;
  action: string; // לאן לעבור
  kind: string;
}

export interface PhotoStat { total: number; keep: number; hearts: number; pool: number; reject: number; fresh: number }
export function photoStats(photos: Photo[]): Record<string, PhotoStat> {
  const out: Record<string, PhotoStat> = {};
  for (const p of photos) {
    const s = (out[p.clientId] ??= { total: 0, keep: 0, hearts: 0, pool: 0, reject: 0, fresh: 0 });
    s.total++;
    if (p.cull === 'keep' || p.cull === 'maybe') s.keep++;
    if (p.cull === 'reject') s.reject++;
    if (p.cull === 'new') s.fresh++;
    if (p.inSelection) s.pool++;
    if (p.heart) s.hearts++;
  }
  return out;
}

export function buildReminders(clients: Client[], stats: Record<string, PhotoStat>, policy: Policy, brand: Brand): Reminder[] {
  const today = todayISO();
  const out: Reminder[] = [];
  for (const c of clients) {
    if (c.done || c.lead) continue;
    const st = stats[c.id] ?? { total: 0, keep: 0, hearts: 0, pool: 0, reject: 0, fresh: 0 };
    const link = `/clients/${c.id}`;
    const shoot = c.shootDate;
    const dToShoot = shoot ? diffDays(shoot, today) : undefined;

    if (c.stage === 1 && c.contract.sentAt && !c.contract.signedAt) {
      out.push({
        id: `${c.id}-contract`, clientId: c.id, kind: 'contract', icon: '✍️',
        severity: dToShoot !== undefined && dToShoot <= 3 ? 'urgent' : 'soon',
        title: `החוזה של ${c.name} עוד לא נחתם`,
        sub: shoot ? `הצילום ${dToShoot! <= 1 ? (dToShoot === 0 ? 'היום' : 'מחר') : `בעוד ${dToShoot} ימים`}` : 'נשלח וממתין',
        action: link,
      });
    } else if (c.stage === 1 && !c.contract.sentAt) {
      out.push({ id: `${c.id}-sendcontract`, clientId: c.id, kind: 'contract', icon: '📄', severity: 'soon', title: `לשלוח חוזה ל${c.name}`, sub: 'עוד לא נשלח', action: link });
    }
    if (shoot && dToShoot !== undefined && dToShoot >= 0 && dToShoot <= 7) {
      const chk = checkDay(shoot, c.shootTime, brand.lat, brand.lon, brand.tz);
      if (chk.conflict) {
        out.push({ id: `${c.id}-shabbat`, clientId: c.id, kind: 'shabbat', icon: '🕯️', severity: 'urgent', title: `${c.name}: ${chk.shabbat ? 'הצילום חל בשבת קודש' : chk.holiday ? `הצילום חל ב${chk.holiday}` : `הצילום ${chk.conflict}`}`, sub: `${niceHebrewDay(shoot)}${c.shootTime ? ` בשעה ${c.shootTime}` : ''}`, action: link });
      }
    }
    if (c.stage >= 2 && c.stage <= 3 && c.contract.signedAt && !c.questionnaireDoneAt && dToShoot !== undefined && dToShoot <= 7 && dToShoot >= 0) {
      out.push({ id: `${c.id}-q`, clientId: c.id, kind: 'questionnaire', icon: '📝', severity: 'soon', title: `שאלון הפרטים של ${c.name} עוד לא חזר`, sub: `הצילום בעוד ${dToShoot} ימים`, action: link });
    }
    if (c.stage === 3 && shoot && dToShoot !== undefined && dToShoot <= 0 && st.total === 0) {
      out.push({ id: `${c.id}-upload`, clientId: c.id, kind: 'upload', icon: '📤', severity: dToShoot <= -2 ? 'urgent' : 'soon', title: `להעלות את התמונות של ${c.name}`, sub: dToShoot === 0 ? 'הצילום היום' : `הצילום היה לפני ${-dToShoot} ימים`, action: link });
    }
    if (c.stage === 4 && st.fresh + st.keep + st.reject > 0) {
      out.push({ id: `${c.id}-cull`, clientId: c.id, kind: 'cull', icon: '🔎', severity: 'soon', title: `לסנן את התמונות של ${c.name}`, sub: `${st.total} תמונות בגלריה`, action: link });
    }
    if (c.stage === 5) out.push({ id: `${c.id}-send`, clientId: c.id, kind: 'send', icon: '📨', severity: 'soon', title: `לשלוח ל${c.name} את הגלריה לבחירה`, sub: `${st.pool} תמונות מוכנות`, action: link });
    if (c.stage === 6 && c.selectionDeadline) {
      const left = diffDays(c.selectionDeadline, today);
      if (left < 0) out.push({ id: `${c.id}-late`, clientId: c.id, kind: 'late', icon: '⏳', severity: 'urgent', title: `${c.name}: עדיין אין בחירה`, sub: `המועד עבר לפני ${-left} ימים · כדאי לשלוח תזכורת`, action: link });
      else if (left <= policy.reminderDays) out.push({ id: `${c.id}-near`, clientId: c.id, kind: 'late', icon: '⏳', severity: 'soon', title: `${c.name}: נשארו ${left === 0 ? 'שעות' : `${left} ימים`} לבחירה`, sub: `נבחרו ${st.hearts} מתוך ${c.pkg.photosToSelect}`, action: link });
    }
    if (c.stage === 6 && c.selectionDoneAt) {
      out.push({ id: `${c.id}-picked`, clientId: c.id, kind: 'picked', icon: '♥', severity: 'soon', title: `${c.name}: נבחרו ${st.hearts} תמונות`, sub: 'בחירה חדשה · לעריכה', action: link });
    }
    if (c.stage === 7) out.push({ id: `${c.id}-edit`, clientId: c.id, kind: 'edit', icon: '🎨', severity: 'soon', title: `לערוך את התמונות של ${c.name}`, sub: `${st.hearts || st.pool} תמונות נבחרו`, action: link });
    if (c.stage === 8 && c.albumDueDate) {
      const left = diffDays(c.albumDueDate, today);
      out.push({ id: `${c.id}-album`, clientId: c.id, kind: 'album', icon: '▦', severity: left <= 3 ? 'urgent' : 'soon', title: `לעצב את האלבום של ${c.name}`, sub: `להגשה עד ${shortGreg(c.albumDueDate)} · עוד ${left} ימים`, action: link });
    }
    if (c.stage === 9 && c.albumSentAt && !c.albumApprovedAt) {
      const d = daysSince(c.albumSentAt);
      if (d >= 4) out.push({ id: `${c.id}-appr`, clientId: c.id, kind: 'approve', icon: '📖', severity: 'soon', title: `${c.name}: האלבום ממתין לאישור כבר ${d} ימים`, sub: 'כדאי לשלוח תזכורת', action: link });
    }
    const openCorr = c.corrections.filter((x) => x.status === 'open').length;
    if (openCorr) out.push({ id: `${c.id}-corr`, clientId: c.id, kind: 'corrections', icon: '✏️', severity: 'urgent', title: `${c.name}: ${openCorr} תיקונים לאלבום`, sub: 'הלקוחה שלחה הערות', action: link });
    const due = dueTotal(c);
    if (due > 0 && c.stage >= 6) out.push({ id: `${c.id}-pay`, clientId: c.id, kind: 'pay', icon: '₪', severity: 'info', title: `${c.name}: יתרה לתשלום ${money(due)}`, sub: policy.lockDownloadsUntilPaid ? 'ההורדה נעולה עד התשלום' : 'ממתין לתשלום', action: link });
  }
  const order: Record<Severity, number> = { urgent: 0, soon: 1, info: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

// ---------- מחזור חיים ----------
export interface Lifecycle {
  clientId: string;
  name: string;
  kind: 'halaka' | 'smash';
  inMonths: number;
  label: string;
  ageLabel: string;
}
export function lifecycle(clients: Client[]): Lifecycle[] {
  const out: Lifecycle[] = [];
  const today = todayISO();
  for (const c of clients) {
    if (!c.baby.gregorianBirth) continue;
    const m = ageMonths(c.baby.gregorianBirth, today);
    const isBoy = c.baby.gender !== 'girl';
    // יום הולדת ראשון: סביב 10-11 חודשים
    if (m >= 8 && m <= 12 && !clients.some((x) => x.id !== c.id && x.name === c.name && x.type === 'smash')) {
      out.push({ clientId: c.id, name: c.name, kind: 'smash', inMonths: Math.max(0, 12 - m), label: 'יום הולדת ראשון', ageLabel: `${isBoy ? 'בן' : 'בת'} ${m} חודשים` });
    }
    // חלאקה: סביב גיל 3 (לבנים)
    if (isBoy && m >= 28 && m <= 38 && !clients.some((x) => x.id !== c.id && x.name === c.name && x.type === 'halaka')) {
      out.push({ clientId: c.id, name: c.name, kind: 'halaka', inMonths: Math.max(0, 36 - m), label: 'חלאקה', ageLabel: `בן ${Math.floor(m / 12)} ו-${m % 12} חודשים` });
    }
  }
  return out.sort((a, b) => a.inMonths - b.inMonths);
}

// ---------- מילוי משתנים בהודעות ----------
export interface VarCtx { client: Client; brand: Brand; policy: Policy; photos?: PhotoStat; link?: string }

export function buildVars(ctx: VarCtx): Record<string, string> {
  const { client: c, brand, policy } = ctx;
  const link = ctx.link ?? portalUrl(c.code);
  const dl = c.stage <= 5 ? c.selectionDeadline : c.stage >= 8 ? (c.albumSentAt ? addDaysISO(new Date(c.albumSentAt).toISOString().slice(0, 10), c.pkg.albumApprovalDays) : c.albumDueDate) : c.selectionDeadline;
  const first = c.name.replace(/^משפחת\s+/, 'משפחת ');
  // פרטי המועד לחוזה: מילוי אוטומטי מכרטיס הלקוחה (תאריך לועזי ועברי באותיות, יום, שעה, מקום, משך)
  const sd = c.shootDate ? parseISO(c.shootDate) : null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const gregDMY = sd ? `${pad(sd.getDate())}.${pad(sd.getMonth() + 1)}.${sd.getFullYear()}` : '';
  const weekday = sd ? weekdayHe(sd).replace(/^יום /, '') : '';
  const duration = (c.duration ?? '').trim();
  return {
    יום_בשבוע: weekday,
    תאריך_לועזי: gregDMY,
    תאריך_עברי_מלא: c.shootDate ? hebFull(c.shootDate) : '',
    מועד_הצילום: sd ? `ביום ${weekday} בתאריך ${gregDMY} (${hebFull(c.shootDate!)})` : 'במועד שיתואם בינינו',
    שעת_הצילום: c.shootTime ? ` בשעה ${c.shootTime}` : '',
    מיקום_הצילום: c.location?.trim() || 'יתואם',
    משך_משפט: duration ? ` משך הצילום כ־${duration}.` : '',
    פירוט_חבילה: c.pkg.includes?.length ? c.pkg.includes.map((x) => `• ${x}`).join('\n') : `• תמונות מעובדות: ${c.pkg.photosToSelect}`,
    הערת_מחיר: c.returning ? ` (כולל הנחת לקוחה חוזרת של ${policy.returningDiscountPct}%)` : '',
    שם: first,
    שם_לקוחה: c.name,
    קישור: link,
    קוד: c.code,
    שם_הצלמת: brand.ownerName,
    טלפון: brand.phone,
    סוג_צילום: SHOOT_TYPES[c.type].label,
    תאריך_צילום: c.shootDate ? niceHebrewDay(c.shootDate) : 'יתואם',
    תאריך_עברי: c.shootDate ? hebDay(c.shootDate) : '',
    שעה: c.shootTime ?? '',
    מקום: c.location ?? 'בסטודיו',
    חבילה: c.pkg.name,
    מחיר: String(c.pkg.price),
    מקדמה: String(c.pkg.deposit),
    יתרה: String(Math.max(0, c.pkg.price - c.pkg.deposit)),
    יתרה_לתשלום: String(dueTotal(c)),
    כמות: String(c.pkg.photosToSelect),
    נבחרו: String(ctx.photos?.hearts ?? 0),
    תמונות_לבחירה: String(c.pkg.photosToSelect),
    מחיר_תמונה_נוספת: String(c.pkg.extraPhotoPrice),
    עמודים: String(c.pkg.albumPages),
    ימי_אישור: String(c.pkg.albumApprovalDays),
    ימי_בחירה: '14',
    תיקונים_חינם: String(c.pkg.freeAlbumCorrections),
    מחיר_תיקון_אלבום: String(policy.albumCorrection),
    מחיר_תיקון_תמונה: String(policy.photoReality),
    תוספת_חוץ: String(policy.outdoorSurcharge),
    תאריך_אחרון: dl ? niceHebrewDay(dl) : '',
    הנחה: String(policy.returningDiscountPct),
  };
}

export function fillVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
}

export function waLink(phone: string, text: string): string {
  let d = phone.replace(/[^\d]/g, '');
  if (d.startsWith('0')) d = '972' + d.slice(1);
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

/** המרת markdown קל (כותרות, **מודגש**) ל-HTML בטוח */
/** מנקה טקסט לפני הכנסה לתוך HTML שנכתב ידנית (כמו חלון ההדפסה). */
export function escHtml(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** חתימה מותרת בהדפסה רק אם היא תמונה שנוצרה בדפדפן (data:image), אחרת לא מדפיסים אותה. */
export function safeSignatureSrc(src: unknown): string {
  const s = String(src ?? '');
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : '';
}

export function miniMarkdown(md: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return md.split(/\n{2,}/).map((block) => {
    const b = block.trim();
    if (!b) return '';
    if (b.startsWith('# ')) return `<h1>${esc(b.slice(2))}</h1>`;
    if (b.startsWith('## ')) return `<h2>${esc(b.slice(3))}</h2>`;
    return `<p>${esc(b).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br/>')}</p>`;
  }).join('');
}

export function activity(c: Client, text: string, who: 'studio' | 'client' | 'system' = 'studio') {
  return [{ at: Date.now(), text, who }, ...c.activity].slice(0, 60);
}

export { parseISO };

/** בחירת תבנית החוזה לפי סוג הצילום. לצילומי חוץ, חלאקה ולייף סטייל נבחר אוטומטית החוזה של מיכל. */
export function pickContract<T extends { id: string; types: ShootType[] }>(contracts: T[], type: ShootType): T | undefined {
  return contracts.find((x) => x.id === MICHAL_OUTDOOR_CONTRACT_ID && x.types.includes(type))
    ?? contracts.find((x) => x.types.includes(type))
    ?? contracts[0];
}
