import type { Plan, Scene, Theme, TplInput, TransKind } from './videoScenes';

// עשר תבניות וידאו של 30 שניות. כל תבנית נבנית מסצנות, ותזמון הסצנות צמוד לקצב המוזיקה שלה:
// BPM = 8 × מספר התיבות, כך ש-30 שניות = מספר שלם של תיבות.

export const TEMPLATE_SECONDS = 30;
const LOGO_AT = 26;

export interface TemplateMeta {
  id: string; name: string; blurb: string; bpm: number; bars: number; music: string;
  usesAge?: boolean; defaultAge?: string; swatch: [string, string]; theme: Theme;
}

const mk = (o: Partial<Theme> & Pick<Theme, 'bg' | 'bg2' | 'ink' | 'accent' | 'he' | 'en'>): Theme => ({
  soft: o.accent, script: o.en, palette: ['#E7B5A5', '#F2D6A8', '#B8C9A9', '#C9B7D9', '#ffffff'], ...o,
});

export const TEMPLATES: TemplateMeta[] = [
  { id: 'lullaby', name: 'שיר ערש', blurb: 'ניו בורן. קשתות רכות, כוכבים וקרם, פס קול של תיבת נגינה.', bpm: 64, bars: 8, music: 'lullaby', swatch: ['#F7EFE7', '#EFD9CF'],
    theme: mk({ bg: '#F7EFE7', bg2: '#EFD9CF', ink: '#6A4F43', soft: '#B99A86', accent: '#C8A27C', he: 'Playpen Sans Hebrew', en: 'Great Vibes', script: 'Great Vibes' }) },
  { id: 'polaroid', name: 'פולארויד', blurb: 'תמונות נופלות כמו פולארויד על שולחן, עם כיתוב בכתב יד.', bpm: 96, bars: 12, music: 'acoustic', swatch: ['#EADFCF', '#B9825A'],
    theme: mk({ bg: '#EADFCF', bg2: '#DCC9AE', ink: '#4A3A30', accent: '#B9825A', he: 'Gveret Levin', en: 'Dancing Script', script: 'Dancing Script' }) },
  { id: 'cinema', name: 'קולנועי', blurb: 'פסים שחורים, תנועת מצלמה איטית, כותרות מוקלדות ופסנתר.', bpm: 80, bars: 10, music: 'cinema', swatch: ['#141110', '#D9A36B'],
    theme: mk({ bg: '#141110', bg2: '#2B211B', ink: '#F3E9DC', accent: '#D9A36B', he: 'Frank Ruhl Libre', en: 'Cormorant Garamond', script: 'Cormorant Garamond', dark: true }) },
  { id: 'collage', name: 'קולאז׳ חי', blurb: 'משבצות קופצות על הקצב, קונפטי ושם גדול. מודרני ושמח.', bpm: 128, bars: 16, music: 'modern', swatch: ['#F3E4D8', '#E0A18C'],
    theme: mk({ bg: '#F3E4D8', bg2: '#EAD2C4', ink: '#5A4033', accent: '#E0A18C', he: 'Rubik', en: 'Montserrat', script: 'Montserrat' }) },
  { id: 'reel', name: 'ריל מהיר', blurb: 'חיתוכים בקצב, הבזקים ושם גדול. אנרגיה לרשתות.', bpm: 120, bars: 15, music: 'energy', swatch: ['#1F1713', '#FF7A59'],
    theme: mk({ bg: '#1F1713', bg2: '#33261E', ink: '#FFF4E8', accent: '#FF7A59', he: 'Karantina', en: 'Montserrat', script: 'Montserrat', dark: true }) },
  { id: 'film', name: 'פילם וינטג׳', blurb: 'סרט צילום שנע על המסך, גוון חם, אבק וכתיבה במכונת כתיבה.', bpm: 88, bars: 11, music: 'vintage', swatch: ['#2B2018', '#C9A06B'],
    theme: mk({ bg: '#2B2018', bg2: '#3A2C21', ink: '#F2E3C6', accent: '#C9A06B', he: 'Frank Ruhl Libre', en: 'Playfair Display', script: 'Playfair Display', dark: true }) },
  { id: 'dream', name: 'חלומי פסטל', blurb: 'רקע מטושטש בצבעי פסטל, זוהר וניצוצות. רך ורגוע.', bpm: 56, bars: 7, music: 'dream', swatch: ['#F6EAF0', '#D8A7B8'],
    theme: mk({ bg: '#F6EAF0', bg2: '#E6EEF5', ink: '#7A6577', accent: '#D8A7B8', he: 'Heebo', en: 'Cormorant Garamond', script: 'Dancing Script' }) },
  { id: 'birthday', name: 'יום הולדת', blurb: 'דגלונים, בלונים וקונפטי, עם מספר גדול של הגיל.', bpm: 104, bars: 13, music: 'playful', usesAge: true, defaultAge: '1', swatch: ['#FFF3E4', '#F28C6B'],
    theme: mk({ bg: '#FFF3E4', bg2: '#FFE0D0', ink: '#5B4136', accent: '#F28C6B', he: 'Suez One', en: 'Dancing Script', script: 'Dancing Script', palette: ['#F28C6B', '#F6C453', '#8CC7B5', '#B7A0D8', '#F29BB5'] }) },
  { id: 'wall', name: 'קיר משפחה', blurb: 'מסגרות זהב שנתלות אחת אחת על קיר, ופסנתר עם כינורות.', bpm: 72, bars: 9, music: 'emotional', swatch: ['#F6F1E9', '#B8935A'],
    theme: mk({ bg: '#F6F1E9', bg2: '#EFE7DA', ink: '#3F3A35', accent: '#B8935A', he: 'Frank Ruhl Libre', en: 'Cormorant Garamond', script: 'Cormorant Garamond' }) },
  { id: 'halaka', name: 'חלאקה', blurb: 'חגיגי ומכובד: כחול וזהב, קשתות, ברכה ומספר השנים.', bpm: 112, bars: 14, music: 'festive', usesAge: true, defaultAge: '3', swatch: ['#F5EEE0', '#C9A24B'],
    theme: mk({ bg: '#F5EEE0', bg2: '#EBDDC3', ink: '#1F3A5F', accent: '#C9A24B', he: 'Frank Ruhl Libre', en: 'Cormorant Garamond', script: 'Cormorant Garamond', palette: ['#C9A24B', '#E4C779', '#1F3A5F', '#ffffff'] }) },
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
  };
  const [line1, line2, line3] = d[id] ?? d.lullaby;
  return { line1, line2, line3, age: tplById(id).defaultAge ?? '' };
}

export const FONT_PRELOAD: string[] = [
  '400 40px "Playpen Sans Hebrew"', '400 40px "Gveret Levin"', '400 40px "Frank Ruhl Libre"', '700 40px "Rubik"', '400 40px "Karantina"', '400 40px "Heebo"', '400 40px "Suez One"',
  '400 40px "Great Vibes"', '500 40px "Dancing Script"', '400 40px "Cormorant Garamond"', 'italic 400 40px "Cormorant Garamond"', 'italic 400 40px "Playfair Display"', '400 40px "Playfair Display"',
  '300 40px "Montserrat"', '500 40px "Montserrat"', '600 40px "Montserrat"',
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
