---
name: gallery-video
description: סרטון גלריה אנכי (1080x1920, לסטטוס / לשליחה ללקוחה) מהתמונות המעובדות של לקוחת ניו בורן, עם שם התינוק, תאריך לידה (לועזי + עברי באותיות), שעת לידה, משקל ובית חולים — בעיצוב של סרטון הסטטוס של מיכל. להשתמש כשמיכל מבקשת "סרטון גלריה", "סרטון ללקוחה", "סרטון לסטטוס מהתמונות של X".
---

# סרטון גלריה ללקוחה

## מה יוצא
MP4 אנכי של כ-20–45 שניות: פתיחה ("Welcome / ברוך הבא לעולם" + שם), כרטיס פרטים (תאריך לידה, תאריך עברי, שעה, משקל, בית חולים),
שקופית לכל תמונה (עד 12, עם זום איטי, מונה 01/12, פס ורוד עם השם, "משפחת …"), וסיום עם הלוגו ו-michalsiboni.co.il.
בלי מוזיקה כברירת מחדל (זכויות יוצרים) — אפשר `--music <file>` אם מיכל נותנת קובץ משלה.

## שלבים
1. **פרטי התינוק** — מהטופס "פרטים לאלבום" שהלקוחה מילאה:
   ```sql
   select contact_name, album_child_name, album_birth_date, album_birth_time, album_birth_weight, album_hospital
   from newborn_package_orders where contact_name ilike '%<שם>%';
   ```
   (אותן עמודות קיימות גם ב-`outdoor_package_orders`.) אם חסר — לשאול את מיכל, לא להמציא.
2. **התמונות המעובדות** — מיכל מעלה אותן לשיחה, או נותנת תיקיית Drive (להוריד עם Google Drive `download_file_content`).
   התמונות באתר (`newborn_order_images`) הן כרגע רק proof עם סימן מים — לא להשתמש בהן לסרטון.
   כל תמונה בסרטון: רק התינוק / ילדים. אם יש תמונה משפחתית — לשאול את מיכל לפני שמכניסים.
3. **קובץ פרטים** (`details.json`, בסקרצ'פד):
   ```json
   {"childName":"יוסף חיים","familyName":"כהן","birthDate":"2026-11-10","birthTime":"04:35","weight":"3.250","hospital":"שערי צדק","maxPhotos":12}
   ```
   `familyName` = שם המשפחה (מופיע "משפחת …"). אופציונלי: `secondsPerPhoto` (ברירת מחדל 3.2).
4. **הרצה** (דורש ffmpeg + Chromium של Playwright שמותקנים בסביבה; הגופנים נמשכים מ-Google Fonts):
   ```bash
   bun scripts/make-gallery-video.ts --photos <תיקייה> --details details.json --out video.mp4 --work <תיקיית עבודה>
   ```
5. **לבדוק לפני מסירה**: לחלץ כמה פריימים (`ffmpeg -vf "fps=1/3,scale=270:-1,tile=8x1"`) ולהסתכל — שהשם לא נחתך, שהתאריך העברי נכון.
6. **מסירה**: לשלוח למיכל את הקובץ (SendUserFile). לא לשלוח ללקוחה ישירות — מיכל מחליטה.

## איפה זה חי
- הסקריפט: `scripts/make-gallery-video.ts` (Claude מריץ; האתר עצמו לא מריץ אותו).
- תאריך עברי: `src/lib/hebrew-date.ts` (`hebrewDate`, אותיות כמו ביומן גוגל).
- לוגו: `public/email/michal-wordmark.png`.
