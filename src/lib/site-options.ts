// The options center of the studio: every capability the owner can switch on or off from /admin/options.
// Stored as one JSON object in app_settings (key "site_options"), so no migration is needed.
// A key that was never saved follows its default, so shipping a new option never changes the live site by itself.

export type OptionItem = {
  key: string;
  label: string;
  hint: string;
  defaultOn: boolean;
  /** longer explanation, shown in a collapsible box under the option */
  explain?: string[];
  isNew?: boolean;
};

export type OptionGroup = { id: string; title: string; description: string; items: OptionItem[] };

export type OptionsMap = Record<string, boolean>;

export const SITE_OPTIONS_KEY = "site_options";

export const OPTION_GROUPS: OptionGroup[] = [
  {
    id: "site",
    title: "האתר ללקוחות",
    description: "מה מוצג למבקרות באתר",
    items: [
      {
        key: "site_collages",
        label: "יוצר קולאז׳ים",
        hint: "סטודיו הקולאז׳ים החינמי: כרטיס בדף הבית ועמודי היצירה",
        defaultOn: false,
        explain: [
          "כשהאפשרות כבויה: כרטיס הקולאז׳ים נעלם מדף הבית, עמודי הקולאז׳ים (יוצר הקולאז׳ים, סטודיו הקולאז׳ים, כיתוב מוזאיקה) מפנים לדף הבית, והבוט והמיילים לא מציעים אותם.",
          "כשהיא דולקת: הכול חוזר בדיוק כמו שהיה. שום דבר לא נמחק, והקולאז׳ים ששמרו לקוחות נשארים.",
        ],
      },
      {
        key: "site_albums",
        label: "בניית אלבום מותאם אישית",
        hint: "אשף ללקוחות: בחירת צורה וגודל, עיצוב מוכן, העלאת תמונות והזמנה (העמוד מוסתר ולא מקושר מהאתר)",
        defaultOn: false,
        explain: [
          "כשהאפשרות כבויה: העמוד ללקוחות (/album-builder) מפנה לדף הבית, וקישור הניהול של האלבומים נעלם מתפריט הניהול. שום דבר לא נמחק: ההזמנות, העיצובים, המידות והתמונות שהועלו נשארים במסד הנתונים.",
          "כשהיא דולקת: האשף נפתח ללקוחות והקישור חוזר לתפריט הניהול. הוא עדיין לא מקושר מהאתר עצמו ולא מופיע בגוגל.",
          "עמוד הניהול (/admin/albums) נשאר נגיש בכתובת גם כשהאפשרות כבויה, כדי שאפשר יהיה לראות הזמנות ישנות.",
        ],
      },
      {
        key: "site_chatbot",
        label: "בוט הצ׳אט באתר",
        hint: "הכפתור הצף בפינת האתר שעונה ללקוחות ומזמין איתן",
        defaultOn: true,
      },
      {
        key: "site_newsletter_popup",
        label: "חלון הרשמה אוטומטי לניוזלטר עם הגלגל",
        hint: "החלון שקופץ למבקרות כמה שניות אחרי הכניסה ומאפשר להסתובב על הגלגל ולקבל קוד אישי",
        defaultOn: true,
        explain: [
          "כשהאפשרות כבויה: החלון לא קופץ מעצמו. ההרשמה בתחתית האתר, ההרשמה מתוך המשפכים והגלגל שאחריהן ממשיכים לעבוד כרגיל.",
        ],
      },
    ],
  },
  {
    id: "admin",
    title: "תפריט הניהול",
    description: "אילו חלקים מופיעים בתפריט הצד של הניהול. ההסתרה היא רק של הקישור בתפריט, שום דבר לא נמחק ולא מפסיק לעבוד",
    items: [
      {
        key: "admin_club",
        label: "מועדון",
        hint: "קופונים, מנויים (כרטיסיות), ניוזלטר, רשימת המתנה (בתוך \"תקשורת ושיווק\")",
        defaultOn: true,
      },
      {
        key: "admin_bots",
        label: "בוטים",
        hint: "בוט עריכה, בוט מידע כללי, שיחות בוט, בוט הטלפון, בוט מייל, מידע לבוט",
        defaultOn: true,
      },
      {
        key: "admin_photo_editor",
        label: "עורך תמונות (AI)",
        hint: "עריכת תמונה בעזרת AI עם סגנונות מוכנים והיסטוריית עריכות",
        defaultOn: false,
      },
      {
        key: "admin_photo_tools",
        label: "כלי תמונות",
        hint: "כיוונון בכמות גדולה, הקטנה וסימן מים, עיבוד AI ללקוחות",
        defaultOn: true,
      },
    ],
  },
];

export const ALL_OPTION_ITEMS: OptionItem[] = OPTION_GROUPS.flatMap((g) => g.items);

/** The stored value if one was saved, otherwise the default. An unknown key is off. */
export function isOptionOn(options: OptionsMap | null | undefined, key: string): boolean {
  const item = ALL_OPTION_ITEMS.find((i) => i.key === key);
  if (!item) return false;
  const stored = options?.[key];
  return typeof stored === "boolean" ? stored : item.defaultOn;
}

/** Keeps only known options with boolean values. */
export function sanitizeOptions(input: unknown): OptionsMap {
  const out: OptionsMap = {};
  if (!input || typeof input !== "object") return out;
  for (const item of ALL_OPTION_ITEMS) {
    const v = (input as Record<string, unknown>)[item.key];
    if (typeof v === "boolean") out[item.key] = v;
  }
  return out;
}

/** Parses the app_settings value (a JSON string). Anything unreadable means "nothing saved", i.e. all defaults. */
export function parseOptions(raw: unknown): OptionsMap {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    return sanitizeOptions(JSON.parse(raw));
  } catch {
    return {};
  }
}

/**
 * The bot's instruction texts mention the collage maker in two places. When collages are switched off the bot
 * must neither offer nor link to them, so those mentions are removed and one explicit rule is added instead.
 */
export function applyCollagesOffToPrompt(system: string): string {
  return system
    .split("\n")
    .filter((line) => !line.startsWith("- קולאז׳ים בחינם:"))
    .join("\n")
    .replace(" · /collage-maker ליצירת קולאז׳ חינם", "")
    .concat("\n- יוצר הקולאז׳ים באתר כבוי כרגע: אל תציעי קולאז׳ים ואל תפני ל-/collage-maker, גם אם נשאלת עליהם. אם לקוחה שואלת, אמרי שכרגע אין באתר כלי כזה.");
}

/** Same for the e-mail draft assistant: no collage link in its knowledge, and "collage" is no longer a button it may pick. */
export function applyCollagesOffToDraftRules(rules: string): string {
  return rules
    .replace("- יוצר קולאז׳ים חינם: sweetbabyphoto.shop/collage-maker. קשר לסטודיו: 054-8529277.", "- קשר לסטודיו: 054-8529277. אל תציעי קולאז׳ים (הכלי כבוי כרגע).")
    .replace('"props"|"collage"|null', '"props"|null');
}
