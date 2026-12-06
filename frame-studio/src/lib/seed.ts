import { db, getKV, setKV } from './db';
import { DEFAULT_CAPTIONS, DEFAULT_CONTRACTS, DEFAULT_MESSAGES, DEFAULT_PACKAGES, MICHAL_OUTDOOR_CONTRACT_ID } from './content';
import { addDaysISO, todayISO } from './hebrew';
import { fetchBlob, uid } from './images';
import { ingestFiles } from './ingest';
import { cullClient } from './culling';
import { autoLayout } from './albumLayout';
import { makeCode } from './logic';
import type { Album, Client, PackageDef, Payment } from './types';

const DAY = 86400000;
const ago = (d: number) => Date.now() - d * DAY;
const rel = (d: number) => addDaysISO(todayISO(), d);

const SIGNATURE = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="110" viewBox="0 0 320 110"><path d="M12 78 C 40 20, 70 20, 78 62 S 118 100, 140 52 S 186 10, 206 56 S 250 96, 308 34" fill="none" stroke="#2B1F17" stroke-width="3" stroke-linecap="round"/></svg>`,
);

function nextWeekday(dow: number) {
  const d = new Date(); d.setDate(d.getDate() + 1);
  while (d.getDay() !== dow) d.setDate(d.getDate() + 1);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function base(partial: Partial<Client> & Pick<Client, 'name' | 'type' | 'stage'>, pkg: PackageDef, taken: string[]): Client {
  const code = makeCode(partial.name, taken); taken.push(code);
  const price = pkg.price, dep = pkg.deposit;
  const pays: Payment[] = [
    { id: uid('pay'), label: 'מקדמה', amount: dep, status: 'paid', paidAt: ago(20), kind: 'deposit' },
    { id: uid('pay'), label: 'יתרה', amount: price - dep, status: 'due', kind: 'balance' },
  ];
  return {
    id: uid('cl'), phone: '050-1234567', email: 'family@example.com', packageId: pkg.id, pkg, done: false, code, createdAt: ago(30),
    contract: { templateId: 'ct_newborn' }, baby: {}, payments: pays, corrections: [], upsells: [], activity: [],
    ...partial,
  } as Client;
}

export async function seedBase() {
  if ((await db.packages.count()) === 0) await db.packages.bulkPut(DEFAULT_PACKAGES);
  if ((await db.contracts.count()) === 0) await db.contracts.bulkPut(DEFAULT_CONTRACTS);
  if ((await db.messages.count()) === 0) await db.messages.bulkPut(DEFAULT_MESSAGES);
  if ((await db.captions.count()) === 0) await db.captions.bulkPut(DEFAULT_CAPTIONS);
  await ensureMichalContract();
  await ensureMichalPackages();
}

/**
 * החבילות של מיכל (שלושת המחירונים) מחליפות את כל החבילות הקודמות, פעם אחת בכל מערכת:
 * החבילות הישנות (בסיסית / מורחבת / מיני לדוגמה והכפילויות שיובאו) נמחקות, והתשע החדשות נכנסות.
 * לקוחות קיימות שומרות את המחיר והחבילה שלהן; למי שעוד לא חתמה מתווסף רק פירוט מה כלול בחבילה.
 */
export async function ensureMichalPackages() {
  if (await getKV<boolean>('packagesMichalV1', false)) return;
  const mine = new Set(DEFAULT_PACKAGES.map((p) => p.id));
  const stale = (await db.packages.toArray()).filter((p) => !mine.has(p.id)).map((p) => p.id);
  if (stale.length) await db.packages.bulkDelete(stale);
  await db.packages.bulkPut(DEFAULT_PACKAGES);
  for (const c of await db.clients.toArray()) {
    if (c.contract.signedAt || c.pkg.includes?.length) continue;
    const m = DEFAULT_PACKAGES.find((p) => p.name === c.pkg.name && p.types?.includes(c.type));
    if (m) await db.clients.update(c.id, { packageId: m.id, pkg: { ...c.pkg, types: m.types, includes: m.includes } });
  }
  await setKV('packagesMichalV1', true);
}

/**
 * החוזה של מיכל לצילומי חוץ: מתווסף לכל מערכת קיימת (פעם אחת), ולקוחות חוץ / חלאקה / לייף סטייל
 * שהחוזה שלהם עוד לא נשלח עוברים אליו אוטומטית. חוזה שנשלח או נחתם לא נוגעים בו.
 */
export async function ensureMichalContract() {
  const tpl = DEFAULT_CONTRACTS.find((c) => c.id === MICHAL_OUTDOOR_CONTRACT_ID);
  if (tpl && !(await db.contracts.get(MICHAL_OUTDOOR_CONTRACT_ID))) await db.contracts.put(tpl);
  if (await getKV<boolean>('contractMichalV1', false)) return;
  const outdoorLike = new Set(['outdoor', 'halaka', 'lifestyle']);
  for (const c of await db.clients.toArray()) {
    if (c.lead || !outdoorLike.has(c.type)) continue;
    if (c.contract.sentAt || c.contract.signedAt || c.contract.textSnapshot) continue;
    if (c.contract.templateId === MICHAL_OUTDOOR_CONTRACT_ID) continue;
    await db.clients.update(c.id, { contract: { ...c.contract, templateId: MICHAL_OUTDOOR_CONTRACT_ID } });
  }
  await setKV('contractMichalV1', true);
}

export async function seedDemo(onStep?: (s: string) => void) {
  await seedBase();
  const pk = (id: string) => DEFAULT_PACKAGES.find((p) => p.id === id) ?? DEFAULT_PACKAGES[0];
  const taken: string[] = [];
  const manifest: { A: string[]; B: string[] } = await (await fetch('./demo/manifest.json')).json();

  // 1. משפחת כהן: ניובורן, הלקוחה בוחרת עכשיו
  onStep?.('טוען לקוחות הדגמה…');
  const cohen = base({
    name: 'משפחת כהן', type: 'newborn', stage: 6, phone: '052-3456789',
    shootDate: rel(-6), shootTime: '10:00', location: 'בית הלקוחות',
    selectionSentAt: ago(3), selectionDeadline: rel(2),
    contract: { templateId: 'ct_newborn', sentAt: ago(25), signedAt: ago(22), signerName: 'משפחת כהן', signature: SIGNATURE, agreedPublish: true },
    questionnaireDoneAt: ago(10),
    baby: { nameHe: 'נועם', nameEn: 'Noam', gender: 'boy', gregorianBirth: rel(-16), birthTime: '04:35', weightKg: '3.4', hospital: 'שערי צדק', captionLang: 'he' },
    activity: [
      { at: ago(3), text: 'הגלריה נשלחה לבחירה', who: 'studio' },
      { at: ago(6), text: 'הצילום בוצע', who: 'system' },
      { at: ago(22), text: 'החוזה נחתם בטלפון', who: 'client' },
    ],
  }, pk('pk_basic'), taken);

  // 2. משפחת לוי: צילומי חוץ, מעצבים אלבום
  const levi = base({
    name: 'משפחת לוי', type: 'outdoor', stage: 8, phone: '054-7654321',
    shootDate: rel(-19), shootTime: '17:00', location: 'חורשת האלונים',
    selectionSentAt: ago(14), selectionDoneAt: ago(9), editDoneAt: ago(3), albumDueDate: rel(6),
    contract: { templateId: 'ct_lifestyle', sentAt: ago(40), signedAt: ago(38), signerName: 'שרה לוי', signature: SIGNATURE },
    questionnaireDoneAt: ago(30),
    activity: [{ at: ago(3), text: 'העריכה הסתיימה', who: 'studio' }, { at: ago(9), text: 'הלקוחה סיימה לבחור תמונות', who: 'client' }],
  }, pk('pk_basic'), taken);
  levi.payments = [
    { id: uid('pay'), label: 'מקדמה', amount: 400, status: 'paid', paidAt: ago(38), kind: 'deposit' },
    { id: uid('pay'), label: 'יתרה', amount: 1400, status: 'due', kind: 'balance' },
  ];

  // 3. משפחת ברק: חלאקה אתמול, להעלות תמונות
  const barak = base({
    name: 'משפחת ברק', type: 'halaka', stage: 3, phone: '050-2223344',
    shootDate: rel(-1), shootTime: '16:30', location: 'אולם אירועים',
    contract: { templateId: 'ct_halaka', sentAt: ago(12), signedAt: ago(10), signerName: 'דנה ברק', signature: SIGNATURE },
    questionnaireDoneAt: ago(5),
    baby: { nameHe: 'אורי', gender: 'boy', gregorianBirth: rel(-365 * 3), captionLang: 'he' },
    activity: [{ at: ago(10), text: 'החוזה נחתם בטלפון', who: 'client' }],
  }, pk('pk_mini'), taken);
  barak.returning = true;

  // 4. משפחת שחר: ניובורן בשבוע הבא (שישי)
  const shachar = base({
    name: 'משפחת שחר', type: 'newborn', stage: 2, phone: '053-9998877',
    shootDate: nextWeekday(5), shootTime: '15:30', location: 'הסטודיו',
    contract: { templateId: 'ct_newborn', sentAt: ago(7), signedAt: ago(6), signerName: 'רחל שחר', signature: SIGNATURE },
    activity: [{ at: ago(6), text: 'החוזה נחתם בטלפון', who: 'client' }],
  }, pk('pk_plus'), taken);

  // 5. משפחת רוזנברג: חוזה נשלח ולא נחתם
  const rosen = base({
    name: 'משפחת רוזנברג', type: 'smash', stage: 1, phone: '058-1112233',
    shootDate: rel(9), shootTime: '11:00', location: 'הסטודיו',
    contract: { templateId: 'ct_smash', sentAt: ago(4) },
    baby: { nameHe: 'יעל', gender: 'girl', gregorianBirth: rel(-30 * 11), captionLang: 'he' },
    activity: [{ at: ago(4), text: 'החוזה נשלח לחתימה', who: 'studio' }],
  }, pk('pk_basic'), taken);
  rosen.payments[0] = { ...rosen.payments[0], status: 'due', paidAt: undefined };

  // 6-8: לקוחות שהסתיימו (לתובנות ולמחזור חיים)
  const done = (name: string, type: Client['type'], days: number, birthDaysAgo: number | null, boy = true, price = 1800) => {
    const pkg = price > 2000 ? pk('pk_plus') : pk('pk_basic');
    const c = base({
      name, type, stage: 9, done: true, createdAt: ago(days + 45),
      shootDate: rel(-(days + 28)), shootTime: '10:00', location: 'בית הלקוחות',
      contract: { templateId: 'ct_newborn', sentAt: ago(days + 44), signedAt: ago(days + 42), signerName: name, signature: SIGNATURE },
      selectionSentAt: ago(days + 24), selectionDoneAt: ago(days + 19), editDoneAt: ago(days + 12), albumSentAt: ago(days + 8), albumApprovedAt: ago(days),
      baby: birthDaysAgo ? { nameHe: boy ? 'דוד' : 'מיכל', gender: boy ? 'boy' : 'girl', gregorianBirth: rel(-birthDaysAgo), captionLang: 'he' } : {},
      activity: [{ at: ago(days), text: 'האלבום אושר להדפסה', who: 'client' }],
    }, pkg, taken);
    c.payments = [{ id: uid('pay'), label: 'מקדמה', amount: pkg.deposit, status: 'paid', paidAt: ago(days + 40), kind: 'deposit' }, { id: uid('pay'), label: 'יתרה', amount: pkg.price - pkg.deposit, status: 'paid', paidAt: ago(days + 10), kind: 'balance' }];
    return c;
  };
  const avital = done('משפחת אביטל', 'newborn', 40, 365 * 3 - 70, true, 1800);
  const mizrahi = done('משפחת מזרחי', 'newborn', 95, 300, false, 2600);
  const danino = done('משפחת דנינו', 'lifestyle', 20, null, true, 1800);
  danino.corrections = [{ id: uid('cr'), albumVersion: 1, text: 'להחליף תמונה בכפולה 3', status: 'done', chargeable: false, price: 0, createdAt: ago(14), doneAt: ago(12) }];

  // 9. משפחת פרידמן: האלבום נשלח לאישור (להדגמת דף האישור בטלפון)
  const fried = base({
    name: 'משפחת פרידמן', type: 'newborn', stage: 9, phone: '050-5556677',
    shootDate: rel(-40), shootTime: '10:00', location: 'הסטודיו',
    contract: { templateId: 'ct_newborn', sentAt: ago(46), signedAt: ago(44), signerName: 'חנה פרידמן', signature: SIGNATURE },
    questionnaireDoneAt: ago(38),
    baby: { nameHe: 'נועם', gender: 'boy', gregorianBirth: rel(-62), captionLang: 'he' },
    selectionSentAt: ago(26), selectionDoneAt: ago(21), editDoneAt: ago(10), albumSentAt: ago(1),
    activity: [{ at: ago(1), text: 'גרסה 1 של האלבום נשלחה לאישור', who: 'studio' }, { at: ago(21), text: 'הלקוחה סיימה לבחור תמונות', who: 'client' }],
  }, pk('pk_basic'), taken);
  fried.payments = [
    { id: uid('pay'), label: 'מקדמה', amount: 400, status: 'paid', paidAt: ago(44), kind: 'deposit' },
    { id: uid('pay'), label: 'יתרה', amount: 1400, status: 'due', kind: 'balance' },
  ];

  await db.clients.bulkPut([cohen, levi, barak, shachar, rosen, avital, mizrahi, danino, fried]);

  // תמונות: כהן (סט A) ולוי (סט B)
  onStep?.('מעבדת תמונות הדגמה לכהן…');
  const filesA = await Promise.all(manifest.A.map(async (n) => ({ file: await fetchBlob(`./demo/${n}`), name: n })));
  await ingestFiles(cohen.id, filesA, undefined, { keepOriginal: true });
  await cullClient(cohen.id);
  // הלקוחה כבר בחרה כמה תמונות
  const poolA = (await db.photos.where('clientId').equals(cohen.id).toArray());
  for (const p of poolA) {
    const inSel = p.cull !== 'reject';
    await db.photos.update(p.id, { inSelection: inSel });
  }
  const goodA = poolA.filter((p) => p.cull === 'keep').slice(0, 3);
  for (const p of goodA) await db.photos.update(p.id, { heart: true });
  if (goodA[0]) await db.photos.update(goodA[0].id, { note: 'אוהבת במיוחד את התמונה הזאת, אפשר בגדול?' });

  // פרידמן: שכפול הפניות לתמונות של כהן (בלי לעבד שוב) + אלבום שנשלח לאישור
  const srcA = (await db.photos.where('clientId').equals(cohen.id).sortBy('order')).filter((p) => p.cull !== 'reject').slice(0, 16);
  const friedPhotos = srcA.map((p, i) => ({ ...p, id: uid('ph'), clientId: fried.id, order: i, inSelection: true, heart: true, edited: true, note: undefined, cull: 'keep' as const }));
  await db.photos.bulkPut(friedPhotos);
  await db.albums.put({
    id: uid('al'), clientId: fried.id, sizeKey: '25x25', coverText: 'נועם', coverPhotoId: friedPhotos[0]?.id ?? null, updatedAt: Date.now(),
    versions: [{ n: 1, createdAt: ago(2), sentAt: ago(1), status: 'sent', spreads: autoLayout(friedPhotos, '25x25', fried.pkg.albumPages) }],
  });

  onStep?.('מעבדת תמונות הדגמה ללוי…');
  const filesB = await Promise.all(manifest.B.map(async (n) => ({ file: await fetchBlob(`./demo/${n}`), name: n })));
  await ingestFiles(levi.id, filesB, undefined, { keepOriginal: true });
  await cullClient(levi.id);
  const poolB = await db.photos.where('clientId').equals(levi.id).sortBy('order');
  const goodB = poolB.filter((p) => p.cull !== 'reject');
  for (const p of poolB) await db.photos.update(p.id, { inSelection: p.cull !== 'reject', heart: goodB.includes(p) && goodB.indexOf(p) < 13, edited: p.cull !== 'reject' });

  // אלבום ראשוני ללוי
  onStep?.('בונה אלבום הדגמה…');
  const heartedB = (await db.photos.where('clientId').equals(levi.id).sortBy('order')).filter((p) => p.heart);
  const album: Album = {
    id: uid('al'), clientId: levi.id, sizeKey: '30x30', coverText: 'משפחת לוי', coverPhotoId: heartedB[0]?.id ?? null, updatedAt: Date.now(),
    versions: [{ n: 1, createdAt: Date.now(), status: 'draft', spreads: autoLayout(heartedB, '30x30', levi.pkg.albumPages) }],
  };
  await db.albums.put(album);

  await setKV('demo', true);
  await setKV('seeded', true);
}

export async function clearAll() {
  await Promise.all([
    db.clients.clear(), db.photos.clear(), db.albums.clear(), db.designs.clear(),
  ]);
  await setKV('demo', false);
}

export async function ensureSeeded(onStep?: (s: string) => void) {
  await seedBase();
  // בתוך האתר אין נתוני הדגמה: הנתונים שם אמיתיים
  if (new URLSearchParams(window.location.search).get('host') === 'sb') return;
  const seeded = await getKV<boolean>('seeded', false);
  if (!seeded) await seedDemo(onStep);
}
