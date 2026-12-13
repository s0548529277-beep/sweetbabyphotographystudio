import { describe, expect, it, test } from "bun:test";
import { buildGalleryCodeEmail, buildGalleryLinkEmail, galleryIntroLines, GALLERY_HELP_PHONE } from "./gallery-link-email";
import { DEFAULT_CM_SETTINGS, fillEmailTemplate } from "./client-management";

const LINK = "https://sweetbabyphoto.shop/newborn/gallery/57be433809d9e07c6f8952495a9ffcee";

describe("gallery link e-mail", () => {
  const filled = fillEmailTemplate(DEFAULT_CM_SETTINGS.galleryEmailText, { שם: "דנה", קישור: LINK });
  const mail = buildGalleryLinkEmail({ filledText: filled, link: LINK, codeMinutes: 15 });

  test("is RTL, has a real button to the gallery and a small fallback link", () => {
    expect(mail.html).toContain('dir="rtl"');
    expect(mail.html).toContain("direction:rtl;text-align:right");
    expect(mail.html).toContain(`<a href="${LINK}" style="display:inline-block;padding:14px 40px`);
    expect(mail.html).toContain("כניסה לגלריה");
    expect(mail.html.split(LINK).length - 1).toBe(3); // button href + fallback href + fallback text, never a bare long URL in the intro
  });

  test("explains the code step (the old mail said no password and never mentioned the code)", () => {
    expect(mail.html).toContain("קוד כניסה");
    expect(mail.html).toContain("15 דקות");
    expect(mail.html).not.toContain("אין צורך בחשבון או סיסמה");
  });

  test("keeps her brown button colour and the help line", () => {
    expect(mail.html).toContain("#4a2f26");
    expect(mail.html).toContain(GALLERY_HELP_PHONE);
    expect(mail.html).toContain("https://wa.me/972534181051");
  });

  test("the greeting and the hearts survive (the sender turns 💗 into her heart image)", () => {
    expect(mail.html).toContain("שלום דנה,");
    expect(mail.html).toContain("💗");
  });

  test("plain-text twin has the link on its own line, the steps and no image placeholders", () => {
    expect(mail.text).toContain(`\n${LINK}\n`);
    expect(mail.text).toContain("1. ");
    expect(mail.text).toContain("3. ");
    expect(mail.text).not.toContain("[image");
    expect(mail.text).not.toContain("<");
  });

  test("a customised admin text keeps its words but loses the raw link and the old closing line", () => {
    const custom = `שלום דנה,\nהתמונות מחכות לך, אפשר להיכנס בקישור:\n${LINK}\nמחכה לבחירה שלך 💗`;
    expect(galleryIntroLines(custom, LINK)).toEqual(["שלום דנה,", "התמונות מחכות לך, אפשר להיכנס בקישור."]);
    const m = buildGalleryLinkEmail({ filledText: custom, link: LINK });
    expect(m.html.split("מחכה לבחירה שלך").length - 1).toBe(1);
  });

  test("an old saved default (with the link inside the text) does not print the link twice in the intro", () => {
    const old = `שלום דנה,\nהתמונות שלך מוכנות לצפייה ובחירה — אפשר להיכנס בקישור, אין צורך בחשבון או סיסמה:\n${LINK}\nמחכה לבחירה שלך 💗`;
    const m = buildGalleryLinkEmail({ filledText: old, link: LINK });
    expect(m.html.split(LINK).length - 1).toBe(3);
  });

  test("an empty admin text falls back to a short default intro", () => {
    const m = buildGalleryLinkEmail({ filledText: "", link: LINK });
    expect(m.html).toContain("התמונות שלך מוכנות לצפייה ולבחירה");
  });

  test("the link is escaped inside attributes", () => {
    const m = buildGalleryLinkEmail({ filledText: "שלום", link: 'https://x.y/a"b' });
    expect(m.html).not.toContain('href="https://x.y/a"b"');
  });
});

describe("buildGalleryCodeEmail", () => {
  const link = "https://sweetbabyphoto.shop/newborn/gallery/abc123tokenxyz";
  const mail = buildGalleryCodeEmail({ name: "חנה", code: "481516", link, minutes: 15 });

  it("shows the code and a real button that signs in with one tap", () => {
    expect(mail.html).toContain("481516");
    expect(mail.html).toContain(`href="${link}?code=481516"`);
    expect(mail.html).toContain("כניסה לגלריה");
    expect(mail.html).toContain("שלום חנה,");
    expect(mail.html).toContain("15 דקות");
  });

  it("has a plain-text twin with the code and the same one-tap link on its own line", () => {
    expect(mail.text).toContain("481516");
    expect(mail.text.split("\n")).toContain(`${link}?code=481516`);
  });

  it("escapes the name and works without one", () => {
    expect(buildGalleryCodeEmail({ name: "<b>x</b>", code: "111111", link, minutes: 15 }).html).not.toContain("<b>x</b>");
    expect(buildGalleryCodeEmail({ code: "111111", link, minutes: 15 }).html).toContain("שלום,");
  });
});
