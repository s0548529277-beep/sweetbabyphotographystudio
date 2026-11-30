// Content and switches of the three public information pages that belong to the options center (all OFF by default):
//   /accessibility-statement  (site_accessibility_statement)
//   /website-regulations      (site_regulations)
//   /testimonials             (site_testimonials)
// Pure data and small helpers, no React, so it can be unit tested. The studio's terms of rental and its privacy policy
// live in /terms; the regulations page only covers the use of the website and links there instead of repeating it.
import { isOptionOn, type OptionsMap } from "./site-options";
import {
  STUDIO_ADDRESS,
  STUDIO_EMAIL,
  STUDIO_NAME_HE,
  STUDIO_OWNERSHIP_LINE,
  STUDIO_PHONE_DISPLAY,
  STUDIO_PHONE_TEL,
  STUDIO_REGISTERED_ADDRESS,
  todo,
} from "./studio-legal-info";

export const INFO_PAGE_OPTION_KEYS = {
  accessibility: "site_accessibility_statement",
  regulations: "site_regulations",
  testimonials: "site_testimonials",
} as const;

export type InfoPagePath = "/accessibility-statement" | "/website-regulations" | "/testimonials";

export type InfoPage = {
  option: string;
  path: InfoPagePath;
  /** footer link text */
  label: string;
  changefreq: "monthly" | "yearly";
  priority: string;
};

export const INFO_PAGES: InfoPage[] = [
  { option: INFO_PAGE_OPTION_KEYS.accessibility, path: "/accessibility-statement", label: "הצהרת נגישות", changefreq: "yearly", priority: "0.3" },
  { option: INFO_PAGE_OPTION_KEYS.regulations, path: "/website-regulations", label: "תקנון האתר", changefreq: "yearly", priority: "0.3" },
  { option: INFO_PAGE_OPTION_KEYS.testimonials, path: "/testimonials", label: "המלצות", changefreq: "monthly", priority: "0.6" },
];

/** The pages whose switch is on, in footer order. `on` is the `useSiteOptions().on` function. */
export function infoPageLinks(on: (key: string) => boolean): { to: InfoPagePath; label: string }[] {
  return INFO_PAGES.filter((p) => on(p.option)).map((p) => ({ to: p.path, label: p.label }));
}

/** Sitemap rows for the pages that are switched on (a page that redirects home must not be listed). */
export function infoPageSitemapEntries(
  options: OptionsMap | null | undefined,
): { path: string; changefreq: "monthly" | "yearly"; priority: string }[] {
  return INFO_PAGES.filter((p) => isOptionOn(options, p.option)).map((p) => ({
    path: p.path,
    changefreq: p.changefreq,
    priority: p.priority,
  }));
}

// ---------------------------------------------------------------------------------------------------------------------------
// Page text
// ---------------------------------------------------------------------------------------------------------------------------

export type InfoSection = {
  title: string;
  paragraphs?: string[];
  items?: string[];
  /** show the studio's contact details (phone, e-mail, address) under the text */
  contact?: boolean;
  /** a link rendered under the section */
  link?: { to: "/terms" | "/contact"; label: string };
};

/** Splits a text into plain parts and open-item markers ("[להשלים...]"), so the page can highlight the markers. */
export function splitTodoMarks(text: string): { text: string; todo: boolean }[] {
  const out: { text: string; todo: boolean }[] = [];
  const re = /\[להשלים[^\]]*\]/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at), todo: false });
    out.push({ text: m[0], todo: true });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), todo: false });
  return out;
}

/** Every open "[להשלים...]" marker of a page text (page intro included when given). */
export function openItems(sections: InfoSection[], intro?: string): string[] {
  const texts: string[] = [];
  if (intro) texts.push(intro);
  for (const s of sections) {
    texts.push(s.title, ...(s.paragraphs ?? []), ...(s.items ?? []));
  }
  return texts.flatMap((t) => splitTodoMarks(t).filter((p) => p.todo).map((p) => p.text));
}

export type ContactRow = { label: string; value: string; href?: string; ltr?: boolean };

/** The studio's real contact details, taken from the site's constants. */
export function studioContactRows(): ContactRow[] {
  return [
    { label: "טלפון", value: STUDIO_PHONE_DISPLAY, href: `tel:${STUDIO_PHONE_TEL}`, ltr: true },
    { label: "דואר אלקטרוני", value: STUDIO_EMAIL, href: `mailto:${STUDIO_EMAIL}`, ltr: true },
    { label: "כתובת הסטודיו", value: STUDIO_ADDRESS },
  ];
}

// ----- accessibility statement ---------------------------------------------------------------------------------------------

export const ACCESSIBILITY_INTRO =
  `${STUDIO_NAME_HE} רואה חשיבות בכך שכל אדם, ובכלל זה אנשים עם מוגבלות, יוכל לגלוש באתר, להזמין שירותים ולהשתמש בהם בצורה עצמאית ונוחה. אנו ממשיכים לשפר את נגישות האתר.`;

export const ACCESSIBILITY_SECTIONS: InfoSection[] = [
  {
    title: "מחויבות לנגישות",
    paragraphs: [
      "אנו פועלים להנגשת האתר והשירות בהתאם לחוק שוויון זכויות לאנשים עם מוגבלות, התשנ״ח-1998, ולתקנות שוויון זכויות לאנשים עם מוגבלות (התאמות נגישות לשירות), התשע״ג-2013.",
    ],
  },
  {
    title: "התקן שאליו אנו שואפים",
    paragraphs: [
      "אנו שואפים שהאתר יתאים להמלצות התקן הישראלי ת״י 5568 לנגישות תכנים באינטרנט, המבוסס על הנחיות WCAG 2.1 ברמה AA.",
      `איננו מצהירים כרגע על עמידה מלאה בתקן. ${todo("האם נערכה בדיקת נגישות מקצועית, על ידי מי ובאיזה תאריך")}`,
    ],
  },
  {
    title: "מה האתר מציע",
    paragraphs: [
      "בכל עמוד באתר מופיע בפינה הימנית התחתונה כפתור נגישות (סמל אדם). בלחיצה עליו נפתח תפריט עם ההתאמות הבאות:",
    ],
    items: [
      "הגדלה והקטנה של הטקסט, בשלוש דרגות",
      "ניגודיות גבוהה",
      "תצוגה בגווני אפור",
      "הדגשת קישורים בקו תחתון",
      "עצירת אנימציות ותנועה",
      "גופן קריא",
      "איפוס כל ההתאמות בלחיצה אחת",
    ],
  },
  {
    title: "עוד על האתר",
    items: [
      "האתר מוגדר בעברית ובכיוון כתיבה מימין לשמאל, כך שתוכנות הקראה ודפדפנים מציגים אותו נכון.",
      "ההתאמות שבוחרים בתפריט הנגישות נשמרות במכשיר שלך בלבד, ונשארות גם בביקור הבא. הן לא נשלחות אלינו.",
      "אפשר להגדיל ולהקטין את התצוגה גם דרך הדפדפן (Ctrl ועוד, Ctrl ומינוס).",
      "תפריט הנגישות הוא כלי עזר, ואיננו מחליף את ההנגשה של האתר עצמו.",
    ],
  },
  {
    title: "מגבלות ידועות",
    paragraphs: [
      "למרות מאמצינו, ייתכן שחלק מהעמודים או התכנים עדיין אינם נגישים במלואם:",
    ],
    items: [
      "סרטונים באתר, למשל סרטון ההדרכה של הסטודיו, מוצגים כרגע ללא כתוביות.",
      "ייתכן שחלק מהתמונות, ובהן תמונות אביזרים שהועלו לקטלוג, אינן מלוות בתיאור טקסטואלי מלא.",
      "עמוד התשלום והסליקה, ושירותים חיצוניים שאליהם האתר מפנה (כגון ניווט, וואטסאפ וצ׳אט אוטומטי), מופעלים על ידי ספקים חיצוניים ואינם בשליטתנו המלאה.",
    ],
  },
  {
    title: "נגישות פיזית של הסטודיו",
    paragraphs: [
      `כתובת הסטודיו: ${STUDIO_ADDRESS}.`,
      `${todo("פרטי הנגישות הפיזית של הסטודיו, כגון קומה, מעלית או מדרגות, חניית נכים ושירותים נגישים")}`,
    ],
  },
  {
    title: "נתקלת בבעיה? פנו אלינו",
    paragraphs: [
      "אם נתקלת בקושי בגלישה באתר, או שיש לך הצעה לשיפור, נשמח לשמוע. כדאי לציין באיזה עמוד מדובר, מה לא עבד, ובאיזה מכשיר, דפדפן או טכנולוגיה מסייעת השתמשת, כדי שנוכל לטפל בכך במהירות.",
      `רכזת הנגישות: ${todo("שם רכזת הנגישות")}`,
      `זמן מענה לפניות נגישות: ${todo("למשל תוך מספר ימי עבודה")}`,
      "אם הקושי מונע ממך להזמין דרך האתר, אפשר להזמין גם בשיחת טלפון, ונעזור בכל הזמנה.",
    ],
    contact: true,
  },
  {
    title: "תאריך עדכון",
    paragraphs: [`תאריך עדכון ההצהרה: ${todo("לרשום בעת אישור הטקסט")}`],
  },
];

// ----- website regulations -------------------------------------------------------------------------------------------------

export const REGULATIONS_INTRO =
  `תקנון זה קובע את תנאי השימוש באתר של ${STUDIO_NAME_HE}. הכניסה לאתר והשימוש בו מהווים הסכמה לתנאים אלה.`;

export const REGULATIONS_SECTIONS: InfoSection[] = [
  {
    title: "כללי",
    paragraphs: [
      "תקנון זה עוסק בשימוש באתר בלבד. תנאי השכרת הסטודיו והאביזרים, המחירון, התשלום והביטולים, האחריות לנזקים ומדיניות הפרטיות מפורטים בעמוד התנאים וההגבלות, והם חלים על כל הזמנה.",
      "אין בתקנון זה כדי לשנות את האמור בעמוד התנאים וההגבלות. בכל עניין של הזמנה, תשלום, ביטול או נזק, יחול האמור שם.",
      "הנוסח כתוב בלשון נקבה מטעמי נוחות בלבד, והוא פונה לכל אדם.",
    ],
    link: { to: "/terms", label: "לעמוד התנאים וההגבלות, כולל מדיניות הפרטיות" },
  },
  {
    title: "מי מפעיל את האתר",
    paragraphs: [
      `האתר מופעל על ידי ${STUDIO_NAME_HE}, ${STUDIO_OWNERSHIP_LINE}.`,
      `כתובת הסטודיו: ${STUDIO_ADDRESS}. כתובת רשומה: ${STUDIO_REGISTERED_ADDRESS}.`,
    ],
    contact: true,
  },
  {
    title: "שימוש באתר",
    items: [
      "האתר מיועד לשימוש אישי וחוקי, לצורך הכרת השירותים, הזמנה ויצירת קשר.",
      "יש למסור פרטים נכונים ועדכניים בעת הזמנה, הרשמה או יצירת קשר.",
      "אם נפתח לך חשבון באתר, את אחראית לשמירה על פרטי ההתחברות שלו.",
      "אסור לפגוע בתפעול האתר או באבטחתו, לנסות לחדור אליו, או לאסוף ממנו תכנים בצורה אוטומטית.",
      "אסור להשתמש באתר לפעולה בניגוד לדין או לפגיעה באחר.",
    ],
  },
  {
    title: "הזמנות דרך האתר",
    paragraphs: [
      "הזמנת סטודיו או אביזרים דרך האתר נקלטת במערכת, והסטודיו שולח הודעה עם פרטי ההזמנה. ההזמנה מתקיימת בהתאם לפרטים שנמסרו ולתנאים בעמוד התנאים וההגבלות.",
      "זמינות המועדים והאביזרים, והמחירים, מוצגים באתר בתום לב. אם נפלה טעות ברורה בתיאור או במחיר, הסטודיו יפנה אליך לתיקון לפני אישור ההזמנה.",
    ],
  },
  {
    title: "תכנים וזכויות יוצרים",
    paragraphs: [
      "כל התכנים באתר, ובהם טקסטים, תמונות, סרטונים, לוגו ועיצוב, שייכים לסטודיו או לבעלי הזכויות בהם.",
      "אין להעתיק, להפיץ, לפרסם או לעשות שימוש מסחרי בתכנים אלה ללא אישור מראש ובכתב.",
      "התמונות באתר נועדו להמחשה. גוונים וגדלים עשויים להיראות אחרת בהתאם למסך או למכשיר.",
    ],
  },
  {
    title: "פרטיות ועוגיות",
    paragraphs: [
      "אופן איסוף המידע, השימוש בו ושמירתו, וכן השימוש בעוגיות ובאחסון מקומי בדפדפן, מפורטים במדיניות הפרטיות שבעמוד התנאים וההגבלות.",
    ],
    link: { to: "/terms", label: "למדיניות הפרטיות" },
  },
  {
    title: "קישורים, שירותים חיצוניים וכלים אוטומטיים",
    paragraphs: [
      "האתר כולל קישורים ושירותים של צדדים שלישיים, כגון סליקת תשלומים, ניווט ושליחת הודעות. השימוש בהם כפוף לתנאים של אותם גורמים, והסטודיו אינו אחראי לתוכנם או לפעולתם.",
      "כלים אוטומטיים באתר, כגון צ׳אט, נותנים מידע כללי בלבד. מה שמחייב הוא מה שאושר בהזמנה או נמסר על ידי הסטודיו.",
    ],
  },
  {
    title: "הגבלת אחריות",
    paragraphs: [
      "האתר ותכניו ניתנים כפי שהם. אנו משתדלים שהאתר יפעל באופן רציף ושהמידע בו יהיה מדויק, אך איננו מתחייבים לכך.",
      "במידה המותרת בדין, הסטודיו לא יישא באחריות לנזק עקיף שנגרם משימוש באתר או מהפסקה בפעילותו. האמור אינו פוגע בזכויות שהדין מקנה לצרכנים.",
    ],
  },
  {
    title: "שינויים בתקנון",
    paragraphs: [
      "הסטודיו רשאי לעדכן את התקנון מעת לעת. הנוסח שמפורסם באתר בעת השימוש הוא הנוסח התקף.",
    ],
  },
  {
    title: "דין וסמכות שיפוט",
    paragraphs: [
      `על התקנון חלים דיני מדינת ישראל. סמכות השיפוט היחידה בכל עניין הנוגע לאתר נתונה לבתי המשפט המוסמכים ב${todo("לציין עיר")}.`,
    ],
  },
  {
    title: "יצירת קשר",
    paragraphs: ["לשאלות על התקנון או על האתר:"],
    contact: true,
    link: { to: "/contact", label: "לדף יצירת הקשר" },
  },
  {
    title: "תאריך עדכון",
    paragraphs: [`עודכן לאחרונה: ${todo("לרשום בעת אישור הטקסט")}`],
  },
];
