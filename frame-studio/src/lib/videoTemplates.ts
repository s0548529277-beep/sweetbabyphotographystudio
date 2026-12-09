import type { Plan, Scene, Theme, TplInput, TransKind } from './videoScenes';
import { FREEZE, FREEZE_RAMP } from './videoTiming';

// עשר תבניות וידאו של 30 שניות. כל תבנית נבנית מסצנות, ותזמון הסצנות צמוד לקצב המוזיקה שלה:
// BPM = 8 × מספר התיבות, כך ש-30 שניות = מספר שלם של תיבות.

export const TEMPLATE_SECONDS = 30;
const LOGO_AT = 26;

export interface TemplateMeta {
  id: string; name: string; blurb: string; bpm: number; bars: number; music: string;
  usesAge?: boolean; defaultAge?: string; swatch: [string, string]; theme: Theme; family?: 'classic' | 'kinetic' | 'insta';
}

const mk = (o: Partial<Theme> & Pick<Theme, 'bg' | 'bg2' | 'ink' | 'accent' | 'he' | 'en'>): Theme => ({
  soft: o.accent, script: o.en, palette: ['#E7B5A5', '#F2D6A8', '#B8C9A9', '#C9B7D9', '#ffffff'], ...o,
});

export const TEMPLATES: TemplateMeta[] = [
  { id: 'lullaby', family: 'classic', name: 'שיר ערש', blurb: 'ניו בורן. קשתות רכות, כוכבים וקרם, פס קול של תיבת נגינה.', bpm: 64, bars: 8, music: 'lullaby', swatch: ['#F7EFE7', '#EFD9CF'],
    theme: mk({ bg: '#F7EFE7', bg2: '#EFD9CF', ink: '#6A4F43', soft: '#B99A86', accent: '#C8A27C', he: 'Playpen Sans Hebrew', en: 'Great Vibes', script: 'Great Vibes' }) },
  { id: 'polaroid', family: 'classic', name: 'פולארויד', blurb: 'תמונות נופלות כמו פולארויד על שולחן, עם כיתוב בכתב יד.', bpm: 96, bars: 12, music: 'acoustic', swatch: ['#EADFCF', '#B9825A'],
    theme: mk({ bg: '#EADFCF', bg2: '#DCC9AE', ink: '#4A3A30', accent: '#B9825A', he: 'Gveret Levin', en: 'Dancing Script', script: 'Dancing Script' }) },
  { id: 'cinema', family: 'classic', name: 'קולנועי', blurb: 'פסים שחורים, תנועת מצלמה איטית, כותרות מוקלדות ופסנתר.', bpm: 80, bars: 10, music: 'cinema', swatch: ['#141110', '#D9A36B'],
    theme: mk({ bg: '#141110', bg2: '#2B211B', ink: '#F3E9DC', accent: '#D9A36B', he: 'Frank Ruhl Libre', en: 'Cormorant Garamond', script: 'Cormorant Garamond', dark: true }) },
  { id: 'collage', family: 'classic', name: 'קולאז׳ חי', blurb: 'משבצות קופצות על הקצב, קונפטי ושם גדול. מודרני ושמח.', bpm: 128, bars: 16, music: 'modern', swatch: ['#F3E4D8', '#E0A18C'],
    theme: mk({ bg: '#F3E4D8', bg2: '#EAD2C4', ink: '#5A4033', accent: '#E0A18C', he: 'Rubik', en: 'Montserrat', script: 'Montserrat' }) },
  { id: 'reel', family: 'classic', name: 'ריל מהיר', blurb: 'חיתוכים בקצב, הבזקים ושם גדול. אנרגיה לרשתות.', bpm: 120, bars: 15, music: 'energy', swatch: ['#1F1713', '#FF7A59'],
    theme: mk({ bg: '#1F1713', bg2: '#33261E', ink: '#FFF4E8', accent: '#FF7A59', he: 'Karantina', en: 'Montserrat', script: 'Montserrat', dark: true }) },
  { id: 'film', family: 'classic', name: 'פילם וינטג׳', blurb: 'סרט צילום שנע על המסך, גוון חם, אבק וכתיבה במכונת כתיבה.', bpm: 88, bars: 11, music: 'vintage', swatch: ['#2B2018', '#C9A06B'],
    theme: mk({ bg: '#2B2018', bg2: '#3A2C21', ink: '#F2E3C6', accent: '#C9A06B', he: 'Frank Ruhl Libre', en: 'Playfair Display', script: 'Playfair Display', dark: true }) },
  { id: 'dream', family: 'classic', name: 'חלומי פסטל', blurb: 'רקע מטושטש בצבעי פסטל, זוהר וניצוצות. רך ורגוע.', bpm: 56, bars: 7, music: 'dream', swatch: ['#F6EAF0', '#D8A7B8'],
    theme: mk({ bg: '#F6EAF0', bg2: '#E6EEF5', ink: '#7A6577', accent: '#D8A7B8', he: 'Heebo', en: 'Cormorant Garamond', script: 'Dancing Script' }) },
  { id: 'birthday', family: 'classic', name: 'יום הולדת', blurb: 'דגלונים, בלונים וקונפטי, עם מספר גדול של הגיל.', bpm: 104, bars: 13, music: 'playful', usesAge: true, defaultAge: '1', swatch: ['#FFF3E4', '#F28C6B'],
    theme: mk({ bg: '#FFF3E4', bg2: '#FFE0D0', ink: '#5B4136', accent: '#F28C6B', he: 'Suez One', en: 'Dancing Script', script: 'Dancing Script', palette: ['#F28C6B', '#F6C453', '#8CC7B5', '#B7A0D8', '#F29BB5'] }) },
  { id: 'wall', family: 'classic', name: 'קיר משפחה', blurb: 'מסגרות זהב שנתלות אחת אחת על קיר, ופסנתר עם כינורות.', bpm: 72, bars: 9, music: 'emotional', swatch: ['#F6F1E9', '#B8935A'],
    theme: mk({ bg: '#F6F1E9', bg2: '#EFE7DA', ink: '#3F3A35', accent: '#B8935A', he: 'Frank Ruhl Libre', en: 'Cormorant Garamond', script: 'Cormorant Garamond' }) },
  { id: 'halaka', family: 'classic', name: 'חלאקה', blurb: 'חגיגי ומכובד: כחול וזהב, קשתות, ברכה ומספר השנים.', bpm: 112, bars: 14, music: 'festive', usesAge: true, defaultAge: '3', swatch: ['#F5EEE0', '#C9A24B'],
    theme: mk({ bg: '#F5EEE0', bg2: '#EBDDC3', ink: '#1F3A5F', accent: '#C9A24B', he: 'Frank Ruhl Libre', en: 'Cormorant Garamond', script: 'Cormorant Garamond', palette: ['#C9A24B', '#E4C779', '#1F3A5F', '#ffffff'] }) },

  // ---------- משפחה קינטית: בהשראת סרטוני שיווק מודרניים (טיפוגרפיה גדולה, מסך מצלמה, טשטוש תנועה) ----------
  { id: 'rec', name: 'קלטת חיה', blurb: 'מסך מצלמה REC על הצילומים, ואז כתוביות ענקיות על רקע סגול זוהר.', bpm: 120, bars: 15, music: 'pulse', swatch: ['#150D1C', '#E0468F'], family: 'kinetic',
    theme: mk({ bg: '#150D1C', bg2: '#4A1566', ink: '#FFFFFF', accent: '#E0468F', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#FFFFFF', '#F57AB9'], glows: ['#7B2FF7', '#E0246F', '#3B0F6B'] }) },
  { id: 'kinetic', name: 'סגול קינטי', blurb: 'מילים גדולות שנכנסות בקצב, כרטיסי תמונה צפים וטשטוש תנועה.', bpm: 128, bars: 16, music: 'neon', swatch: ['#0F0B1D', '#A855F7'], family: 'kinetic',
    theme: mk({ bg: '#0F0B1D', bg2: '#2A1A5E', ink: '#FFFFFF', accent: '#A855F7', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#FFFFFF', '#C4A1FF'], glows: ['#5B2BD6', '#C026A3', '#1E1B4B'] }) },
  { id: 'flashw', name: 'פלאש לבן', blurb: 'חיתוכים עם הבזקי לבן, מילים בגרדיאנט ותמונות בשני גוונים.', bpm: 120, bars: 15, music: 'energy', swatch: ['#FFFFFF', '#F0489A'], family: 'kinetic',
    theme: mk({ bg: '#FFFFFF', bg2: '#F3E8FF', ink: '#1D1426', accent: '#F0489A', he: 'Rubik', en: 'Montserrat', light: true, grad: ['#7B2FF7', '#F0489A'], glows: ['#E9D5FF', '#FBCFE8', '#FFFFFF'], palette: ['#7B2FF7', '#F0489A', '#C084FC', '#FB7185'] }) },
  { id: 'goldblk', name: 'זהב על שחור', blurb: 'שחור עמוק, כתוביות זהב עם סטטיק קל, מסך מצלמה ויוקרה.', bpm: 96, bars: 12, music: 'tension', swatch: ['#0B0907', '#D4AF37'], family: 'kinetic',
    theme: mk({ bg: '#0B0907', bg2: '#3A2A10', ink: '#F8EFD6', accent: '#D4AF37', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#F6E2A8', '#C9A24B'], glows: ['#8A6A2F', '#3A2A10', '#1A1408'] }) },
  { id: 'rose', name: 'ורוד אבקה', blurb: 'רך ובהיר: קרם וורוד אבקה, כתוביות עדינות וכרטיסים צפים.', bpm: 104, bars: 13, music: 'glass', swatch: ['#F7ECE7', '#C9777F'], family: 'kinetic',
    theme: mk({ bg: '#F7ECE7', bg2: '#F1B6BD', ink: '#5B3A36', accent: '#C9777F', he: 'Rubik', en: 'Montserrat', light: true, grad: ['#C9777F', '#8E4B52'], glows: ['#F1B6BD', '#F6D9C4', '#FFFFFF'] }) },
  { id: 'ocean', name: 'ים עמוק', blurb: 'כחול עמוק וטורקיז, מסך מצלמה, גלים של תנועה ותמונות גדולות.', bpm: 112, bars: 14, music: 'sleek', swatch: ['#06141F', '#22D3EE'], family: 'kinetic',
    theme: mk({ bg: '#06141F', bg2: '#0E4A66', ink: '#FFFFFF', accent: '#22D3EE', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#FFFFFF', '#7DD3FC'], glows: ['#0E7490', '#1D4ED8', '#082F49'] }) },
  { id: 'ember', name: 'אש וקרם', blurb: 'קרם וכתום בוער, חיתוך בכל פעמה, שמות ענקיים ואנרגיה גבוהה.', bpm: 128, bars: 16, music: 'modern', swatch: ['#FFF3E6', '#FF6B2C'], family: 'kinetic',
    theme: mk({ bg: '#FFF3E6', bg2: '#FFD9B8', ink: '#2A140B', accent: '#FF6B2C', he: 'Rubik', en: 'Montserrat', light: true, grad: ['#FF6B2C', '#E11D48'], glows: ['#FFB27A', '#FF8F5C', '#FFFFFF'], palette: ['#FF6B2C', '#E11D48', '#FDBA74', '#2A140B'] }) },
  { id: 'forest', name: 'יער', blurb: 'ירוק עמוק וקרם, תנועה איטית ושורות שגדלות כמו עצים.', bpm: 80, bars: 10, music: 'cinema', swatch: ['#0C1A14', '#A3B86C'], family: 'kinetic',
    theme: mk({ bg: '#0C1A14', bg2: '#14532D', ink: '#F4EFE0', accent: '#A3B86C', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#F4EFE0', '#C8D98A'], glows: ['#14532D', '#365314', '#0A2E1B'] }) },
  { id: 'neon', name: 'ניאון מנטה', blurb: 'מנטה וורוד ניאון על כהה, זוהר סביב המילים ומשולשים מתפזרים.', bpm: 104, bars: 13, music: 'playful', swatch: ['#0A0614', '#00E5B0'], family: 'kinetic',
    theme: mk({ bg: '#0A0614', bg2: '#1B1034', ink: '#FFFFFF', accent: '#00E5B0', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#7DFFE0', '#FF7AC0'], glows: ['#00E5B0', '#FF3D9A', '#25155A'], palette: ['#00E5B0', '#FF3D9A', '#7DFFE0', '#FFFFFF'] }) },
  { id: 'bronze', name: 'ברונזה', blurb: 'בצבעי המותג: חום וברונזה חמים, מסך מצלמה אלגנטי וסיום עדין.', bpm: 88, bars: 11, music: 'gold', swatch: ['#1D130E', '#C99A6B'], family: 'kinetic',
    theme: mk({ bg: '#1D130E', bg2: '#5A3A28', ink: '#F6EBDC', accent: '#C99A6B', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#F6EBDC', '#D9B48B'], glows: ['#8A5A3C', '#3D2417', '#2A1A12'] }) },
  // ---------- משפחת אינסטגרם: שלושה רעיונות מקוריים ----------
  { id: 'freeze', name: 'עצור את הזמן', blurb: 'הזמן דוהר על שעון ותמונות, ואז תריס, קליק והקפאה: הרגע נשאר לתמיד.', bpm: 120, bars: 15, music: 'freeze', swatch: ['#08070C', '#FF6B81'], family: 'insta',
    theme: mk({ bg: '#08070C', bg2: '#1A1226', ink: '#FFFFFF', accent: '#FF6B81', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#FFFFFF', '#FFB3C1'], glows: ['#7B2FF7', '#FF4D6D', '#1A1226'], palette: ['#FF6B81', '#FFD3DC', '#C4B5FD', '#FFFFFF'] }) },
  { id: 'tunnel', name: 'מנהרת הזכרונות', blurb: 'טיסה תלת-ממדית דרך מסגרות צפות, מילים שחולפות לידך ופריצה אל התמונה.', bpm: 120, bars: 15, music: 'warp', swatch: ['#050410', '#8B5CF6'], family: 'insta',
    theme: mk({ bg: '#050410', bg2: '#1B1050', ink: '#FFFFFF', accent: '#8B5CF6', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#FFFFFF', '#C4B5FD'], glows: ['#4C1D95', '#0EA5E9', '#1E1B4B'], palette: ['#8B5CF6', '#38BDF8', '#F0ABFC', '#FFFFFF'] }) },
  { id: 'kaleido', name: 'קליידוסקופ', blurb: 'טריזים מוחזרים של התמונות מסתובבים בקצב, וההפתעה: את/ה במרכז התכשיט.', bpm: 120, bars: 15, music: 'kaleido', swatch: ['#0A0716', '#FFC857'], family: 'insta',
    theme: mk({ bg: '#0A0716', bg2: '#2A0E4A', ink: '#FFFFFF', accent: '#FFC857', he: 'Rubik', en: 'Montserrat', dark: true, grad: ['#FFE29A', '#FF7AC6'], glows: ['#6D28D9', '#DB2777', '#0F172A'], palette: ['#FFC857', '#FF7AC6', '#A78BFA', '#FFFFFF'] }) },
  { id: 'palette', name: 'צבעי הסט', blurb: 'כל התמונות בזו אחר זו, והרקע והזוהר והכיתוב מתאימים את עצמם לצבעים של כל סט תמונות, עם פס קול רך והרמוני.', bpm: 120, bars: 15, music: 'harmony', usesAge: true, defaultAge: '', swatch: ['#2E7D5B', '#E8C27A'], family: 'insta',
    theme: mk({ bg: '#F6F1EA', bg2: '#EADFCB', ink: '#3E3029', accent: '#C9A24B', he: 'Rubik', en: 'Montserrat', grad: ['#3E3029', '#8A6A50'], glows: ['#E8D9C0', '#D9B898', '#F6F1EA'], palette: ['#C9A24B', '#E8C27A', '#3E3029', '#ffffff'] }) },
];

export const tplById = (id: string) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];

/** כיתובים ברירת מחדל, מותאמים למין (דקדוק בעברית) */
export function defaultsFor(id: string, gender: 'boy' | 'girl', name = ''): Pick<TplInput, 'line1' | 'line2' | 'line3' | 'age'> {
  const boy = gender === 'boy';
  const welcome = boy ? 'ברוך הבא' : 'ברוכה הבאה';
  const d: Record<string, [string, string, string]> = {
    lullaby: [welcome, 'Welcome little one', 'מזל טוב'],
    polaroid: ['זכרונות מתוקים', 'Sweet memories', 'אהבה גדולה'],
    cinema: ['סיפור קטן עם לב גדול', 'A little love story', ''],
    collage: ['מזל טוב', 'Hello world', ''],
    reel: ['מזל טוב', 'WELCOME BABY', ''],
    film: ['זכרונות מהימים הראשונים', 'Golden days', ''],
    dream: [welcome, 'Sweet dreams', ''],
    birthday: ['מזל טוב', 'Happy Birthday', 'עוד שנה של אושר'],
    wall: ['המשפחה שלנו', 'Family is everything', ''],
    halaka: ['חלאקה', boy ? 'יגדל לתורה, לחופה ולמעשים טובים' : 'תגדל לתורה, לחופה ולמעשים טובים', 'מזל טוב'],
    rec: ['הרגע הנכון.', 'לתפוס את', 'נשאר איתנו לתמיד'],
    kinetic: ['הזמן עובר', 'הרגעים נשארים', 'כל חיוך הוא סיפור'],
    flashw: ['חיוך אחד', 'עולם שלם', 'מזל טוב'],
    goldblk: ['רגעים של זהב', 'שנצרבים בלב', 'לתמיד'],
    rose: [welcome, 'אהבה בלי סוף', 'הלב שלנו התרחב'],
    ocean: ['גלים של אושר', 'אל החוף של המשפחה', 'ביחד'],
    ember: ['יש כאלה', 'שמאירים לנו', 'את כל החיים'],
    forest: ['גדלים ביחד', 'שורשים חזקים', 'ענפים לשמיים'],
    neon: ['וואו', 'איזה כיף', 'להיות ילד'],
    bronze: ['זכרונות', 'ששווה לשמור', 'מזל טוב'],
    freeze: ['הם גדלים כל כך מהר', 'אז עוצרים את הזמן', 'ושומרים אותו לתמיד'],
    tunnel: ['כל תמונה', 'היא דלת', 'לרגע שנשאר'],
    palette: ['מזל טוב', 'הרגעים הכי יפים', ''],
    kaleido: ['תסתכלו מקרוב', 'כל רגע הוא עולם שלם', boy ? 'ובמרכז שלו — הוא' : 'ובמרכז שלו — היא'],
  };
  const [line1, line2, line3] = d[id] ?? d.lullaby;
  return { line1, line2, line3, age: tplById(id).defaultAge ?? '' };
}

export const FONT_PRELOAD: string[] = [
  '400 40px "Playpen Sans Hebrew"', '400 40px "Gveret Levin"', '400 40px "Frank Ruhl Libre"', '700 40px "Rubik"', '400 40px "Karantina"', '400 40px "Heebo"', '400 40px "Suez One"',
  '400 40px "Great Vibes"', '500 40px "Dancing Script"', '400 40px "Cormorant Garamond"', 'italic 400 40px "Cormorant Garamond"', 'italic 400 40px "Playfair Display"', '400 40px "Playfair Display"',
  '300 40px "Montserrat"', '500 40px "Montserrat"', '600 40px "Montserrat"', '700 40px "Montserrat"', '800 40px "Rubik"', '400 40px "Secular One"',
];
export async function ensureVideoFonts() {
  await Promise.all(FONT_PRELOAD.map((f) => document.fonts.load(f, 'אבגABCabc0123').catch(() => undefined)));
}

// ---------- בניית תוכנית ----------
type P = Record<string, any>;
const S = (kind: string, t0: number, t1: number, p: P = {}, inK?: TransKind, inDur?: number, out?: number): Scene => ({ kind, t0, t1, p, in: inK, inDur, ...(out ? { out } : {}) } as Scene);
const kb = (i: number, z0 = 1.0, z1 = 1.12) => ({ z0: i % 2 ? z1 : z0, z1: i % 2 ? z0 : z1, x0: i % 3 === 0 ? -0.4 : 0.4, x1: i % 3 === 0 ? 0.4 : -0.4, y0: 0, y1: 0 });
const nm = (I: TplInput) => I.name || ' ';

function logoScene(T: Theme): Scene {
  return S('logo', LOGO_AT, TEMPLATE_SECONDS, T.dark ? { bg: '#1B1411', ink: '#F3E9DC' } : { bg: '#F7F3EE', ink: '#4A3228' }, 'fade', 0.9);
}

export function buildPlan(id: string, I: TplInput): Plan {
  const meta = tplById(id), T = meta.theme;
  if (meta.family === 'kinetic') return buildKinetic(id, I, meta);
  if (meta.family === 'insta') return buildInsta(id, I, meta);
  const B = TEMPLATE_SECONDS / meta.bars;
  const sc: Scene[] = [];
  const END = 26.6;

  if (id === 'lullaby') {
    sc.push(S('bg', 0, END, { type: 'grad' }));
    sc.push(S('fx', 0, END, { type: 'stars', n: 46, color: T.accent, a: 0.9, seed: 3 }));
    sc.push(S('fx', 0, END, { type: 'bokeh', n: 12, colors: ['#ffffff', '#F3C9C0', '#F6E3C4'], a: 0.8, seed: 5 }));
    sc.push(S('title', 0.2, 3.9, { lines: [{ text: I.line1, font: 'he', size: 0.085, y: 0.4, anim: 'rise', delay: 0.2 }, { text: nm(I), font: 'he', size: 0.14, y: 0.52, anim: 'letters', delay: 0.9, dur: 1.4 }, { text: I.nameEn || I.line2, font: 'script', size: 0.1, y: 0.66, anim: 'wipe', delay: 2.0, dur: 1.2 }] }));
    const caps = [I.date, I.line3, I.nameEn || I.name, I.line2, I.date];
    for (let k = 0; k < 5; k++) {
      const t0 = B + k * B;
      sc.push(S('arch', t0, k === 4 ? 23.4 : t0 + B + 0.65, { i: k, cy: 0.45, kb: kb(k, 1.0, 1.14) }, 'fade', 0.9, k === 4 ? 0.7 : 0));
      if (caps[k]) sc.push(S('title', t0 + 1, t0 + B - 0.2, { lines: [{ text: caps[k], font: 'he', size: 0.05, y: 0.865, anim: 'fade', color: T.soft }], out: 0.5 }));
    }
    sc.push(S('title', 23.1, END, { lines: [{ text: nm(I), font: 'he', size: 0.16, y: 0.46, anim: 'blur', dur: 1.2 }, { text: I.nameEn || I.date || I.line3, font: I.nameEn ? 'script' : 'he', size: I.nameEn ? 0.09 : 0.05, y: 0.6, anim: 'fade', delay: 0.9 }], out: 0.7 }, 'fade', 0.6));
  } else if (id === 'polaroid') {
    sc.push(S('bg', 0, END, { type: 'paper' }));
    sc.push(S('fx', 0, END, { type: 'sparkle', n: 6, color: '#fff', a: 0.6, seed: 4 }));
    sc.push(S('title', 0.2, 2.9, { lines: [{ text: I.line1, font: 'he', size: 0.06, y: 0.4, anim: 'fade' }, { text: nm(I), font: 'he', size: 0.15, y: 0.5, anim: 'pop', delay: 0.3 }], out: 0.5 }));
    const pos = [[0.5, 0.42, -5], [0.4, 0.34, 4], [0.6, 0.5, -3], [0.42, 0.62, 6], [0.58, 0.3, -7], [0.5, 0.55, 2], [0.36, 0.48, -4], [0.64, 0.38, 5], [0.5, 0.47, 0]];
    const caps = [nm(I), I.date, I.line1, I.line2, I.nameEn || '', I.line3 || '♥', I.date, nm(I), I.line2];
    const from = ['top', 'left', 'right', 'bottom'] as const;
    for (let k = 0; k < 9; k++) sc.push(S('polaroid', 2.5 + k * 2.45, END, { i: k, x: pos[k][0], y: pos[k][1], rot: pos[k][2], size: k === 8 ? 0.68 : 0.6, caption: caps[k], from: from[k % 4], font: 'he' }));
    sc.push(S('fx', 0, END, { type: 'grain', a: 0.05 }));
  } else if (id === 'cinema') {
    sc.push(S('bg', 0, END, { type: 'solid', c1: '#141110' }));
    const cov = [[3.4, 8.6], [8.0, 13.2], [12.6, 17.8], [17.2, 22.4], [21.8, END]];
    cov.forEach(([a, b], k) => sc.push(S('cover', a, b, { i: k, kb: { z0: 1.0, z1: 1.16, x0: k % 2 ? 0.3 : -0.3, x1: k % 2 ? -0.3 : 0.3, y0: 0, y1: 0 }, tint: { color: '#d9a36b', a: 0.08 } }, 'fade', 1.0)));
    sc.push(S('fx', 0, END, { type: 'lightleak', times: [8.0, 12.6, 17.2, 21.8], color: '#ff9a4a', a: 0.55 }));
    sc.push(S('fx', 0, END, { type: 'grain', a: 0.09 }));
    sc.push(S('fx', 0, END, { type: 'vignette', v: 0.55 }));
    sc.push(S('fx', 0, END, { type: 'letterbox', h: 0.1 }));
    sc.push(S('title', 0.3, 4.0, { lines: [{ text: 'A STORY OF', font: 'Montserrat', weight: 300, size: 0.032, ls: 0.012, y: 0.42, anim: 'fade', color: T.accent }, { text: nm(I), font: 'he', size: 0.12, y: 0.52, anim: 'blur', delay: 0.8, dur: 1.4 }, { text: I.nameEn || I.line2, font: 'en', style: 'italic', size: 0.06, y: 0.62, anim: 'wipe', delay: 2, dur: 1.2 }], out: 0.7 }));
    if (I.line1) sc.push(S('title', 8.8, 12.6, { lines: [{ text: I.line1, font: 'he', size: 0.05, y: 0.8, anim: 'type', shadow: true }], out: 0.5 }));
    if (I.line2) sc.push(S('title', 17.6, 21.4, { lines: [{ text: I.line2, font: 'en', style: 'italic', size: 0.055, y: 0.8, anim: 'type', shadow: true }], out: 0.5 }));
    sc.push(S('title', 23.6, END, { lines: [{ text: nm(I), font: 'he', size: 0.11, y: 0.5, anim: 'blur', shadow: true }, { text: I.date || I.line3, font: 'he', size: 0.04, y: 0.6, anim: 'fade', delay: 0.7, shadow: true }], out: 0.6 }));
  } else if (id === 'collage') {
    sc.push(S('bg', 0, END, { type: 'grad' }));
    sc.push(S('fx', 0, END, { type: 'confetti', bursts: [0.2, 3.75, 11.25, 22.6, 24.5], n: 90, seed: 11 }));
    sc.push(S('title', 0.2, 3.9, { lines: [{ text: nm(I), font: 'he', weight: 700, size: 0.2, y: 0.42, anim: 'slam' }, { text: I.nameEn || I.line1, font: 'en', weight: 600, size: 0.06, y: 0.56, anim: 'wipe', delay: 0.6, ls: 0.01, color: T.accent }], out: 0.4 }));
    const gA = [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]].map(([c, r], k) => ({ c, r, i: k, t: k * 0.47 }));
    sc.push(S('grid', 3.75, 11.5, { cols: 2, rows: 3, items: gA, top: 0.08, height: 0.84 }, 'zoomIn', 0.5, 0.4));
    const gB: any[] = []; let q = 0;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { if (r === 1 && c === 1) gB.push({ c, r, text: nm(I), t: 1.9, fill: T.accent }); else { gB.push({ c, r, i: q + 6, t: q * 0.38 }); q++; } }
    sc.push(S('grid', 11.25, 19.0, { cols: 3, rows: 3, items: gB, top: 0.1, height: 0.8 }, 'whip', 0.5, 0.4));
    sc.push(S('cover', 18.75, 22.8, { i: 2, kb: { z0: 1.0, z1: 1.2, x0: 0, x1: 0, y0: 0, y1: 0 } }, 'circle', 0.8, 0.4));
    sc.push(S('title', 19.4, 22.7, { lines: [{ text: I.line1, font: 'he', weight: 700, size: 0.1, y: 0.82, anim: 'slam', color: '#fff', shadow: true }], out: 0.4 }));
    sc.push(S('title', 22.5, END, { lines: [{ text: nm(I), font: 'he', weight: 700, size: 0.2, y: 0.45, anim: 'slam' }, { text: I.date || I.line2, font: 'en', size: 0.05, y: 0.58, anim: 'fade', delay: 0.5, color: T.accent }], out: 0.6 }, 'fade', 0.5));
    sc.push(S('fx', 0, END, { type: 'flash', times: [3.75, 11.25, 18.75, 22.5], a: 0.5, rate: 7 }));
  } else if (id === 'reel') {
    sc.push(S('bg', 0, END, { type: 'solid', c1: T.bg }));
    sc.push(S('title', 0, 2.0, { lines: [{ text: nm(I), font: 'he', size: 0.3, y: 0.46, anim: 'slam', color: T.accent }], out: 0.2 }));
    sc.push(S('title', 2.0, 4.0, { lines: [{ text: I.nameEn || 'WELCOME', font: 'en', weight: 600, size: 0.14, y: 0.45, anim: 'slam' }, { text: I.date || I.line1, font: 'he', size: 0.06, y: 0.58, anim: 'fade', delay: 0.4, color: T.accent }], out: 0.2 }));
    const cuts1 = Array.from({ length: 16 }, (_, k) => k * 0.5);
    sc.push(S('beat', 4.0, 12.0, { photos: Array.from({ length: 16 }, (_, k) => k), cuts: cuts1, zoom: 0.14 }, 'flash', 0.3));
    sc.push(S('title', 8.0, 12.0, { lines: [{ text: I.line1, font: 'he', size: 0.2, y: 0.5, anim: 'slam', shadow: true }], out: 0.2 }));
    for (let k = 0; k < 4; k++) sc.push(S('split', 12 + k * 2, 14 + k * 2, { items: [{ i: k * 3, dir: 1 }, { i: k * 3 + 1, dir: -1 }, { i: k * 3 + 2, dir: 1 }] }, 'whip', 0.35));
    const cuts2 = Array.from({ length: 26 }, (_, k) => k * 0.25);
    sc.push(S('beat', 20.0, END, { photos: Array.from({ length: 26 }, (_, k) => k + 5), cuts: cuts2, zoom: 0.18 }, 'flash', 0.3));
    sc.push(S('title', 24.0, END, { lines: [{ text: nm(I), font: 'he', size: 0.3, y: 0.46, anim: 'slam', color: '#fff', shadow: true }], out: 0.3 }));
    sc.push(S('fx', 0, END, { type: 'flash', times: Array.from({ length: 12 }, (_, k) => 4 + k * 2), a: 0.3, rate: 8 }));
    sc.push(S('fx', 0, END, { type: 'grain', a: 0.06 }));
  } else if (id === 'film') {
    sc.push(S('bg', 0, END, { type: 'solid', c1: '#2B2018' }));
    sc.push(S('title', 0.2, 3.2, { lines: [{ text: I.line1, font: 'he', size: 0.05, y: 0.43, anim: 'type', dur: 1.2 }, { text: nm(I), font: 'he', size: 0.12, y: 0.53, anim: 'type', delay: 1.1, dur: 1.2 }], out: 0.5 }));
    sc.push(S('strip', 3.0, 13.2, { cols: [{ x: 0.5, dir: -1 }], fw: 0.56, tilt: -3, speed: 0.5, sepia: '#d8b98a' }, 'fade', 0.8, 0.8));
    sc.push(S('strip', 13.0, 23.2, { cols: [{ x: 0.3, dir: 1 }, { x: 0.7, dir: -1 }], fw: 0.4, tilt: 3, speed: 0.55, sepia: '#d8b98a' }, 'fade', 0.9, 0.8));
    sc.push(S('cover', 23.0, END, { i: 3, kb: { z0: 1.0, z1: 1.14, x0: 0, x1: 0, y0: 0, y1: 0 }, tint: { color: '#8a5a2a', a: 0.22 } }, 'fade', 0.8));
    sc.push(S('title', 23.6, END, { lines: [{ text: I.date || I.line3 || I.line2, font: 'en', style: 'italic', size: 0.05, y: 0.86, anim: 'type', shadow: true }, { text: nm(I), font: 'he', size: 0.08, y: 0.78, anim: 'fade', shadow: true }], out: 0.5 }));
    sc.push(S('fx', 3, END, { type: 'tint', color: '#8a5a2a', a: 0.16 }));
    sc.push(S('fx', 0, END, { type: 'grain', a: 0.1 }));
    sc.push(S('fx', 0, END, { type: 'dust' }));
    sc.push(S('fx', 0, END, { type: 'vignette', v: 0.6 }));
  } else if (id === 'dream') {
    sc.push(S('bg', 0, END, { type: 'move', c1: '#F6EAF0', colors: ['#E6EEF5', '#F4D9E2', '#F4EBD6'] }));
    sc.push(S('fx', 0, END, { type: 'bokeh', n: 16, colors: ['#ffffff', '#F4D9E2', '#E6EEF5', '#F4EBD6'], a: 0.8, seed: 8 }));
    sc.push(S('fx', 0, END, { type: 'sparkle', n: 12, color: '#fff', seed: 6 }));
    sc.push(S('title', 0.2, 4.3, { lines: [{ text: I.line1, font: 'he', size: 0.06, y: 0.42, anim: 'blur' }, { text: nm(I), font: 'he', size: 0.15, y: 0.52, anim: 'blur', delay: 0.8, dur: 1.3 }, { text: I.nameEn || '', font: 'script', size: 0.09, y: 0.63, anim: 'fade', delay: 1.8 }], out: 0.7 }));
    for (let k = 0; k < 5; k++) sc.push(S('blurcard', 4.0 + k * 4.3, k === 4 ? END : 9.0 + k * 4.3, { i: k, cy: 0.5 }, 'blur', 1.2));
    if (I.line2) sc.push(S('title', 9.4, 12.2, { lines: [{ text: I.line2, font: 'en', style: 'italic', size: 0.055, y: 0.89, anim: 'fade', color: T.ink }], out: 0.5 }));
    if (I.date) sc.push(S('title', 17.7, 20.6, { lines: [{ text: I.date, font: 'he', size: 0.04, y: 0.89, anim: 'fade', color: T.ink }], out: 0.5 }));
    sc.push(S('fx', 23.4, END, { type: 'tint', color: '#ffffff', a: 0.5 }));
    sc.push(S('title', 23.8, END, { lines: [{ text: nm(I), font: 'he', size: 0.15, y: 0.5, anim: 'fade' }], out: 0.5 }));
  } else if (id === 'birthday') {
    sc.push(S('bg', 0, END, { type: 'grad' }));
    sc.push(S('fx', 0, END, { type: 'bunting' }));
    sc.push(S('fx', 0, END, { type: 'balloons', n: 9, seed: 17 }));
    sc.push(S('fx', 0, END, { type: 'confetti', bursts: [0.3, 4.6, 11.5, 18.4, 23.2], n: 80, seed: 12 }));
    sc.push(S('badge', 0, 4.9, { text: I.age || '1', x: 0.5, y: 0.42, r: 0.22, fill: T.accent }));
    sc.push(S('title', 0.2, 4.6, { lines: [{ text: I.line1, font: 'he', size: 0.08, y: 0.22, anim: 'rise' }, { text: nm(I), font: 'he', size: 0.12, y: 0.68, anim: 'pop', delay: 0.5 }], out: 0.4 }));
    const caps = [I.line1, I.date, nm(I), I.line2, I.line3, I.line1, I.date, I.line2];
    for (let k = 0; k < 8; k++) { const t0 = 4.4 + k * 2.3; sc.push(S('card', t0, t0 + 2.6, { i: k, from: k % 2 ? 'right' : 'left', rot: k % 2 ? 3.5 : -3.5, cy: 0.52, caption: caps[k], font: 'he', dur: 2.6, kb: { z0: 1, z1: 1.1, x0: 0, x1: 0, y0: 0, y1: 0 } })); }
    sc.push(S('title', 22.6, END, { lines: [{ text: I.line2, font: 'script', size: 0.12, y: 0.4, anim: 'pop' }, { text: nm(I), font: 'he', size: 0.11, y: 0.54, anim: 'pop', delay: 0.3 }], out: 0.5 }, 'fade', 0.5));
    sc.push(S('badge', 22.8, END, { text: I.age || '1', x: 0.5, y: 0.72, r: 0.1, fill: T.accent, weight: 400 }));
  } else if (id === 'wall') {
    sc.push(S('bg', 0, END, { type: 'grad' }));
    sc.push(S('fx', 0, END, { type: 'sparkle', n: 6, color: T.accent, seed: 15, a: 0.7 }));
    sc.push(S('title', 0.2, 3.5, { lines: [{ text: I.line1, font: 'he', size: 0.05, y: 0.43, anim: 'wipe' }, { text: nm(I), font: 'he', size: 0.11, y: 0.52, anim: 'letters', delay: 0.5, dur: 1.4 }], out: 0.5 }));
    const fr = [[0.07, 0.13, 0.56, 0.26], [0.67, 0.13, 0.26, 0.26], [0.07, 0.43, 0.26, 0.26], [0.37, 0.43, 0.56, 0.26], [0.07, 0.73, 0.56, 0.2], [0.67, 0.73, 0.26, 0.2]];
    sc.push(S('wall', 3.3, 23.2, { frames: fr.map(([x, y, w, h], k) => ({ x, y, w, h, i: k, t: 0.1 + k * 1.7, swaps: [{ t: 11.5 + k * 1.3, i: k + 6 }, { t: 15.5 + k * 0.7, i: k + 12 }] })), frame: T.accent }, 'fade', 0.7, 0.6));
    sc.push(S('title', 3.6, 23.0, { lines: [{ text: nm(I), font: 'he', size: 0.05, y: 0.075, anim: 'fade' }], out: 0.5 }));
    sc.push(S('card', 22.8, END, { i: 0, from: 'bottom', rot: 0, cy: 0.5, caption: I.line2 || I.date, font: 'he', dur: 3.8, border: '#fff', pill: T.accent, kb: { z0: 1, z1: 1.1, x0: 0, x1: 0, y0: 0, y1: 0 } }, 'zoomIn', 0.8));
  } else if (id === 'halaka') {
    const gold = T.accent, navy = T.ink;
    sc.push(S('bg', 0, END, { type: 'grad' }));
    sc.push(S('fx', 0, END, { type: 'stars', n: 36, color: gold, a: 0.9, seed: 7 }));
    sc.push(S('fx', 0, END, { type: 'sparkle', n: 12, color: gold, seed: 13 }));
    sc.push(S('fx', 0, END, { type: 'confetti', bursts: [0.3, 4.4, 12.9, 21.5, 24], n: 70, seed: 14, colors: T.palette }));
    sc.push(S('badge', 0, 4.7, { text: I.age || '3', x: 0.5, y: 0.28, r: 0.15, fill: navy, ring: gold, ink: '#E4C779' }));
    sc.push(S('title', 0.2, 4.4, { lines: [{ text: I.line1, font: 'he', size: 0.12, y: 0.5, anim: 'rise', delay: 0.2 }, { text: nm(I), font: 'he', size: 0.13, y: 0.62, anim: 'letters', delay: 0.8, dur: 1.3 }, { text: I.line2, font: 'he', size: 0.05, y: 0.75, anim: 'fade', delay: 2, color: gold }], out: 0.5 }));
    sc.push(S('arch', 4.3, 9.0, { i: 0, cy: 0.46, outline: gold, kb: kb(0, 1, 1.12) }, 'circle', 0.8));
    sc.push(S('card', 8.6, 13.3, { i: 1, from: 'left', rot: -2, cy: 0.5, border: '#fff', pill: navy, caption: I.line3, dur: 4.7, kb: kb(1, 1, 1.1) }));
    sc.push(S('arch', 12.9, 17.6, { i: 2, cy: 0.46, outline: gold, kb: kb(2, 1, 1.12) }, 'circle', 0.8));
    sc.push(S('card', 17.2, 21.9, { i: 3, from: 'right', rot: 2, cy: 0.5, border: '#fff', pill: navy, caption: I.date, dur: 4.7, kb: kb(3, 1, 1.1) }));
    sc.push(S('arch', 21.5, END, { i: 4, cy: 0.46, outline: gold, kb: kb(4, 1, 1.12) }, 'circle', 0.8));
    sc.push(S('fx', 23.8, END, { type: 'tint', color: '#ffffff', a: 0.4 }));
    sc.push(S('title', 24.0, END, { lines: [{ text: nm(I), font: 'he', size: 0.13, y: 0.5, anim: 'fade' }, { text: I.date, font: 'he', size: 0.045, y: 0.6, anim: 'fade', delay: 0.4, color: gold }], out: 0.5 }));
  }
  sc.push(logoScene(T));
  return { id, total: TEMPLATE_SECONDS, bpm: meta.bpm, theme: T, scenes: sc };
}

// ---------- משפחת התבניות הקינטיות ----------
// כל תבנית היא תסריט של קטעים (מסך מצלמה, אות אחר אות, כרטיסים, כפתור, מילים בקצב, תמונה בשני גוונים...)
// שמתוזמנים לפעמות של פס הקול שלה, ועם אפשרויות סגנון שונות לכל תבנית.
type Seg = 'rec' | 'vert' | 'kin' | 'cards' | 'btn' | 'beat' | 'duo' | 'photo' | 'big';
interface KStyle {
  script: [Seg, number][]; titleAnim: string; wordAnim: string; smallAnim: string; trans: TransKind; flash: string; rec: string;
  duo: [string, string]; recDark?: boolean; glowText?: string; shapes?: boolean; bgGrid?: boolean; bar: string; btnColor: string; cardsShade: string; tcSkew: number;
}
const KSTYLES: Record<string, KStyle> = {
  rec: { script: [['rec', 4], ['vert', 2], ['kin', 2.4], ['cards', 3.4], ['btn', 2], ['beat', 4], ['duo', 3], ['big', 2.6]], titleAnim: 'smear', wordAnim: 'slam', smallAnim: 'whip', trans: 'whipH', flash: '#ffffff', rec: '#ffffff', duo: ['#6a1b9a', '#ff5fa2'], shapes: true, bar: '#c04bff', btnColor: '#ffffff', cardsShade: 'rgba(18,8,24,.6)', tcSkew: 0 },
  kinetic: { script: [['kin', 3], ['beat', 4], ['cards', 3.5], ['kin', 2.5], ['duo', 3], ['beat', 3.5], ['big', 2.5]], titleAnim: 'whip', wordAnim: 'slam', smallAnim: 'smear', trans: 'whipH', flash: '#ffffff', rec: '#ffffff', duo: ['#5b2bd6', '#e879f9'], shapes: true, bar: '#a855f7', btnColor: '#ffffff', cardsShade: 'rgba(15,11,29,.62)', tcSkew: 1 },
  flashw: { script: [['photo', 3], ['kin', 2.2], ['beat', 3.6], ['duo', 3], ['photo', 3], ['beat', 3.6], ['big', 2.6]], titleAnim: 'zoom', wordAnim: 'slam', smallAnim: 'whip', trans: 'wipeR', flash: '#ffffff', rec: '#ffffff', duo: ['#7b2ff7', '#ff8bc1'], shapes: true, bar: '#f0489a', btnColor: '#1d1426', cardsShade: 'rgba(255,255,255,.5)', tcSkew: 2 },
  goldblk: { script: [['rec', 3.2], ['kin', 3], ['btn', 2], ['photo', 3.4], ['beat', 3.6], ['duo', 3.2], ['big', 2.8]], titleAnim: 'glitch', wordAnim: 'glitch', smallAnim: 'fade', trans: 'glitch', flash: '#f6e2a8', rec: '#f6e2a8', duo: ['#6b4a14', '#f0cf7a'], bar: '#f0cf7a', btnColor: '#f6e2a8', cardsShade: 'rgba(11,9,7,.6)', tcSkew: 3 },
  rose: { script: [['kin', 3], ['cards', 4], ['btn', 2.2], ['duo', 3.2], ['photo', 3.4], ['kin', 3], ['big', 2.8]], titleAnim: 'blur', wordAnim: 'pop', smallAnim: 'rise', trans: 'zoomBlur', flash: '#ffffff', rec: '#ffffff', duo: ['#b4636d', '#f6c9c4'], bar: '#c9777f', btnColor: '#5b3a36', cardsShade: 'rgba(247,236,231,.55)', tcSkew: 4 },
  ocean: { script: [['rec', 3.6], ['kin', 2.6], ['cards', 3.6], ['beat', 3.4], ['photo', 3], ['vert', 2.2], ['big', 2.6]], titleAnim: 'whip', wordAnim: 'zoom', smallAnim: 'whip', trans: 'whipH', flash: '#bdf4ff', rec: '#bdf4ff', duo: ['#0e4a66', '#22d3ee'], shapes: true, bar: '#22d3ee', btnColor: '#ffffff', cardsShade: 'rgba(6,20,31,.62)', tcSkew: 5 },
  ember: { script: [['beat', 3.4], ['photo', 2.8], ['kin', 2.4], ['beat', 3.4], ['duo', 3], ['cards', 3.4], ['big', 2.8]], titleAnim: 'slam', wordAnim: 'slam', smallAnim: 'whip', trans: 'wipeL', flash: '#ff6b2c', rec: '#ffffff', duo: ['#c2410c', '#fdba74'], shapes: true, bar: '#ff6b2c', btnColor: '#2a140b', cardsShade: 'rgba(255,243,230,.5)', tcSkew: 6 },
  forest: { script: [['photo', 3.4], ['vert', 2.4], ['kin', 3], ['cards', 4], ['duo', 3.2], ['kin', 2.8], ['big', 3]], titleAnim: 'blur', wordAnim: 'pop', smallAnim: 'fade', trans: 'zoomBlur', flash: '#e8f5c8', rec: '#e8f5c8', duo: ['#14532d', '#a3b86c'], bar: '#a3b86c', btnColor: '#f4efe0', cardsShade: 'rgba(10,30,22,.6)', tcSkew: 7 },
  neon: { script: [['kin', 2.6], ['vert', 2.2], ['beat', 3.6], ['cards', 3.4], ['btn', 2], ['beat', 3.6], ['big', 2.8]], titleAnim: 'zoom', wordAnim: 'slam', smallAnim: 'whip', trans: 'glitch', flash: '#7dffe0', rec: '#7dffe0', duo: ['#0a5a4a', '#ff7ac0'], glowText: '#00e5b0', shapes: true, bar: '#ff3d9a', btnColor: '#7dffe0', cardsShade: 'rgba(10,6,20,.6)', tcSkew: 8 },
  bronze: { script: [['rec', 3.4], ['kin', 2.8], ['photo', 3.2], ['cards', 3.6], ['duo', 3.2], ['btn', 2.2], ['big', 2.8]], titleAnim: 'smear', wordAnim: 'pop', smallAnim: 'fade', trans: 'zoomBlur', flash: '#f6ebdc', rec: '#f6ebdc', duo: ['#5a3a28', '#e9c9a6'], bar: '#d9b48b', btnColor: '#f6ebdc', cardsShade: 'rgba(29,19,14,.6)', tcSkew: 9 },
};

function buildKinetic(id: string, I: TplInput, meta: TemplateMeta): Plan {
  const T = meta.theme, st = KSTYLES[id], B = 60 / meta.bpm, END = 26.6, name = nm(I);
  const sc: Scene[] = [];
  const grad = T.grad!, light = !!T.light;
  const H = { font: 'he', weight: 800 } as const;
  const texts = [I.line1, I.line2, I.line3].filter(Boolean);
  let ti = 0; const next = () => texts[ti++ % Math.max(1, texts.length)] || name;
  const toks = [...texts.join(' ').split(/\s+/).filter(Boolean)];
  let pi = 0; const nextPhoto = () => pi++;
  const snap = (t: number) => Math.round(t / B) * B;
  const glowP = { type: 'glow', c1: T.bg, glows: T.glows, gridRgb: light ? '90,60,70' : '255,255,255', gridA: light ? 0.05 : 0.045, dotColor: light ? '#a06070' : '#ffffff', dotA: light ? 0.6 : 1, seed: 5 + st.tcSkew };
  sc.push(S('bg', 0, END, id === 'flashw' || id === 'ember' ? { type: 'glow', c1: T.bg, glows: T.glows, grid: false, dots: 16, dotColor: T.accent, dotA: 0.5 } : glowP));
  // גבולות הקטעים, מוצמדים לפעמות
  const total = st.script.reduce((a, [, w]) => a + w, 0), bounds: number[] = [0]; let acc = 0;
  st.script.forEach(([, w], k) => { acc += w; bounds.push(k === st.script.length - 1 ? END : Math.min(END, snap((acc / total) * 26))); });
  const flashes: number[] = [];
  const kb2 = (i: number) => ({ z0: i % 2 ? 1.16 : 1.02, z1: i % 2 ? 1.02 : 1.16, x0: i % 3 === 0 ? -0.4 : 0.4, x1: i % 3 === 0 ? 0.4 : -0.4, y0: 0, y1: i % 2 ? 0.2 : -0.2 });
  const tint = (c: string) => ({ color: c, a: light ? 0 : 0.06 });

  st.script.forEach(([seg], k) => {
    const t0 = bounds[k], t1 = bounds[k + 1], d = t1 - t0, last = k === st.script.length - 1;
    if (k > 0) flashes.push(t0);
    const inK = k === 0 ? undefined : st.trans;
    if (seg === 'rec') {
      const piece = Math.max(1.4, snap(d / Math.max(1, Math.round(d / (4 * B)))));
      for (let q = 0, a = t0; a < t1 - 0.2; q++, a += piece) {
        const b = Math.min(t1, a + piece), ph = nextPhoto();
        sc.push(S('cover', a, b, { i: ph, kb: kb2(ph), tint: tint(T.accent) }, q === 0 && k > 0 ? inK : 'flash', 0.22));
        sc.push(S('fx', a, b, { type: 'shade', top: 0.3, bot: 0.55 }));
        sc.push(S('rec', a, b, { tc0: 2 + st.tcSkew * 3.1 + (a - t0), color: st.rec }));
        if (q > 0) flashes.push(a);
      }
      sc.push(S('title', t0 + piece * 0.6, Math.min(t1, t0 + piece * 2.4), { lines: [{ text: next(), ...H, size: 0.062, y: 0.84, anim: st.smallAnim, color: '#fff', shadow: true }], out: 0.25 }));
    } else if (seg === 'vert') {
      sc.push(S('title', t0, t1, { lines: [{ text: name, ...H, size: 0.18, y: 0.52, anim: 'vert', step: Math.max(0.16, B * 0.6), color: T.ink, grad, glow: st.glowText }, { text: next(), ...H, size: 0.058, y: 0.12, anim: st.smallAnim, color: T.accent, delay: 0.3 }], out: 0.12, drift: 0.06 }, inK, 0.4));
    } else if (seg === 'kin') {
      const big = next(), small = next();
      sc.push(S('title', t0, t1, { lines: [{ text: small, ...H, size: 0.058, y: 0.4, anim: st.smallAnim, color: T.accent, delay: 0.1 }, { text: big, ...H, size: 0.17, y: 0.5, anim: st.titleAnim, color: T.ink, grad, glow: st.glowText, delay: 0.25, dur: 0.6 }], out: 0.12, drift: 0.07 }, inK, 0.4));
      if (st.shapes) sc.push(S('fx', t0, t1, { type: 'shapes', bursts: [t0 + 0.3], colors: T.palette, ox: 0.5, oy: 0.5, n: 24, seed: 40 + k }));
    } else if (seg === 'cards') {
      const base = nextPhoto(); nextPhoto(); nextPhoto(); nextPhoto(); nextPhoto();
      const L = [[0.3, 0.24, 0.4, 0.25, -2, -0.4], [0.72, 0.37, 0.38, 0.2, 2, 0.4], [0.37, 0.51, 0.36, 0.25, -3, -0.4], [0.73, 0.66, 0.4, 0.23, 2, 0.4], [0.35, 0.79, 0.38, 0.21, -2, -0.4]];
      sc.push(S('cards', t0, t1, { bi: base, shade: st.cardsShade, items: L.map(([x, y, w, h, rot, dx], q) => ({ i: base + q, x, y, w, h, rot, dx, t: 0.1 + q * Math.max(0.28, d / 8) })) }, inK, 0.4, 0.2));
      sc.push(S('title', t0 + 0.4, t1, { lines: [{ text: next(), ...H, size: 0.046, y: 0.06, anim: st.smallAnim, color: T.ink, shadow: !light }], out: 0.3 }));
      if (st.shapes) sc.push(S('fx', t0, t1, { type: 'shapes', bursts: [t0 + 0.2], colors: T.palette, ox: 0.5, oy: 0.52, n: 28, seed: 70 + k }));
    } else if (seg === 'btn') {
      sc.push(S('btn', t0, t1, { y: 0.5, small: next(), text: next(), color: st.btnColor, smallColor: light ? 'rgba(40,20,30,.6)' : 'rgba(255,255,255,.75)', bar: st.bar, font: 'he' }, inK, 0.3));
    } else if (seg === 'beat') {
      const step = Math.max(B, snap(d / Math.max(4, Math.round(d / B))));
      const list = [name, ...toks, name]; let q = 0;
      for (let a = t0; a < t1 - 0.05; a += step, q++) {
        const w = list[q % list.length], b = Math.min(t1, a + step), alt = q % 2 === 0;
        if (q % 3 === 2) {
          const ph = nextPhoto();
          sc.push(S('cover', a, b, { i: ph, kb: kb2(ph), tint: tint(T.accent) }));
          sc.push(S('fx', a, b, { type: 'shade', top: 0.2, bot: 0.5, rgb: light ? '40,20,30' : '0,0,0' }));
          sc.push(S('title', a, b, { lines: [{ text: w, ...H, size: 0.14, y: 0.78, anim: st.wordAnim, color: '#fff', shadow: true }], out: 0.04 }));
        } else sc.push(S('title', a, b, { lines: [{ text: w, ...H, size: alt ? 0.22 : 0.18, y: 0.5, anim: st.wordAnim, color: T.ink, grad: alt ? undefined : grad, glow: st.glowText }], out: 0.04, drift: 0.05 }));
        flashes.push(a);
      }
    } else if (seg === 'duo') {
      const ph = nextPhoto();
      sc.push(S('duo', t0, t1, { i: ph, rect: { x: 0.1, y: 0.13, w: 0.8, h: 0.5 }, c1: st.duo[0], c2: st.duo[1] }, inK, 0.4, 0.2));
      sc.push(S('title', t0 + 0.2, t1, { lines: [{ text: name, ...H, size: 0.16, y: 0.76, anim: st.titleAnim === 'glitch' ? 'glitch' : 'whip', color: T.ink, grad, glow: st.glowText }, { text: next(), ...H, size: 0.055, y: 0.87, anim: st.smallAnim, color: T.accent, delay: 0.35 }], out: 0.2, drift: 0.04 }));
    } else if (seg === 'photo') {
      const ph = nextPhoto();
      sc.push(S('cover', t0, t1, { i: ph, kb: kb2(ph), tint: tint(T.accent) }, k === 0 ? undefined : inK, 0.35));
      sc.push(S('fx', t0, t1, { type: 'shade', top: 0.25, bot: 0.62, rgb: light ? '40,20,30' : '0,0,0' }));
      sc.push(S('title', t0 + 0.25, t1, { lines: [{ text: next(), ...H, size: 0.125, y: 0.5, anim: st.titleAnim, color: '#fff', shadow: true, glow: st.glowText }, { text: next(), ...H, size: 0.052, y: 0.62, anim: st.smallAnim, color: '#fff', delay: 0.35, shadow: true }], out: 0.2, drift: 0.05 }));
    } else if (seg === 'big') {
      sc.push(S('title', t0, t1, { lines: [{ text: name, ...H, size: 0.26, y: 0.46, anim: 'zoom', color: T.ink, grad, glow: st.glowText, dur: 0.6 }, { text: I.date || I.nameEn || next(), ...H, size: 0.055, y: 0.6, anim: st.smallAnim, color: T.accent, delay: 0.5 }], out: last ? 0.5 : 0.15, drift: 0.06 }, inK, 0.3));
      if (st.shapes) sc.push(S('fx', t0, t1, { type: 'shapes', bursts: [t0 + 0.2, t0 + 1.0], colors: T.palette, ox: 0.5, oy: 0.46, n: 30, seed: 90 }));
    }
  });
  sc.push(S('fx', 0, END, { type: 'flash', times: flashes, a: light ? 0.28 : 0.3, rate: 12, color: st.flash }));
  // סיום: רקע זוהר והלוגו
  sc.push(S('bg', LOGO_AT - 0.4, TEMPLATE_SECONDS, glowP, 'fade', 0.5));
  sc.push(S('logo', LOGO_AT, TEMPLATE_SECONDS, { bg: 'none', ink: light ? T.ink : '#ffffff', mark: grad[0] === '#FFFFFF' ? ['#ffffff', T.accent] : [grad[1], grad[0]], markGlow: !light, line: true }, 'fade', 0.7));
  return { id, total: TEMPLATE_SECONDS, bpm: meta.bpm, theme: T, scenes: sc };
}

// ---------- משפחת אינסטגרם: שלושה סרטונים מקוריים ----------
function instaLogo(sc: Scene[], T: Theme) {
  sc.push(S('bg', LOGO_AT - 0.4, TEMPLATE_SECONDS, { type: 'glow', c1: T.bg, glows: T.glows, gridRgb: '255,255,255', gridA: 0.04, dotColor: '#ffffff', seed: 9 }, 'fade', 0.5));
  sc.push(S('logo', LOGO_AT, TEMPLATE_SECONDS, { bg: 'none', ink: '#ffffff', mark: [T.grad![1], T.grad![0]], markGlow: true, line: true }, 'fade', 0.7));
}

function buildInsta(id: string, I: TplInput, meta: TemplateMeta): Plan {
  const T = meta.theme, name = nm(I), sc: Scene[] = [], H = { font: 'he', weight: 800 } as const, grad = T.grad!;
  const kb = (z0: number, z1: number, x0 = 0, x1 = 0) => ({ z0, z1, x0, x1, y0: 0, y1: 0 });
  const second = I.date || I.nameEn || '';
  if (id === 'freeze') {
    // 0-14: האצה, 14-17.8: תריס והקפאה, 17.8-26: תנועה איטית ואור חם
    sc.push(S('bg', 0, 26.6, { type: 'glow', c1: T.bg, glows: T.glows, gridA: 0.03, seed: 4 }));
    sc.push(S('ramp', 0, FREEZE_RAMP.dur, { dur: FREEZE_RAMP.dur, p0: FREEZE_RAMP.p0, p1: FREEZE_RAMP.p1, labels: ['יום ראשון', 'שבוע', 'חודש', 'שלושה חודשים', 'חצי שנה', 'שנה', 'שנתיים'], accent: T.accent, cy: 0.4 }));
    sc.push(S('title', 1.0, 6.4, { lines: [{ text: I.line1 || 'הם גדלים כל כך מהר', ...H, size: 0.085, y: 0.15, anim: 'slam', color: '#fff', shadow: true, delay: 0 }], out: 0.4 }));
    sc.push(S('title', 7.0, 13.6, { lines: [{ text: name, ...H, size: 0.07, y: 0.15, anim: 'whip', color: '#fff', shadow: true, delay: 0 }], out: 0.4 }));
    sc.push(S('shutter', FREEZE.at, 17.8, { i: 0, closeEnd: 0.45, openAt: FREEZE.openAt, openEnd: FREEZE.openEnd, clickAt: FREEZE.click, flood0: FREEZE.openEnd, flood1: 3.5, beats: FREEZE.beats, tag: 'FREEZE' }));
    // הזמן הולך לאט
    sc.push(S('cover', 17.8, 21.6, { i: 1, kb: kb(1.02, 1.1, 0.4, -0.2), tint: { color: T.accent, a: 0.05 } }, 'blur', 0.7));
    sc.push(S('cover', 21.6, 24.4, { i: 2, kb: kb(1.1, 1.02, -0.3, 0.3), tint: { color: T.accent, a: 0.05 } }, 'zoomBlur', 0.6));
    sc.push(S('cover', 24.4, 26.6, { i: 3, kb: kb(1.02, 1.08, 0, 0), tint: { color: '#000000', a: 0.28 } }, 'zoomBlur', 0.6));
    sc.push(S('fx', 17.8, 26.6, { type: 'shade', top: 0.3, bot: 0.55 }));
    sc.push(S('fx', 17.8, 26.6, { type: 'bokeh', colors: ['#ffffff', '#ffd3dc', T.accent], n: 16, add: true, a: 0.55, seed: 8 }));
    sc.push(S('fx', 17.8, 26.6, { type: 'dust' }));
    sc.push(S('title', 18.3, 21.3, { lines: [{ text: I.line2 || 'אז עוצרים את הזמן', ...H, size: 0.085, y: 0.8, anim: 'blur', color: '#fff', shadow: true, dur: 1.1 }], out: 0.5 }));
    sc.push(S('title', 21.9, 24.2, { lines: [{ text: I.line3 || 'ושומרים אותו לתמיד', ...H, size: 0.082, y: 0.8, anim: 'blur', color: '#fff', shadow: true, dur: 1.1 }], out: 0.5 }));
    sc.push(S('title', 24.6, 26.6, { lines: [{ text: name, ...H, size: 0.22, y: 0.46, anim: 'zoom', color: '#fff', grad, glow: T.accent, dur: 0.8 }, ...(second ? [{ text: second, ...H, size: 0.05, y: 0.6, anim: 'rise', color: '#fff', delay: 0.5 }] : [])], out: 0.3, drift: 0.05 }));
    sc.push(S('fx', 0, 26.6, { type: 'flash', times: [FREEZE.at + FREEZE.click, FREEZE.at], a: 0.9, rate: 12, color: '#ffffff' }));
    instaLogo(sc, T);
  } else if (id === 'tunnel') {
    const BR = 19.6;
    sc.push(S('tunnel', 0, BR + 0.2, {
      n: 30, dz: 0.55, v0: 1.5, v1: 9, beat: 0.5, core: ['#ffffff', '#8b5cf6'], i0: 1, hero: 0, breakAt: BR,
      words: [
        { text: I.line1 || 'כל תמונה', t: 2.0, dur: 3.2, grad: ['#ffffff', '#c4b5fd'] },
        { text: I.line2 || 'היא דלת', t: 5.6, dur: 3.0, grad: ['#ffffff', '#a5f3fc'] },
        { text: I.line3 || 'לרגע שנשאר', t: 9.0, dur: 2.8, grad: ['#ffffff', '#f5d0fe'] },
        { text: name, t: 12.2, dur: 3.4, size: 0.2, grad: ['#fff7ad', '#ff9ad5'] },
        { text: second || 'לתמיד', t: 16.0, dur: 2.5, size: 0.14, grad: ['#ffffff', '#c4b5fd'] },
      ],
    }));
    // נשימה: התמונה הגיבורה בשקט
    sc.push(S('cover', BR, 26.6, { i: 0, kb: kb(1.0, 1.1, 0.2, -0.2), tint: { color: '#8b5cf6', a: 0.05 } }));
    sc.push(S('fx', BR + 0.4, 26.6, { type: 'shade', top: 0.25, bot: 0.55 }));
    sc.push(S('fx', BR + 0.4, 26.6, { type: 'bokeh', colors: ['#ffffff', '#c4b5fd', '#a5f3fc'], n: 18, add: true, a: 0.5, seed: 12 }));
    sc.push(S('fx', BR + 0.4, 26.6, { type: 'sparkle', color: '#ffffff', n: 14, seed: 4 }));
    sc.push(S('title', BR + 1.2, 26.6, { lines: [{ text: name, ...H, size: 0.2, y: 0.5, anim: 'zoom', color: '#fff', grad, glow: T.accent, dur: 0.9 }, { text: I.line3 || second || 'לרגע שנשאר', ...H, size: 0.05, y: 0.62, anim: 'blur', color: '#fff', delay: 0.9, shadow: true }], out: 0.3, drift: 0.05 }));
    sc.push(S('fx', 0, 26.6, { type: 'flash', times: [BR], a: 1, rate: 5.5, color: '#ffffff' }));
    instaLogo(sc, T);
  } else if (id === 'palette') {
    sc.push(S('adapt', 0, LOGO_AT, { intro: 3, title: I.name, top: I.line1, sub: I.line2, age: I.age, header: [I.name, I.date].filter(Boolean).join(' · ') }));
    sc.push(logoScene(T));
  } else if (id === 'kaleido') {
    // כל "פעמה" = 0.5 שניות; ירידה (drop) ב-12.0
    sc.push(S('bg', 0, 26.6, { type: 'glow', c1: T.bg, glows: T.glows, gridA: 0.03, seed: 6 }));
    const KS = (t0: number, t1: number, o: Record<string, any>, inK?: TransKind, inDur?: number) => sc.push(S('kaleido', t0, t1, { beat: 0.5, ox: 0.12, ...o }, inK, inDur));
    KS(0, 2, { segs: 6, i: 1, spin: 0.35, hue: 280, hueA: 0.3 }, 'fade', 0.8);
    KS(2, 4, { segs: 8, i: 2, spin: 0.4, hue: 330, hueA: 0.34 }, 'zoomBlur', 0.3);
    KS(4, 6, { segs: 8, i: 3, spin: -0.5, spin0: 1, hue: 40, hueA: 0.34 }, 'whipH', 0.3);
    KS(6, 8, { segs: 12, i: 4, spin: 0.6, hue: 190, hueA: 0.34 }, 'zoomBlur', 0.3);
    KS(8, 10, { segs: 12, i: 5, spin: -0.8, spin0: 2, hue: 300, hueA: 0.36 }, 'glitch', 0.3);
    for (let q = 0; q < 4; q++) KS(10 + q * 0.5, 10.5 + q * 0.5, { segs: 16, i: 6 + q, spin: 1.2, spin0: q, hue: 60 + q * 70, hueA: 0.4 }, q === 0 ? 'zoomBlur' : undefined, 0.2);
    sc.push(S('title', 0.8, 4.0, { lines: [{ text: I.line1 || 'תסתכלו מקרוב', ...H, size: 0.09, y: 0.14, anim: 'whip', color: '#fff', shadow: true }], out: 0.3 }));
    sc.push(S('title', 4.5, 7.8, { lines: [{ text: I.line2 || 'כל רגע הוא עולם שלם', ...H, size: 0.075, y: 0.86, anim: 'smear', color: '#fff', shadow: true }], out: 0.3 }));
    // הירידה: הפתעה ושם גדול
    sc.push(S('cover', 12, 16, { i: 0, kb: kb(1.5, 1.02, 0, 0), tint: { color: T.accent, a: 0.05 } }, 'zoomIn', 0.35));
    sc.push(S('fx', 12, 16, { type: 'shade', top: 0.15, bot: 0.6 }));
    sc.push(S('fx', 12, 16, { type: 'confetti', bursts: [12.05], colors: T.palette, n: 70, ox: 0.5, oy: 0.55, seed: 3 }));
    sc.push(S('fx', 12, 16, { type: 'shapes', bursts: [12.05, 13.0], colors: T.palette, ox: 0.5, oy: 0.4, n: 24, seed: 9 }));
    sc.push(S('title', 12.1, 16, { lines: [{ text: name, ...H, size: 0.26, y: 0.46, anim: 'slam', color: '#fff', grad, glow: T.accent }, { text: second || I.line3 || '', ...H, size: 0.05, y: 0.6, anim: 'whip', color: '#fff', delay: 0.5, shadow: true }], out: 0.3, drift: 0.05 }));
    // תכשיט: התמונה האמיתית במרכז הקליידוסקופ
    KS(16, 22, { segs: 8, i: 2, spin: 0.22, jewel: { i: 0, r: 0.22, r0: 0.05 }, hue: 320, hueA: 0.28 }, 'circle', 0.5);
    sc.push(S('title', 17.0, 21.6, { lines: [{ text: I.line3 || 'ובמרכז שלו', ...H, size: 0.075, y: 0.12, anim: 'blur', color: '#fff', shadow: true }, ...(second ? [{ text: second, ...H, size: 0.045, y: 0.9, anim: 'rise', color: '#fff', delay: 0.6, shadow: true }] : [])], out: 0.4 }));
    KS(22, 24, { segs: 6, i: 3, spin: 0.5, jewel: { i: 0, r: 0.27 }, hue: 40, hueA: 0.3 }, 'zoomBlur', 0.3);
    KS(24, 25.2, { segs: 4, i: 4, spin: 0.7, jewel: { i: 0, r: 0.34 }, hue: 200, hueA: 0.3 }, 'zoomBlur', 0.2);
    KS(25.2, 26.6, { segs: 2, i: 0, spin: 0.8, jewel: { i: 0, r: 0.46 }, hue: 280, hueA: 0.2 }, 'zoomBlur', 0.2);
    sc.push(S('fx', 0, 26.6, { type: 'flash', times: [2, 4, 6, 8, 10, 10.5, 11, 11.5, 12, 16, 22, 24, 25.2], a: 0.35, rate: 10, color: '#ffffff' }));
    sc.push(S('fx', 11.9, 12.4, { type: 'flash', times: [12], a: 1, rate: 8, color: '#ffffff' }));
    instaLogo(sc, T);
  }
  return { id, total: TEMPLATE_SECONDS, bpm: meta.bpm, theme: T, scenes: sc };
}
