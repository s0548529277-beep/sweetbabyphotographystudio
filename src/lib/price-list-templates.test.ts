// The four one-click price-list replies (WhatsApp text + designed mail). The numbers come from the same constants as the
// e-mail price cards; nothing may be left as an unfilled placeholder; the birth basket never carries an amount.
import { describe, expect, test } from "bun:test";
import { BIRTH_BASKET_FORM_URL, LIFESTYLE, NEWBORN, OUTDOOR } from "./email-draft-design";
import {
  PRICE_LIST_LABELS,
  PRICE_LIST_TEMPLATE_IDS,
  buildPriceListMail,
  buildWhatsAppReply,
  cleanDisplayName,
  firstName,
  hasUnfilledPlaceholder,
} from "./price-list-templates";

const PRICE_RE = /\d[\d,]*\s?₪|₪\s?\d/;

describe("labels", () => {
  test("every template has a Hebrew label", () => {
    expect(PRICE_LIST_TEMPLATE_IDS).toEqual(["newborn", "newborn_basket", "outdoor", "halaka", "smash", "lifestyle", "studio"]);
    for (const id of PRICE_LIST_TEMPLATE_IDS) expect(PRICE_LIST_LABELS[id]).toMatch(/[א-ת]/);
  });
});

describe("WhatsApp text", () => {
  test("price lists carry every package name and price of the e-mail cards", () => {
    const newborn = buildWhatsAppReply("newborn");
    for (const p of NEWBORN.pkgs) {
      expect(newborn).toContain(`*${p.name}*`);
      expect(newborn).toContain(p.price);
    }
    for (const id of ["outdoor", "studio", "halaka", "smash"] as const) {
      const t = buildWhatsAppReply(id);
      for (const p of OUTDOOR.pkgs) {
        expect(t).toContain(`*${p.name}*`);
        expect(t).toContain(p.price);
      }
    }
  });

  test("the WhatsApp reply is fixed: the price list and a short explanation, nothing personal", () => {
    for (const id of PRICE_LIST_TEMPLATE_IDS) {
      const t = buildWhatsAppReply(id);
      // no greeting, no thanks, no congratulations, no question to the customer, no bot closing line, no placeholder
      expect(t).not.toMatch(/^היי/);
      expect(t).not.toMatch(/תודה שפנית|מזל טוב|כיף לשמוע|אבדוק לך|ספרי לי|עדכני אותי|באיזו קופה את|רוצה שמיכל תחזור|איזו חבילה מדברת/);
      expect(hasUnfilledPlaceholder(t)).toBe(false);
      expect(t).toContain("*"); // still the designed list / explanation (WhatsApp bold)
    }
    // the same text every time (it does not depend on who is in the conversation)
    expect(buildWhatsAppReply("outdoor")).toBe(buildWhatsAppReply("outdoor"));
  });

  test("the birth-basket text never quotes an amount", () => {
    const t = buildWhatsAppReply("newborn_basket");
    expect(t).not.toMatch(PRICE_RE);
    expect(t).toContain("שולמית בן נאים");
    expect(t).toContain("3 סטים");
    expect(t).toContain("12 תמונות מעובדות");
    expect(t).toContain("קולאז׳ מעוצב");
    expect(t).not.toContain("4 סטים");
  });

  test("birth basket: the form comes first, then Michal is told, then Michal asks Shulamit to call back (owner, 2026-12-15)", () => {
    const t = buildWhatsAppReply("newborn_basket");
    expect(t).toContain("קודם כול ממלאים את טופס ההרשמה");
    expect(t).toContain("מעדכנים את מיכל");
    expect(t).toContain("מיכל מבקשת משולמית לחזור");
    expect(t).not.toContain("052-712-6888"); // the customer does not call Shulamit herself
    expect(t).not.toMatch(/מתקשרים לשולמית/);
  });

  test("birth basket: the calculator is linked from the WhatsApp text and the mail (owner, 2026-12-15)", () => {
    const wa = buildWhatsAppReply("newborn_basket");
    expect(wa).toContain("https://sweetbabyphoto.shop/birth-basket-calculator");
    const m = buildPriceListMail("newborn_basket", { name: "נועה" });
    expect(m.html).toContain("https://sweetbabyphoto.shop/birth-basket-calculator");
    expect(m.html).toContain("למחשבון סל לידה");
    expect(m.text).toContain("https://sweetbabyphoto.shop/birth-basket-calculator");
  });

  test("the studio reply points to the studio page", () => {
    expect(buildWhatsAppReply("studio")).toContain("https://sweetbabyphoto.shop/studio-photography");
  });
});

describe("first name", () => {
  test("only the first word; an address, a number or nothing gives an empty greeting name", () => {
    expect(firstName("נועה כהן")).toBe("נועה");
    expect(firstName("  מרים  ")).toBe("מרים");
    expect(firstName("noa@gmail.com")).toBe("");
    expect(firstName("052-1234567")).toBe("");
    expect(firstName(null)).toBe("");
  });
});

describe("designed mail", () => {
  test("every mail is right-to-left, has her signature, a subject and a plain-text twin", () => {
    for (const id of PRICE_LIST_TEMPLATE_IDS) {
      const m = buildPriceListMail(id, { name: "נועה" });
      expect(m.subject).toMatch(/[א-ת]/);
      expect(m.html).toContain('dir="rtl"');
      expect(m.html).toContain("direction:rtl");
      expect(m.html).toContain("michal-wordmark.png");
      expect(m.html).toContain("michal-signature.gif");
      expect(m.html).toContain("btn-michal-gallery.gif");
      expect(m.html).toContain("היי נועה,");
      expect(m.text).toContain("היי נועה,");
      expect(m.text).toContain("MICHAL SIBONI");
    }
  });

  test("no placeholder is left in a mail that is sent without a final edit", () => {
    for (const id of PRICE_LIST_TEMPLATE_IDS) {
      const m = buildPriceListMail(id, {});
      expect(hasUnfilledPlaceholder(m.text)).toBe(false);
      expect(m.html).not.toContain("✎ לפני שליחה");
      expect(m.html).toContain("היי,");
    }
  });

  test("price cards carry the same names and prices as the constants", () => {
    const newborn = buildPriceListMail("newborn", {});
    for (const p of NEWBORN.pkgs) {
      expect(newborn.html).toContain(p.name);
      expect(newborn.html).toContain(p.price.replace("₪", "").trim());
    }
    for (const id of ["outdoor", "studio"] as const) {
      const m = buildPriceListMail(id, {});
      for (const p of OUTDOOR.pkgs) expect(m.html).toContain(p.name);
      expect(m.html).toContain("1,750");
    }
  });

  test("the studio mail is titled as a studio list, the outdoor one keeps its title", () => {
    expect(buildPriceListMail("studio", {}).html).toContain("מחירון צילומי סטודיו");
    expect(buildPriceListMail("studio", {}).html).not.toContain(OUTDOOR.title);
    expect(buildPriceListMail("outdoor", {}).html).toContain(OUTDOOR.title);
  });

  test("the birth-basket mail has the process, the package and no price card or amount", () => {
    const m = buildPriceListMail("newborn_basket", { name: "נועה" });
    expect(m.html).toContain("שולמית בן נאים");
    expect(m.html).toContain("אלבום מעוצב ומודפס 20/40");
    expect(m.html).not.toContain("PAMPER");
    // the two highlighted boxes render as boxes, not as a literal ">"
    expect(m.html).not.toContain("&gt;");
    expect(m.text).not.toMatch(/^>/m);
    expect(m.text).not.toMatch(PRICE_RE);
    // the package: 3 sets, 12 processed photos and a designed collage (owner, 2026-12-15)
    expect(m.html).toContain("3 סטים");
    expect(m.html).toContain("12 תמונות מעובדות");
    expect(m.html).toContain("קולאז׳ מעוצב");
    expect(m.html).not.toContain("4 סטים");
    // next steps: the form first, then the customer tells Michal, then Michal asks Shulamit to call back
    expect(m.html).toContain("קודם כול ממלאים את טופס ההרשמה");
    expect(m.html).toContain("מעדכנות אותי שמילאת");
    expect(m.html).toContain("אני מבקשת משולמית שתחזור אלייך");
    // the numbers of Shulamit and Michal close the mail, in a small RTL box above the signature (owner, 2026-12-17)
    expect(m.html).toContain("לשאלות ולתיאום");
    expect(m.html).toContain("052-712-6888");
    expect(m.html).toContain("053-418-1051");
    expect(m.html.indexOf("052-712-6888")).toBeGreaterThan(m.html.indexOf("טופס ההרשמה"));
    expect(m.text).toContain("שולמית בן נאים, יועצת שינה: 052-712-6888");
    expect(m.text).toContain("מיכל סיבוני, צלמת ניו בורן: 053-418-1051");
    expect(m.html).not.toContain("מתקשרים לשולמית");
    expect(m.text).toContain("12 תמונות מעובדות");
  });

  test("only the birth-basket mail carries Shulamit's number; the price-list mails do not", () => {
    for (const id of PRICE_LIST_TEMPLATE_IDS) {
      if (id === "newborn_basket") continue;
      const m = buildPriceListMail(id, { name: "נועה" });
      expect(m.html).not.toContain("052-712-6888");
      expect(m.text).not.toContain("052-712-6888");
    }
  });

  test("the newborn photo strip uses the photos it is given (max 4), the studio mail uses site photos", () => {
    const photos = ["https://sweetbabyphoto.shop/media/sign/a.jpg", "https://sweetbabyphoto.shop/media/sign/b.jpg"];
    const m = buildPriceListMail("newborn", { photos });
    for (const u of photos) expect(m.html).toContain(u);
    expect(buildPriceListMail("studio", {}).html).toContain("/email/studio-house-1.jpg");
  });

  test("a name with markup or placeholder brackets is cleaned and escaped", () => {
    expect(cleanDisplayName("  <b>נועה</b> [[x]] ")).toBe("b נועה /b x");
    const m = buildPriceListMail("newborn", { name: '<script>alert(1)</script>' });
    expect(m.html).not.toContain("<script>");
    expect(hasUnfilledPlaceholder(m.text)).toBe(false);
  });
});

describe("birth-basket registration form", () => {
  test("the basket mail and the WhatsApp text both carry the registration form link", () => {
    expect(BIRTH_BASKET_FORM_URL).toBe("https://forms.fillout.com/t/wLzp3NE7Asus");
    const wa = buildWhatsAppReply("newborn_basket");
    expect(wa).toContain(BIRTH_BASKET_FORM_URL);
    expect(wa).not.toMatch(PRICE_RE);
    const mail = buildPriceListMail("newborn_basket", { name: "נועה" });
    expect(mail.html).toContain(`href="${BIRTH_BASKET_FORM_URL}"`); // the button
    expect(mail.html).toContain("לטופס הרשמה לסל לידה");
    expect(mail.text).toContain(BIRTH_BASKET_FORM_URL);
    expect(mail.html).not.toMatch(PRICE_RE);
  });

  test("the outdoor mail has the strip it is given on top and a photo in every package", () => {
    const strip = ["a", "b", "c", "d"].map((n) => `https://x.test/${n}.jpg`);
    const mail = buildPriceListMail("outdoor", { photos: strip });
    for (const u of strip) expect(mail.html).toContain(u);
    expect(mail.html).not.toContain("family-fish-water.jpg"); // a full strip needs no stand-in
    for (const n of ["dream", "popular", "magic"]) expect(mail.html).toContain(`outdoor-card-${n}.jpg`);
    // no photo at all: the single wide hero photo stands in
    expect(buildPriceListMail("outdoor", { photos: [] }).html).toContain("family-fish-water.jpg");
  });

  test("the studio mail has four studio photos on top", () => {
    const html = buildPriceListMail("studio", {}).html;
    // the two photos without a child (empty room, window room) are gone: two house photos with a child, two studio photos with a child
    for (const f of ["studio-house-1.jpg", "studio-house-2.jpg", "studio-photo-2.jpg", "studio-photo-4.jpg"]) expect(html).toContain(f);
    for (const f of ["studio-photo-1.jpg", "studio-photo-3.jpg"]) expect(html).not.toContain(f);
  });
});

describe("halaka, smash cake and lifestyle", () => {
  test("each has its own subject, its own photos on top and a photo in every package", () => {
    const subjects = new Set<string>();
    for (const [id, strip, cards] of [
      ["halaka", ["halaka-photo-1", "halaka-photo-2", "halaka-photo-3", "halaka-photo-4"], ["outdoor-card-dream", "outdoor-card-popular", "outdoor-card-magic"]],
      ["smash", ["smash-photo-1", "smash-photo-2", "smash-photo-3", "smash-photo-4"], ["outdoor-card-dream", "outdoor-card-popular", "outdoor-card-magic"]],
      ["lifestyle", ["lifestyle-photo-1", "lifestyle-photo-2", "lifestyle-photo-3", "lifestyle-photo-4"], ["lifestyle-photo-1", "lifestyle-photo-2", "lifestyle-photo-3"]],
    ] as const) {
      const m = buildPriceListMail(id, {});
      subjects.add(m.subject);
      if (strip) for (const n of strip) expect(m.html).toContain(`${n}.jpg`);
      for (const n of cards) expect(m.html).toContain(`${n}.jpg`);
      expect(hasUnfilledPlaceholder(m.text)).toBe(false);
      expect(m.html).not.toContain("&gt;");
    }
    expect(subjects.size).toBe(3);
  });

  test("halaka and smash carry their own title over the shared three packages; lifestyle has its own list", () => {
    const halaka = buildPriceListMail("halaka", {}).html;
    expect(halaka).toContain("מחירון צילומי חלאקה");
    expect(halaka).not.toContain(OUTDOOR.title);
    for (const p of OUTDOOR.pkgs) expect(halaka).toContain(p.name);
    expect(buildPriceListMail("smash", {}).html).toContain("מחירון סמאש קייק וגיל שנה");
    const life = buildPriceListMail("lifestyle", {});
    for (const p of LIFESTYLE.pkgs) {
      expect(life.html).toContain(p.name);
      expect(life.text).toContain(p.price);
    }
    expect(life.html).not.toContain("חבילה מפנקת");
  });

  test("WhatsApp: lifestyle carries its three packages, halaka and smash carry their own title and a short explanation", () => {
    const life = buildWhatsAppReply("lifestyle");
    for (const p of LIFESTYLE.pkgs) {
      expect(life).toContain(`*${p.name}*`);
      expect(life).toContain(p.price);
    }
    expect(buildWhatsAppReply("halaka")).toContain("מחירון צילומי חלאקה");
    expect(buildWhatsAppReply("halaka")).toContain("בסטודיו או בחוץ");
    expect(buildWhatsAppReply("smash")).toContain("מחירון סמאש קייק וגיל שנה");
    for (const id of PRICE_LIST_TEMPLATE_IDS) expect(hasUnfilledPlaceholder(buildWhatsAppReply(id))).toBe(false);
  });
});
