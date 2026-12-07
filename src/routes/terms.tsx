import { createFileRoute, Link } from "@tanstack/react-router";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MIN_PROPS_ORDER } from "@/lib/order-limits";

const CANONICAL = "https://sweetbabyphoto.shop/terms";
const TITLE = "תקנון ותנאי שימוש | Sweetbaby";
const DESCRIPTION = "תקנון סטודיו Sweetbaby — מחירון וחישוב שעות, מדיניות תשלום וביטולים, ציוד ותאורה, רקעים, ניקיון, השכרת אביזרים, אחריות ונזקים ומדיניות שירות ואספקה.";

export const Route = createFileRoute("/terms")({
  component: Terms,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: CANONICAL },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "he_IL" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [{ rel: "canonical", href: CANONICAL }],
  }),
});

const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: "מחירון וחישוב שעות",
    items: [
      "שעת השכרה ראשונה: 180 ₪",
      "כל שעה נוספת: 100 ₪",
      "חצי שעה = חצי מהתעריף המתאים",
      "מבצע ניו-בורן: 3 שעות ב-320 ₪, בכל שעה בין 11:00 ל-20:00 — לצילומי ניו-בורן בלבד (סוג הצילום ״ניו-בורן״ בשאלון); לסוגי צילום אחרים חל התמחור השעתי הרגיל",
      "מבצע ניו-בורן הוא מחיר קבוע וסופי — לא משתלב עם קופון, כרטיסייה, הנחות, קרדיט או קאשבק, ולא צוברים עליו קאשבק",
      "מינימום הזמנה: שעה (2 חצאי שעות)",
      "עיכוב של 15 דק׳ ומעלה — יחויב כחצי שעה נוספת",
      "עיכוב של 45 דק׳ ומעלה — יחויב כשעה מלאה נוספת",
      "ספירת הזמן כוללת התארגנות וניקיון בסיום",
    ],
  },
  {
    title: "תשלום ומדיניות ביטולים",
    items: [
      "שריון מועד: מקדמה 90 ₪ (לא מוחזרת)",
      "הזמנה ליום ההגעה: תשלום מלא מראש",
      "יתרה: פייבוקס / אשראי / העברה / מזומן בסיום",
      "הגעה ללא אמצעי תשלום זמין ומוסדר תחייב השארת פיקדון פיזי משמעותי בסטודיו עד להסדרת התשלום",
      "ביטול/שינוי עד ליום האירוע — המקדמה לא מוחזרת",
      "ביטול ביום האירוע — חיוב מלא (100%)",
    ],
  },
  {
    title: "ציוד ותאורה",
    items: [
      "פלאש Godox AD200 PRO (סוללה נטענת)",
      "משדרים ל-Canon ול-Sony",
      "סופטבוקס בקוטר 1.65 מטר",
      "מיזוג + מפזר חום ייעודי לניו-בורן",
      "שידת החתלה חדשה עם עיטופים ובדים",
      "קופסת ציוד: משדר, סוללה, שוֶשר, דבקים, אטבים",
      "השימוש בפלאש דורש ידע מוקדם",
    ],
  },
  {
    title: "רקעים ורצפות",
    items: [
      "רקעים: ירוק, לבן (2.7), כחול, חום בהיר, חום כהה, צהוב (1.5)",
      "רקעי נייר — לקירות בלבד",
      "שימוש ברקע נייר גם כרצפה: +50 ₪ (יש לתאם מראש)",
      "רקע שהתלכלך/נהרס: 100 ₪ למטר",
      "רצפות ללא תוספת: פורמייקה, עץ, פרקט, קורות עץ",
    ],
  },
  {
    title: "סדר וניקיון",
    items: [
      "הסטודיו נמסר נקי ומסודר — יש להחזירו למצבו המקורי",
      "בלגן/לכלוך משמעותי — חיוב 150 ₪ דמי ניקיון",
      "שירותים בקומה 5, דירה 18",
    ],
  },
  {
    title: "השכרת אביזרים",
    items: [
      `מינימום להזמנה: ${MIN_PROPS_ORDER} ₪`,
      "איסוף והחזרה תוך 24 שעות — כל יום נוסף מחויב בעלות השכרה נוספת",
      "איסוף והחזרת אביזרים עד השעה 22:00",
      "כל האביזרים באחריותך המלאה — במקרה של נזק, החיוב יהיה לפי מחירם המלא של האביזרים",
      "יש להשתמש באביזרים בצורה שתשמור עליהם, ולהחזיר אותם נקיים ובמצב טוב",
      "חפצים שיישכחו מעל 30 יום — יעברו למאגר האביזרים",
    ],
  },
  {
    title: "אחריות ונזקים",
    items: [
      "נזק לרכוש או לציוד הסטודיו: עלות תיקון או רכישת מוצר חלופי חדש + 20% דמי טיפול ושינוע",
      "הבטיחות באחריות השוכר/ת בלבד",
      "השוכר/ת נושא/ת באחריות המלאה והבלעדית לכל פגיעה, אובדן או נזק (לגוף או לרכוש) שייגרמו לו/לה, לעובדיו, ללקוחותיו או לכל צד שלישי מטעמו בתקופת השכירות. הסטודיו פטור מאחריות לנזקים אלו",
      "חובת שיפוי: השוכר/ת מתחייב/ת לשפות את הסטודיו בגין כל סכום שיידרש לשלם עקב תביעה שתוגש נגדו בקשר לשימוש בסטודיו",
      "השארת אור/מזגן דולק — 7 ₪ לשעה עד 8:00 בבוקר למחרת",
      "חפצים שיישכחו מעל 30 יום — יעברו למאגר הסטודיו",
    ],
  },
];

function Terms() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1">
        <section className="container-page py-16 md:py-24" dir="rtl">
          <div className="max-w-3xl">
            <div className="eyebrow mb-4">Studio Terms</div>
            <h1 className="font-display text-4xl sm:text-5xl md:text-7xl text-primary leading-none">
              תקנון ותנאי <span className="italic text-peach-deep">שימוש</span>
            </h1>
            <p className="text-muted-foreground mt-6 leading-relaxed">
              דף זה מרכז את כללי השכרת הסטודיו והאביזרים של Sweetbaby. מומלץ לקרוא אותו לפני כל הזמנה או תשלום.
            </p>

            <div className="mt-12 space-y-12">
              {SECTIONS.map((s) => (
                <div key={s.title}>
                  <h2 className="font-display text-2xl md:text-3xl text-primary mb-4">{s.title}</h2>
                  <ul className="space-y-3 text-foreground/90">
                    {s.items.map((item, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="text-peach-deep font-display text-xl leading-none">·</span>
                        <span className="leading-relaxed">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}

              <div>
                <h2 className="font-display text-2xl md:text-3xl text-primary mb-4">מיקום</h2>
                <p className="leading-relaxed text-foreground/90">תלמוד ירושלמי 24, בית שמש</p>
              </div>

              <div>
                <h2 className="font-display text-2xl md:text-3xl text-primary mb-4">מדיניות שירות ואספקה</h2>
                <p className="leading-relaxed text-foreground/90">
                  השירות ניתן במקום — הלקוח/ה מגיע/ה פיזית לסטודיו בכתובת תלמוד ירושלמי 24, בית שמש, לצורך שימוש
                  בסטודיו ובאביזרים המושכרים. אין משלוח או אספקה מרחוק — כל האיסוף וההחזרה של ציוד/אביזרים מתבצעים
                  במקום, בהתאם למועד ולשעות שסוכמו מראש.
                </p>
              </div>

              <div>
                <h2 className="font-display text-2xl md:text-3xl text-primary mb-4">מדיניות פרטיות</h2>
                <div className="space-y-5 text-foreground/90">
                  <div>
                    <h3 className="font-semibold text-foreground mb-1">איזה מידע אנו אוספים</h3>
                    <ul className="space-y-2">
                      <li className="flex gap-3">
                        <span className="text-peach-deep font-display text-xl leading-none">·</span>
                        <span className="leading-relaxed">פרטים שנמסרים בעת הזמנה/הרשמה: שם, טלפון, אימייל ופרטי ההזמנה (תאריך, שעה, פריטים).</span>
                      </li>
                      <li className="flex gap-3">
                        <span className="text-peach-deep font-display text-xl leading-none">·</span>
                        <span className="leading-relaxed">פרטי תשלום מתבצעים ישירות דרך חברת הסליקה המחוברת לאתר — הסטודיו לא שומר מספרי כרטיס אשראי בשרתיו.</span>
                      </li>
                      <li className="flex gap-3">
                        <span className="text-peach-deep font-display text-xl leading-none">·</span>
                        <span className="leading-relaxed">נתוני שימוש באתר (עמודים שנצפו, קליקים, הזמן שבו העמוד היה פתוח ופעיל, ומזהה אקראי קבוע בדפדפן שמאפשר לדעת שמדובר באותו/ה גולש/ת שחוזר/ת) לצורכי שיפור השירות — באישור מפורש בבאנר העוגיות בלבד, ונאספים במערכת אנליטיקס פנימית שלנו. אם תמסרו פרטים באתר (הזמנה, שאלון או פרטי קשר), נקשר את היסטוריית הגלישה הזו אל הפרטים שמסרתם, כדי להבין במה התעניינתם ולחזור אליכם בצורה מתאימה. איננו מנסים לזהות גולשים שלא מסרו פרטים, ואיננו מעבירים את הנתונים הללו לצד שלישי.</span>
                      </li>
                      <li className="flex gap-3">
                        <span className="text-peach-deep font-display text-xl leading-none">·</span>
                        <span className="leading-relaxed">הרשמה לרשימת תפוצה — רק עבור מי שנרשם/ה אליה מרצונו, לשליחת עדכונים ומבצעים.</span>
                      </li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="font-semibold text-foreground mb-1">למה המידע משמש</h3>
                    <p className="leading-relaxed">
                      לתיאום ההזמנה/השכרה ויצירת קשר בנוגע אליה, ניהול תשלומים, ושיפור השירות והאתר. דיוור שיווקי
                      נשלח רק למי שנרשם/ה לרשימת התפוצה, ובכל מייל כזה יש קישור הסרה.
                    </p>
                  </div>

                  <div>
                    <h3 className="font-semibold text-foreground mb-1">שמירת מידע ושיתוף עם צדדים שלישיים</h3>
                    <ul className="space-y-2">
                      <li className="flex gap-3">
                        <span className="text-peach-deep font-display text-xl leading-none">·</span>
                        <span className="leading-relaxed">המידע מאוחסן במסדי נתונים מאובטחים (Supabase).</span>
                      </li>
                      <li className="flex gap-3">
                        <span className="text-peach-deep font-display text-xl leading-none">·</span>
                        <span className="leading-relaxed">לצורך תיאום פנימי בלבד, פרטים בסיסיים (כגון שם ותאריך) עשויים להישמר גם ביומן Google ובדואר האלקטרוני של הסטודיו.</span>
                      </li>
                      <li className="flex gap-3">
                        <span className="text-peach-deep font-display text-xl leading-none">·</span>
                        <span className="leading-relaxed">אנחנו לא מוכרים ולא משכירים מידע אישי לצדדים שלישיים לצורכי שיווק.</span>
                      </li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="font-semibold text-foreground mb-1">זכויותיך</h3>
                    <p className="leading-relaxed">
                      ניתן לפנות אלינו בכל עת לבקשת עיון, עדכון או מחיקה של המידע השמור עליך, וכן להסרה מרשימת
                      התפוצה בכל עת.
                    </p>
                  </div>

                  <div className="rounded-xl bg-cream/40 p-4 text-sm text-muted-foreground">
                    האתר משתמש באחסון מקומי בדפדפן לצורכי אנליטיקס פנימיים בלבד, באישור מפורש של הגולש/ת (ראו באנר
                    העוגיות). ניתן לשנות את ההסכמה בכל עת באמצעות ניקוי נתוני האתר בדפדפן. ללא אישור לא נשמר מזהה
                    גולש/ת ולא נמדד זמן שהייה, ופרטים שנמסרו בהזמנה נשמרים כרגיל ללא היסטוריית גלישה.
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-12 pt-8 border-t border-border text-sm text-muted-foreground">
              <p>עודכן לאחרונה: נובמבר 2026</p>
              <p className="mt-2">
                שאלות? ניתן לפנות אלינו דרך{" "}
                <Link to="/contact" className="underline underline-offset-4 text-foreground hover:text-peach-deep">
                  דף הצור קשר
                </Link>{" "}
                או בטלפון 054-8529277.
              </p>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
