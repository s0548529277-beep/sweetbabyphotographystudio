import { PDF_CONTRACT_DEFAULT_FIELDS, type PdfContractFields } from "@/lib/pdf-contract";

/**
 * Michal's wording of the outdoor-shoot contract ("חוזה לצילומי חוץ"), copied word for word from the
 * photographer site (`src/lib/outdoor-contract-template.ts`) — the document she sends as a PDF.
 * One HTML string per A4 sheet. <span data-f> = filled from the quick-fill panel, data-show = a part
 * shown only when its option is on, data-opt = a publishing-approval choice the client ticks.
 * Her saved permanent version (button "שמירה כתבנית קבועה") is kept in app_settings
 * `outdoor_contract_pdf_template` and wins over this default. Keep this file and the photographer
 * site's file equal when the default wording changes.
 */
export const OUTDOOR_PDF_CONTRACT_BODIES: string[] = [
  `        <h1 class="ct-title">חוזה לצילומי חוץ</h1>
        <p class="hello"><b>היי <span class="f" data-f="name">יקרה</span>,</b><br>שמחה ומתרגשת שבחרת בי לתעד את המשפחה שלכם בצילומי חוץ</p>

        <div class="sec"><h3>מיקום, מועד ושעה</h3>
        <p>הצילומים יתקיימו בעז״ה ביום <span class="f" data-f="day">ראשון</span> בתאריך <span class="f" data-f="date">06.09.2026</span><span data-show="hasdate"> (<span class="f" data-f="hdate">כ״ד באלול תשפ״ו</span>)</span> בשעה <span class="f" data-f="time">10:00</span>, במיקום: <span class="f" data-f="location">______</span>. משך הצילום כ־<span class="f" data-f="duration">______</span>. יש להגיע 10 דקות לפני הזמן שקבענו.</p></div>

        <div class="sec"><h3>סטיילינג</h3>
        <p>כדי שהתמונות יהיו מדויקות ויפות, חשוב לי שהבגדים יהיו תואמים לאווירה ולמיקום. אשמח לקחת חלק בבחירת הבגדים לפני בחירה או קנייה. ניתן לשלוח תמונה ולהתייעץ.</p></div>

        <div class="sec"><h3>הכנות ליום הצילום</h3>
        <ul><li>מומלץ להגיע ערניים, שבעים ורגועים על מנת שיהיו תוצאות מדויקות</li><li>להצטייד במים, אוכל לא מלכלך וממתקים מתגמלים למצולמים</li><li>מברשת שיער | גומיות | מגבונים | בגדים וגרביים להחלפה</li><li>נעליים נוחות להליכה בשטח</li></ul></div>

        <div class="sec"><h3>מזג אוויר</h3>
        <p>במקרה של גשם או מזג אוויר שאינו מאפשר צילום, נתאם יחד מועד חלופי.</p></div>

        <div class="sec"><h3>בטיחות ואחריות</h3>
        <p>אחריות ובטיחות הילדים בשטח הפתוח (מדרגות, מים, צמחייה, בעלי חיים וכד׳) מוטלת על ההורים בלבד!</p></div>`,
  `        <div class="sec" style="border-top:0;margin-top:0;padding-top:0"><h3>דיוק בזמנים ואיחורים</h3>
        <p>למען הצלחת הצילומים למענך ולמעני, יש לדייק ולהגיע בזמן, במיוחד בצילומי חוץ התלויים באור היום. איחור עשוי לקצר את משך זמן הצילום ולהביא לפחות הספקים. במידת הצורך (איחור משמעותי שיגרום לחוסר הספק) ניתן יהיה לתאם יום צילומים נוסף בתשלום נוסף.</p></div>

        <div class="sec"><h3>שיתוף פעולה</h3>
        <p>שיתוף הפעולה שלכם ההורים חשוב מאוד! להביא ממתקים שהילדים אוהבים ולשים אצלי, ואני מצפרת תוך כדי הצילום.</p></div>

        <div class="sec"><h3>פרטי החבילה</h3>
        <p>סגרנו על חבילה <span class="f" data-f="pkg">______</span> שכוללת:</p>
        <dl class="pkg"><dt>תמונות מעובדות</dt><dd><span class="f" data-f="photos">______</span></dd><dt>מחיר החבילה</dt><dd><span class="f" data-f="price">______</span> ש״ח</dd><dt data-show="returning">הנחת לקוחה חוזרת (<span class="f" data-f="discountPct">10</span>%)</dt><dd data-show="returning"><span class="f" data-f="discountAmt">______</span> ש״ח</dd><dt data-show="travel">דמי נסיעות (צילום מחוץ לבית שמש)</dt><dd data-show="travel"><span class="f" data-f="travelFee">150</span> ש״ח</dd><dt class="tot">סה״כ לתשלום</dt><dd class="tot"><span class="f" data-f="total">______</span> ש״ח</dd><dt>תמונה נוספת</dt><dd>עיבוד בתשלום של <span class="f" data-f="extra">______</span> ש״ח</dd></dl></div>

        <div class="sec"><h3>מקדמה</h3>
        <p>לשריון תאריך יש להעביר מקדמה ע״ס <span class="f" data-f="deposit">______</span> ש״ח. פרטי חשבון להעברה:</p>
        <div class="bank"><span>בנק</span><span>12</span><span>סניף</span><span>533</span><span>חשבון</span><span>648912</span><span>על שם</span><span>מיכל סיבוני</span></div>
        <p style="margin-top:6px">במקרה של ביטול הצילומים ע״י הלקוחה, הביטול אינו מזכה על המקדמה.</p></div>

        <div class="sec"><h3>אופן התשלום</h3>
        <p>שאר התשלום ישולם במלואו, במזומן או בהעברה, ביום הצילומים מייד בסיום. תמונות לבחירה יישלחו רק לאחר תשלום מלא על החבילה.</p></div>`,
  `        <div class="sec" style="border-top:0;margin-top:0;padding-top:0"><h3>אחרי הצילומים</h3>
        <ul><li>תמונות לבחירה יישלחו ביום שלאחר הצילומים</li><li>יש להוריד את הגמבו ברגע שמקבלים, הגמבו תקף עד שבוע</li><li>זמן בחירת התמונות הוא שבוע מיום קבלת התמונות</li><li>ללקוחות שהתעכבו על בחירת התמונות מעל לשבועיים, אין לי כל מחויבות להשלים ולתת את התמונות. לאחר חודש מיום קבלת התמונות, התמונות מועברות לכונן גיבוי ואין לי כל אחריות עליהן</li></ul></div>

        <div class="sec"><h3>עריכות, תיקונים ושינויים</h3>
        <ul><li>לאחר העריכה אין אפשרות להחליף תמונות</li><li>עריכת התמונות נועדה להוסיף אווירה וקסם</li><li>אין בעריכת התמונה שינויי מציאות (הארכת חצאית, סידור בגד וכו׳)</li><li>תיקון מציאות הוא עריכה גרפית; במידה והלקוחה רוצה, הוא נשלח לגרפיקאית מקצועית. כל תיקון בעלות נוספת של 15 ש״ח</li><li>תמונה שתבוטל לאחר העריכה תחויב בתשלום מלא</li></ul></div>

        <div class="sec"><h3>זכויות ואישור פרסום</h3>
        <p>כל תמונה שיוצאת תחתי נעשית באהבה ואני גאה לשתף.<br>אשמח מאוד לקבל אישור להוסיף את העבודה לאתר שלי כדי שעוד משפחות יוכלו להתרשם ולהתרגש.</p>
        <div class="pubopts"><span class="opt" data-opt>מאשרת באתר שלך, בפרוג ובעיתונים</span><span class="opt" data-opt>מאשרת רק באתר שלך</span><span class="opt" data-opt>מאשרת ללא עיתונים</span><span class="opt" data-opt>לא מאשרת</span></div></div>

        <div class="sec"><h3>אישור</h3>
        <p>יש להשיב למייל זה: <span style="direction:ltr;unicode-bidi:isolate">m0548529277@gmail.com</span><br>שמי (<span class="f" data-f="name">______</span>), קראתי את הכתוב בהסכם זה ואני מאשרת את הדברים.</p>
        <div class="sign"><div>שם הלקוחה</div><div>תאריך</div><div>חתימה (דיגיטלית)</div></div></div>

        <p class="closing">יותר ממחכה להיפגש איתכם ולצלם לכם תמונות חלומיות<br>שיהיה בהצלחה באירגונים ובסייעתא דשמיא<br>מיכל :)</p>`,
];

/** Outdoor shoots have no preset package: package, price and photos are filled per client. Deposit and the extra-photo price are her usual 300 / 60. */
export const OUTDOOR_PDF_DEFAULT_FIELDS: PdfContractFields = {
  ...PDF_CONTRACT_DEFAULT_FIELDS,
  time: "",
  pkg: "",
  sets: "",
  photos: "",
  price: "",
  extra: "60",
  deposit: "300",
};
