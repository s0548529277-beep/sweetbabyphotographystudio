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
    const newborn = buildWhatsAppReply("newborn", "נועה");
    for (const p of NEWBORN.pkgs) {
      expect(newborn).toContain(`*${p.name}*`);
      expect(newborn).toContain(p.price);
    }
    for (const id of ["outdoor", "studio", "halaka", "smash"] as const) {
      const t = buildWhatsAppReply(id, "נועה");
      for (const p of OUTDOOR.pkgs) {
        expect(t).toContain(`*${p.name}*`);
        expect(t).toContain(p.price);
      }
    }
  });

  test("the greeting uses the known name, and never leaves a placeholder when there is none", () => {
    expect(buildWhatsAppReply("outdoor", "נועה").startsWith("היי נועה 💗")).toBe(true);
    for (const id of PRICE_LIST_TEMPLATE_IDS) {
      const t = buildWhatsAppReply(id, null);
      expect(t.startsWith("היי 💗")).toBe(true);
      expect(hasUnfilledPlaceholder(t)).toBe(false);
    }
  });

  test("the birth-basket text never quotes an amount", () => {
    const t = buildWhatsAppReply("newborn_basket", "נועה");
    expect(t).not.toMatch(PRICE_RE);
    expect(t).toContain("שולמית בן נאים");
    expect(t).toContain("4 סטים");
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
    expect(m.text).not.toContain("12 תמונות");
  });

  test("the newborn photo strip uses the photos it is given (max 4), the studio mail uses site photos", () => {
    const photos = ["https://sweetbabyphoto.shop/media/sign/a.jpg", "https://sweetbabyphoto.shop/media/sign/b.jpg"];
    const m = buildPriceListMail("newborn", { photos });
    for (const u of photos) expect(m.html).toContain(u);
    expect(buildPriceListMail("studio", {}).html).toContain("/email/studio-photo-1.jpg");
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
    const wa = buildWhatsAppReply("newborn_basket", "נועה");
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
    for (const n of [1, 2, 3, 4]) expect(html).toContain(`studio-photo-${n}.jpg`);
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

  test("WhatsApp: lifestyle carries its three packages, halaka and smash ask for the date", () => {
    const life = buildWhatsAppReply("lifestyle", "נועה");
    for (const p of LIFESTYLE.pkgs) {
      expect(life).toContain(`*${p.name}*`);
      expect(life).toContain(p.price);
    }
    expect(buildWhatsAppReply("halaka")).toContain("באיזה תאריך החלאקה");
    expect(buildWhatsAppReply("smash")).toContain("מתי יום ההולדת");
    for (const id of PRICE_LIST_TEMPLATE_IDS) expect(hasUnfilledPlaceholder(buildWhatsAppReply(id))).toBe(false);
  });
});
