// Contact and owner details for the information pages (accessibility statement, website regulations).
// Every value below is copied from what the site already publishes: the footer (components/Footer.tsx), /terms and the studio e-mail signature.
// A detail the site does not state anywhere is NOT invented: the pages show TODO_MARK next to it so the owner fills it in before switching the page on.

export const STUDIO_NAME_HE = "סטודיו Sweetbaby";
export const STUDIO_ADDRESS = "תלמוד ירושלמי 24, בית שמש";
export const STUDIO_PHONE_DISPLAY = "054-8529277";
export const STUDIO_PHONE_TEL = "0548529277";
export const STUDIO_EMAIL = "m0548529277@gmail.com";
/** As written in the footer of every page. */
export const STUDIO_OWNERSHIP_LINE = "בבעלות מיכל אפרת שיר עשור · עוסק פטור";
export const STUDIO_REGISTERED_ADDRESS = "טורי זהב 26, גני מודיעין (משרד, ללא קבלת קהל)";

/** Shown (highlighted) wherever a detail is still unknown. Anything that starts with "[להשלים" counts as an open item. */
export const TODO_MARK = "[להשלים]";

/** "[להשלים: <what is missing>]" - the visible open-item marker the pages highlight. */
export function todo(detail: string): string {
  return `[להשלים: ${detail}]`;
}
