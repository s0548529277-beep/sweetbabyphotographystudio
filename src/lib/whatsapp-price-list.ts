// The photographer's price list inside the WhatsApp bot (owner request 2026-12-13: "תאשר לבוט לשלוח מחירון בוואצפ
// מעוצב יפה, לא מלל ארוך מידי … הבוט ישלח כל אחד לפי מה שהלקוחה שואלת").
//
// Pure module (no I/O). The numbers are NOT copied here: the messages are built from the same `NEWBORN` / `OUTDOOR`
// constants that draw the price cards in the e-mail drafts (email-draft-design.ts), so one price change updates both.
//
// WHY A FIXED, CODE-DECIDED PATH (not the model): the site prompt forbids the model to quote photographer prices, and
// a model that is allowed to "write a price list" can drift (a wrong figure, a package that does not exist). Here the
// code recognises the request and sends exactly the text below. The model only ever sees the lists as part of the
// conversation history afterwards, so it can explain what is written there and nothing else.
//
// What is deliberately NOT in the lists: the 750 ₪ studio-client MINI offer (Michal sends that by hand), the birth
// basket (credit amounts are never quoted), hourly prices (removed on 2026-11-07).
import { LIFESTYLE, NEWBORN, OUTDOOR, type Pkg } from "./email-draft-design";

export type PriceListKind = "newborn" | "outdoor" | "lifestyle";

/** Options-center switch (site-options.ts). */
export const PRICE_LIST_OPTION = "whatsapp_bot_price_list";

/** The one question the bot asks when somebody wants "a price list" and it is not clear which. Also how a pending question is recognised. */
export const PRICE_LIST_ASK_TEXT = [
  "אשמח לשלוח 💗 איזה מחירון מתאים?",
  "1️⃣ צילומי ניו בורן",
  "2️⃣ משפחה / חלאקה / גיל שנה (בסטודיו או בחוץ)",
  "3️⃣ השכרת הסטודיו או אביזרים",
].join("\n");

/** Added to the AI prompt on WhatsApp text turns while the switch is on: the site-chat rule "collect name + phone + e-mail, price list by e-mail" does not apply here. */
export const PRICE_LIST_PROMPT_NOTE =
  "\n\nמחירון הצלמת בוואטסאפ: בערוץ הזה (בשונה מהאתר) המערכת שולחת ללקוחה בעצמה מחירון מעוצב — ניו בורן, או משפחה / חלאקה / גיל שנה — ברגע שהיא כותבת ״מחירון״ או שואלת כמה עולה צילום. לכן כאן אין צורך לאסוף שם, טלפון ואימייל בשביל מחירון, ואין לשלוח למיכל ״בקשת מחירון״ במייל. אם היא שואלת על מחיר צילום של מיכל ולא קיבלה מחירון — בקשי שתכתוב ״מחירון ניו בורן״ או ״מחירון משפחה״. אל תכתבי סכומים של צילומי מיכל בעצמך. אם המחירון כבר מופיע למעלה בשיחה, מותר להסביר ולהשוות בין החבילות — רק לפי מה שכתוב בו, בלי להוסיף תוכן או מחיר.";

// ---- the message -------------------------------------------------------------------------------------------------------

/** One content line, shortened for a phone screen. The meaning is kept: only filler words go. */
function shortLine(line: string): string {
  return line
    .replace(" מעובדות", "")
    .replace(" בעיבוד אומנותי", "")
    .replace("קולאז׳ מעוצב", "קולאז׳")
    .replace("אלבום דיגיטלי, כריכת בוק 21/56", "אלבום דיגיטלי (כריכת בוק 21/56)")
    .replace(" — חוץ + סטודיו", " חוץ + סטודיו");
}

const NEWBORN_ICONS = ["🤍", "🤎", "🤍"];
const OUTDOOR_ICONS = ["✨", "🌿", "🌸"];
const LIFESTYLE_ICONS = ["🌿", "☀️", "🌟"];

function packageBlock(p: Pkg, icon: string): string {
  const star = p.featured ? "  ⭐ המומלצת" : "";
  return `${icon} *${p.name}* · ${p.price}${star}\n${p.lines.map(shortLine).join(" · ")}`;
}

/**
 * The WhatsApp text of one price list (WhatsApp formatting: *bold*). Short on purpose: about 600-900 characters.
 * `closing: false` drops the bot's closing question (the one-click chips of /admin/whatsapp send the list as it is).
 */
export function buildWhatsAppPriceList(kind: PriceListKind, opts: { closing?: boolean } = {}): string {
  const list = kind === "newborn" ? NEWBORN : kind === "lifestyle" ? LIFESTYLE : OUTDOOR;
  const icons = kind === "newborn" ? NEWBORN_ICONS : kind === "lifestyle" ? LIFESTYLE_ICONS : OUTDOOR_ICONS;
  const head = [`💗 *${list.title}* · MICHAL SIBONI`];
  // The newborn note is a long sentence about the atmosphere of the shoot; the outdoor and lifestyle ones are short lines
  // (which shoots the list covers / the spirit of the session), so only those go into the message.
  if (kind !== "newborn") head.push(list.note);
  const blocks = list.pkgs.map((p, i) => packageBlock(p, icons[i] ?? "✨"));
  const addons = `➕ ${list.addons}`;
  const close = "איזו חבילה מדברת אלייך? 💗\nרוצה שמיכל תחזור אלייך? כתבי ״לדבר עם מיכל״.";
  return [head.join("\n"), ...blocks, addons, ...(opts.closing === false ? [] : [close])].join("\n\n");
}

// ---- recognising the request -------------------------------------------------------------------------------------------

/** Removes niqqud, quotes and geresh so "ניו־בּוֹרן" and "ניו בורן" and `"מחירון"` all look the same. */
export function normalizeForPriceList(text: string): string {
  return text
    .replace(/[֑-ׇ]/g, "")
    .replace(/[־‐-―]/g, " ")
    .replace(/[׳״'"`´’“”]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// A question about money. "מחיר" also covers "מחירון" / "מחירים".
const PRICE_WORD = /מחיר|תעריפ|עלות|עולה|עולים|כמה זה|כמה (?:את |אתם )?לוקח(?:ת|ים)|חבילות/;
// A list request in the strict sense (used for the "which list?" question).
const LIST_NOUN = /מחירון|מחירים/;
const NEWBORN_TOPIC = /ניו ?בורן|ניובורן|newborn|יילוד|תינוק|תינוקת|שבועיים|נולד/;
const FAMILY_TOPIC =
  /חלאקה|חאלקה|חלקה|אפסרין|גיל שנה|בן שנה|בת שנה|שנה ראשונה|שנתיים|סמאש|קייק|משפחה|משפחתי|משפחתית|ילדים|ילד|ילדה|בחוץ|חוץ|בטבע|טבע|לייף ?סטייל/;
// "Lifestyle" has its own price list (three packages, galleries of 30 / 100 / 150 photos).
const LIFESTYLE_TOPIC = /לייף ?סטייל|lifestyle/;
// Questions about renting the studio or props are answered by the normal bot (it has the real studio prices and tools).
const RENTAL = /השכר|שכיר|לשכור|שוכר|אביזר|קטלוג|עגלה|שעה בסטודיו|שעת סטודיו|לשעה|כל שעה|קאשבק|מקדמה|סטודיו להשכרה|קוד כניסה|קוד דלת/;
// The birth basket has its own story (no amounts are quoted, see photography-options.ts).
const BASKET = /סל ?לידה|סלידה|קופת חולים|קופח|מאוחדת|מכבי|כללית|לאומית/;
const STUDIO_WORD = /סטודיו/;
// The studio's own name must not count as a "baby" topic or a "studio" signal.
const BRAND = /סוויט ?בייבי|סווית ?בייבי|sweet ?baby|sweetbaby/g;

export type PriceListPlan =
  | { kind: "send"; lists: PriceListKind[] }
  | { kind: "ask" };

/**
 * Decides what a customer's message is worth.
 *  - "send": the matching list(s). A price word AND a photography topic (newborn / family / halaka / one year /
 *            outdoor), or - right after the bot asked which list she wants - just the topic or the digit 1 / 2.
 *  - "ask": she asked for "מחירון / מחירים" with no topic at all (and nothing about the studio): one short question.
 *  - null:  everything else (studio rental, props, birth basket, a question without a price) goes to the normal bot.
 * `lastBotText` is the last thing the bot said in this conversation (unmarked), which is how a pending question is known.
 */
export function planPriceList(text: string, lastBotText: string | null): PriceListPlan | null {
  const raw = normalizeForPriceList(text);
  if (!raw) return null;
  const t = raw.replace(BRAND, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;

  const pending = (lastBotText ?? "").trim() === PRICE_LIST_ASK_TEXT;
  const newborn = NEWBORN_TOPIC.test(t);
  const family = FAMILY_TOPIC.test(t);
  const topic = newborn || family;
  const lists = (): PriceListKind[] =>
    LIFESTYLE_TOPIC.test(t) ? (newborn ? ["newborn", "lifestyle"] : ["lifestyle"]) : newborn && family ? ["newborn", "outdoor"] : newborn ? ["newborn"] : ["outdoor"];

  if (BASKET.test(t)) return null;

  if (pending) {
    if (/^1\b/.test(t)) return { kind: "send", lists: ["newborn"] };
    if (/^2\b/.test(t)) return { kind: "send", lists: ["outdoor"] };
    if (/^3\b/.test(t) || RENTAL.test(t)) return null;
    if (topic) return { kind: "send", lists: lists() };
    return null;
  }

  if (RENTAL.test(t)) return null;
  if (PRICE_WORD.test(t) && topic) return { kind: "send", lists: lists() };
  if (LIST_NOUN.test(t) && !topic && !STUDIO_WORD.test(t)) return { kind: "ask" };
  return null;
}
