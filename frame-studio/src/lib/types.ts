import type { EditParams } from './editCore';
// מודל הנתונים של המערכת. הכול נשמר מקומית בדפדפן (IndexedDB) בשלב הזה.

export type ShootType = 'newborn' | 'halaka' | 'lifestyle' | 'smash' | 'outdoor' | 'studio' | 'other';

export const SHOOT_TYPES: Record<ShootType, { label: string; emoji: string }> = {
  newborn: { label: 'ניובורן', emoji: '🍼' },
  halaka: { label: 'חלאקה', emoji: '✂️' },
  lifestyle: { label: 'לייף סטייל', emoji: '🌿' },
  smash: { label: 'סמאש / שנה', emoji: '🎂' },
  outdoor: { label: 'צילומי חוץ', emoji: '🌤️' },
  studio: { label: 'סטודיו', emoji: '🎞️' },
  other: { label: 'אחר', emoji: '📷' },
};

export type StageNo = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export const STAGES: { no: StageNo; key: string; label: string; short: string; hint: string }[] = [
  { no: 1, key: 'contract', label: 'חוזה', short: 'חוזה', hint: 'שליחה לחתימה בטלפון' },
  { no: 2, key: 'plan', label: 'תכנון צילום', short: 'תכנון', hint: 'תאריך, מקום ושאלון ללקוחה' },
  { no: 3, key: 'upload', label: 'העלאת תמונות', short: 'העלאה', hint: 'גרירה של כל התמונות מהצילום' },
  { no: 4, key: 'cull', label: 'סינון', short: 'סינון', hint: 'מטושטשות וכפולות יוצאות לבד' },
  { no: 5, key: 'send', label: 'שליחה לבחירה', short: 'שליחה', hint: 'קישור וקוד אישי ללקוחה' },
  { no: 6, key: 'select', label: 'בחירת הלקוחה', short: 'בחירה', hint: 'הלקוחה בוחרת בטלפון' },
  { no: 7, key: 'edit', label: 'עריכה', short: 'עריכה', hint: 'עריכת התמונות שנבחרו' },
  { no: 8, key: 'album', label: 'עיצוב אלבום', short: 'אלבום', hint: 'עיצוב וגרסה ראשונה' },
  { no: 9, key: 'approve', label: 'אישור הלקוחה', short: 'אישור', hint: 'תיקונים ואישור לדפוס' },
];

export interface PackageDef {
  id: string;
  name: string;
  /** סוגי הצילום שבהם החבילה מוצעת (בלי זה: מוצגת לכל הסוגים). */
  types?: ShootType[];
  /** מה כלול בחבילה, שורה לכל פריט, בדיוק כמו במחירון. נכנס לחוזה אוטומטית. */
  includes?: string[];
  photosToSelect: number;
  albumPages: number;
  price: number;
  deposit: number;
  albumApprovalDays: number;
  freeAlbumCorrections: number;
  extraPhotoPrice: number;
}

export interface Payment {
  id: string;
  label: string;
  amount: number;
  status: 'due' | 'paid';
  dueAt?: number;
  paidAt?: number;
  method?: string;
  kind: 'deposit' | 'balance' | 'extra' | 'correction' | 'upsell';
}

export interface BabyDetails {
  nameHe?: string;
  nameEn?: string;
  gender?: 'boy' | 'girl';
  gregorianBirth?: string; // YYYY-MM-DD
  birthTime?: string; // HH:MM
  weightKg?: string;
  hospital?: string;
  captionLang?: 'he' | 'en';
}

export interface ContractState {
  templateId: string;
  sentAt?: number;
  signedAt?: number;
  signerName?: string;
  signature?: string; // dataURL
  textSnapshot?: string;
  agreedPublish?: boolean;
  userAgent?: string;
}

export interface Correction {
  id: string;
  albumVersion: number;
  spreadId?: string;
  text: string;
  status: 'open' | 'done';
  chargeable: boolean;
  price: number;
  createdAt: number;
  doneAt?: number;
}

export interface UpsellPick {
  id: string;
  label: string;
  price: number;
  qty: number;
}

export interface ActivityEntry {
  at: number;
  text: string;
  who: 'studio' | 'client' | 'system';
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  email?: string;
  email2?: string;
  type: ShootType;
  shootDate?: string; // YYYY-MM-DD
  shootTime?: string;
  location?: string;
  duration?: string; // משך הצילום כפי שמופיע בחוזה, למשל: שעה וחצי
  packageId: string;
  pkg: PackageDef; // צילום-מצב של החבילה בזמן החתימה
  stage: StageNo;
  done: boolean;
  code: string;
  createdAt: number;
  contract: ContractState;
  baby: BabyDetails;
  questionnaireDoneAt?: number;
  selectionSentAt?: number;
  selectionDeadline?: string;
  selectionDoneAt?: number;
  editDoneAt?: number;
  albumDueDate?: string;
  albumSentAt?: number;
  albumApprovedAt?: number;
  payments: Payment[];
  corrections: Correction[];
  upsells: UpsellPick[];
  activity: ActivityEntry[];
  notes?: string;
  returning?: boolean;
  // נתוני ייבוא מהאתר / מהמייל
  lead?: boolean; // פנייה בלבד, עוד לא לקוחה
  statusLabel?: string; // תיאור המצב כפי שנקבע בייבוא
  source?: 'website' | 'gmail' | 'manual' | 'site-sync';
  flags?: string[]; // דברים שצריך לבדוק
  flagsReviewedAt?: number;
  siteRef?: string; // קישור להזמנה באתר: newborn:<id> / outdoor:<id>
  importKey?: string;
  birthBasket?: boolean;
}

export type CullStatus = 'new' | 'keep' | 'maybe' | 'reject';

export interface Photo {
  id: string;
  clientId: string;
  name: string;
  order: number;
  w: number;
  h: number;
  thumb: Blob;
  preview: Blob;
  original?: Blob;
  // סינון
  sharp: number; // ציון חדות יחסי (0-100)
  hash: string; // dHash 64 ביט כ-hex
  groupId?: string;
  groupBest?: boolean;
  luma: number; // בהירות ממוצעת 0-255
  cull: CullStatus;
  cullReason?: string;
  cullAuto: boolean;
  // בחירת הלקוחה
  inSelection: boolean;
  heart: boolean;
  note?: string;
  // עריכה
  edited?: boolean;
  editedBlob?: Blob;
  editParams?: EditParams; // הגדרות סטודיו העריכה (נשמרות כדי אפשר יהיה לחזור ולשנות)
}

export interface Placement {
  photoId: string | null;
  // הזזת התמונה בתוך המסגרת (0-100), ברירת מחדל מרכז
  fx?: number;
  fy?: number;
  zoom?: number;
}

export interface Spread {
  id: string;
  layout: string;
  slots: Placement[];
  caption?: string;
  captionFont?: string;
  bg?: string;
  note?: string; // הערת הלקוחה האחרונה
}

export interface AlbumVersion {
  n: number;
  createdAt: number;
  spreads: Spread[];
  sentAt?: number;
  status: 'draft' | 'sent' | 'changes' | 'approved';
  clientNote?: string;
}

export interface Album {
  id: string;
  clientId: string;
  sizeKey: AlbumSizeKey;
  coverText?: string;
  coverPhotoId?: string | null;
  coverNameDesignId?: string | null;
  versions: AlbumVersion[];
  updatedAt: number;
}

export type AlbumSizeKey = '21x28' | '25x25' | '30x30' | '30x40';
export const ALBUM_SIZES: Record<AlbumSizeKey, { label: string; w: number; h: number; hint: string }> = {
  '21x28': { label: '21×28 ס״מ', w: 21, h: 28, hint: 'חלק, פורטרט' },
  '25x25': { label: '25×25 ס״מ', w: 25, h: 25, hint: 'מרובע קלאסי' },
  '30x30': { label: '30×30 ס״מ', w: 30, h: 30, hint: 'מרובע גדול' },
  '30x40': { label: '30×40 ס״מ', w: 30, h: 40, hint: 'פורטרט גדול' },
};

export interface ContractTemplate {
  id: string;
  name: string;
  types: ShootType[];
  body: string; // טקסט עם משתנים {{...}}
}

export interface MessageTemplate {
  id: string;
  name: string;
  stage: number | 0; // 0 = כללי
  channel: 'whatsapp' | 'email' | 'both';
  subject?: string;
  body: string;
}

export interface FontAsset {
  id: string;
  family: string;
  blob: Blob;
  fav?: boolean;
  createdAt: number;
  builtin?: false;
}

export interface NameDesign {
  id: string;
  clientId?: string;
  name: string;
  png: Blob;
  kind: 'name' | 'details';
  createdAt: number;
}

export interface CaptionItem {
  id: string;
  text: string;
  types: ShootType[];
}

export interface Brand {
  name: string;
  tagline: string;
  ownerName: string;
  phone: string;
  email: string;
  logo?: string; // dataURL
  signatureHtml?: string;
  colors: { brand: string; accent: string; bg: string; ink: string };
  fontFamily?: string; // שם פונט מהמאגר
  city: string;
  lat: number;
  lon: number;
  tz: string;
}

export interface Policy {
  photoReality: number; // תיקון מציאות לתמונה
  albumCorrection: number; // תיקון בעיצוב אלבום
  outdoorSurcharge: number;
  returningDiscountPct: number;
  lockDownloadsUntilPaid: boolean;
  reminderDays: number;
}

/** לוק (טבלת צבעים) שנטען מקובץ CUBE או נלמד מזוגות. נשמר רק במחשב הזה. */
export interface LookAsset {
  id: string;
  name: string;
  group: string; // "הלוקים שלי" / "הסגנון שלי" / שם קובץ
  size: number; // גודל ה-LUT (צמתים בכל ציר)
  data: ArrayBuffer; // Float32, ‏RGB לכל צומת (בסגנון מלא: כל הלוקים של כל הקבוצות)
  meta?: import('./styleCore').BundleMeta; // קיים רק בסגנון שנלמד (כמה קבוצות, אזורים, פרטים)
  createdAt: number;
}

export interface SavedPreset { id: string; name: string; params: EditParams }
