import test from "node:test";
import assert from "node:assert/strict";
import { SITE_INQUIRY_QUERY, SITE_INQUIRY_SUBJECT, customerEmailInNotice, isSilentLeadNotice } from "./site-inquiry";

test("site inquiry subjects: real inquiries match, visitor alerts and other mail do not", () => {
  const yes = [
    "🔥 ליד חם · צילומים עם מיכל · רחל",
    "ליד חדש · השכרת סטודיו · דנה",
    "🔥 ליד חם מהשאלון · רחל · מיני",
    "💗 רחל בחרה בחבילה: מפנקת (1,300 ₪)",
    "הודעה מהצ׳אט באתר — דנה",
    "💬 הודעה מצ'אט האתר · דנה · 0501234567",
    "✉️ פנייה מטופס יצירת הקשר באתר · דנה · 0501234567",
    "פנייה · צילומים עם מיכל · דנה",
    "פנייה · סטודיו לייפסטייל — דנה",
    "פנייה · הבית כסטודיו לייפסטייל — דנה",
    "מעוניינת במימוש סל לידה — דנה",
    "📞 הודעה מלקוחה בטלפון · 0501234567",
  ];
  const no = [
    "🔥 ליד חם: דנה",
    "🔥 חזרה לאתר: דנה",
    "תודה שהיית אצלנו 💗 · Sweetbaby",
    "אישור הזמנה — השכרת אביזרים",
    "📋 למי לחזור — 18.11",
  ];
  for (const s of yes) assert.ok(SITE_INQUIRY_SUBJECT.test(s), s);
  for (const s of no) assert.ok(!SITE_INQUIRY_SUBJECT.test(s), s);
});

test("customerEmailInNotice skips the studio / owner / site addresses and finds the customer's", () => {
  const text = [
    "מאת: Sweetbaby · לידים <m0548529277@gmail.com>",
    "שם: דנה",
    "מייל: Dana.Cohen@Gmail.com.",
    "לכל שאלה: studio@sweetbabyphoto.shop, s0548529277@gmail.com",
  ].join("\n");
  assert.equal(customerEmailInNotice(text), "dana.cohen@gmail.com");
  assert.equal(customerEmailInNotice("מאת: m0548529277@gmail.com\nטלפון: 0501234567"), null);
  assert.equal(customerEmailInNotice("מאת: m0548529277+x@gmail.com\nאימייל: a@b.co.il"), "a@b.co.il");
});

test("a lead notice is stored silently only when it goes to the studio mailbox, is an inquiry and carries the customer's e-mail", () => {
  const body = "שם: רחל\nטלפון: 0501234567\nמייל: rachel@example.com";
  const m = "m0548529277@gmail.com";
  assert.equal(isSilentLeadNotice(m, "ליד חדש · צילומים עם מיכל · רחל", body), true);
  assert.equal(isSilentLeadNotice(" M0548529277@gmail.com ", "🔥 ליד חם מהשאלון · רחל · מיני", body), true);
  // no customer e-mail (phone only) or only the studio's own address: the notice stays the alert
  assert.equal(isSilentLeadNotice(m, "ליד חדש · צילומים עם מיכל · רחל", "טלפון: 0501234567 · מייל: —"), false);
  assert.equal(isSilentLeadNotice(m, "ליד חדש · צילומים עם מיכל · רחל", "נשלח אל m0548529277@gmail.com"), false);
  // orders, visitor alerts and mail to anyone else are never silent
  assert.equal(isSilentLeadNotice(m, "הזמנת סטודיו חדשה · רחל", body), false);
  assert.equal(isSilentLeadNotice(m, "🔥 ליד חם: רחל", body), false);
  assert.equal(isSilentLeadNotice("rachel@example.com", "ליד חדש · צילומים עם מיכל · רחל", body), false);
});

test("the lifestyle-house request notice is an inquiry notice and is stored silently when it carries the customer's e-mail", () => {
  const subject = "פנייה · סטודיו לייפסטייל — רחל";
  assert.ok(SITE_INQUIRY_SUBJECT.test(subject));
  assert.ok(SITE_INQUIRY_QUERY.includes("סטודיו לייפסטייל"));
  assert.equal(isSilentLeadNotice("m0548529277@gmail.com", subject, "שם: רחל\nמייל: rachel@example.com"), true);
  assert.equal(isSilentLeadNotice("m0548529277@gmail.com", subject, "שם: רחל\nטלפון: 0501234567"), false);
});
