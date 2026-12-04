export interface Upsell { id: string; label: string; price: number; desc: string }

// ברירת מחדל. אפשר לערוך בהגדרות (נשמר ב-KV תחת "upsells").
export const DEFAULT_UPSELLS: Upsell[] = [
  { id: 'mini_album', label: 'אלבום מיני להורים', price: 350, desc: 'עותק קטן של האלבום, מתנה לסבא וסבתא' },
  { id: 'frame_30x40', label: 'תמונה ממוסגרת 30×40', price: 280, desc: 'התמונה האהובה, מוכנה לתלייה' },
  { id: 'extra_pages', label: 'עמודים נוספים באלבום', price: 120, desc: 'לכל זוג עמודים נוסף' },
];
