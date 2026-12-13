// The WhatsApp price list: the text is built from the SAME data as the e-mail price cards, stays short, and is only
// chosen by clear rules (price word + photography topic, or the answer to the one question).
import { describe, expect, test } from "bun:test";
import { NEWBORN, OUTDOOR } from "./email-draft-design";
import { PRICE_LIST_ASK_TEXT, buildWhatsAppPriceList, normalizeForPriceList, planPriceList } from "./whatsapp-price-list";

describe("the message", () => {
  test("every package name and price of the e-mail cards is in the message (one source of truth)", () => {
    for (const [kind, list] of [["newborn", NEWBORN], ["outdoor", OUTDOOR]] as const) {
      const text = buildWhatsAppPriceList(kind);
      for (const p of list.pkgs) {
        expect(text).toContain(`*${p.name}*`);
        expect(text).toContain(p.price);
      }
      expect(text).toContain(list.title);
    }
  });

  test("newborn: the three packages, the add-ons, the contents in short form", () => {
    const t = buildWhatsAppPriceList("newborn");
    expect(t).toContain("970₪");
    expect(t).toContain("1,300₪");
    expect(t).toContain("1,650₪");
    expect(t).toContain("אלבום 280₪");
    expect(t).toContain("2 סטים · 8 תמונות · קולאז׳");
    expect(t).not.toContain("מעובדות");
    // the featured package is marked once
    expect(t.match(/המומלצת/g)?.length).toBe(1);
  });

  test("outdoor: three packages, the custom-shoot line, the album cover detail is kept", () => {
    const t = buildWhatsAppPriceList("outdoor");
    expect(t).toContain("1,250₪");
    expect(t).toContain("1,750₪");
    expect(t).toContain("2,350₪");
    expect(t).toContain("צילום שאינו בחבילה");
    expect(t).toContain("אלבום דיגיטלי (כריכת בוק 21/56)");
    expect(t).not.toContain("בעיבוד אומנותי");
  });

  test("short enough for a phone and nothing that must stay out of the public list", () => {
    for (const kind of ["newborn", "outdoor"] as const) {
      const t = buildWhatsAppPriceList(kind);
      expect(t.length).toBeLessThan(1000);
      // the 750 ₪ studio-client MINI offer is never in the list (1,750 is a different, real price)
      expect(t).not.toMatch(/(^|[^\d,])750/);
      expect(t).not.toContain("סל לידה");
      expect(t).not.toMatch(/לשעה|שעה ראשונה|300₪ לשעה/);
      expect(t).toContain("לדבר עם מיכל");
    }
  });
});

describe("recognising the request", () => {
  const send = (...lists: string[]) => ({ kind: "send", lists });

  test("price word + topic", () => {
    expect(planPriceList("כמה עולה צילום ניו בורן?", null)).toEqual(send("newborn"));
    expect(planPriceList("מחירון ניוּ־בּוֹרן", null)).toEqual(send("newborn"));
    expect(planPriceList("היי, מה המחיר של צילומי חלאקה?", null)).toEqual(send("outdoor"));
    expect(planPriceList("כמה את לוקחת על צילום משפחה", null)).toEqual(send("outdoor"));
    expect(planPriceList("מחירים לגיל שנה", null)).toEqual(send("outdoor"));
    expect(planPriceList("כמה עולה סמאש קייק?", null)).toEqual(send("outdoor"));
    expect(planPriceList("כמה עולה צילום משפחה עם תינוק", null)).toEqual(send("newborn", "outdoor"));
  });

  test("a bare list request gets the one question", () => {
    expect(planPriceList("מחירון", null)).toEqual({ kind: "ask" });
    expect(planPriceList("אפשר מחירים בבקשה", null)).toEqual({ kind: "ask" });
  });

  test("studio rental, props, birth basket and questions without a price go to the normal bot", () => {
    expect(planPriceList("כמה עולה שעה בסטודיו?", null)).toBeNull();
    expect(planPriceList("מחירון סטודיו", null)).toBeNull();
    expect(planPriceList("כמה עולה להשכיר אביזרים לניו בורן", null)).toBeNull();
    expect(planPriceList("כמה עולה ניו בורן בסל לידה של מכבי?", null)).toBeNull();
    expect(planPriceList("אשמח לפרטים על צילומי ניו בורן", null)).toBeNull();
    expect(planPriceList("כמה עולה בסוויט בייבי?", null)).toBeNull();
    expect(planPriceList("שלום", null)).toBeNull();
    expect(planPriceList("", null)).toBeNull();
  });

  test("the studio's own name is not a 'baby' topic", () => {
    expect(planPriceList("כמה עולה סוויט בייבי", null)).toBeNull();
    expect(planPriceList("מה המחיר? סוויט בייבי", null)).toBeNull();
  });

  test("right after the question: digits and topics are answers, anything else is not", () => {
    expect(planPriceList("1", PRICE_LIST_ASK_TEXT)).toEqual(send("newborn"));
    expect(planPriceList("2", PRICE_LIST_ASK_TEXT)).toEqual(send("outdoor"));
    expect(planPriceList("3", PRICE_LIST_ASK_TEXT)).toBeNull();
    expect(planPriceList("ניו בורן", PRICE_LIST_ASK_TEXT)).toEqual(send("newborn"));
    expect(planPriceList("חלאקה", PRICE_LIST_ASK_TEXT)).toEqual(send("outdoor"));
    expect(planPriceList("השכרת אביזרים", PRICE_LIST_ASK_TEXT)).toBeNull();
    // the question is not repeated in a loop
    expect(planPriceList("מחירון", PRICE_LIST_ASK_TEXT)).toBeNull();
    expect(planPriceList("לא יודעת", PRICE_LIST_ASK_TEXT)).toBeNull();
  });

  test("a digit without a pending question means nothing", () => {
    expect(planPriceList("1", null)).toBeNull();
    expect(planPriceList("2", "היי, איך אפשר לעזור?")).toBeNull();
  });

  test("normalisation drops niqqud, maqaf and quotes", () => {
    expect(normalizeForPriceList(" ניוּ־בּוֹרן ״מחירון״ ")).toBe("ניובורן מחירון");
  });
});
