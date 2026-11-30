// Customer testimonials. ONE list for the home-page section ("חוויות מהסטודיו") and the dedicated /testimonials page,
// so the two can never drift apart. Moved here unchanged from routes/index.tsx.

export type Testimonial = { name: string; initial: string; text: string };

export const TESTIMONIALS: Testimonial[] = [
  {
    name: "מיכל אזולאי",
    initial: "א",
    text: "הגענו לצילומי ניוברן כשהיינו מותשים אחרי הלידה, ומיכל ידעה בדיוק איך להרגיע את כולנו. התמונות יצאו מעבר לציפיות — ממש יצירות אמנות.",
  },
  {
    name: "חני גוטליב",
    initial: "ג",
    text: "שכרנו את הסטודיו לחלאקה של הבן שלנו והאווירה הייתה חמה ומושקעת. כל פינה מעוצבת עד הפרט האחרון, וקיבלנו תמונות שנשארות איתנו לתמיד.",
  },
  {
    name: "שירה כהן",
    initial: "כ",
    text: "השכרתי אביזרים לצילומי גיל שנה בבית והתהליך היה קל ומהיר — בחירה אונליין, איסוף נוח, והכל הגיע נקי ומטופל. ממליצה בחום!",
  },
];
