import { describe, expect, test } from "bun:test";
import {
  BIRTH_BASKET_CALC_URL,
  CONSULTATION_PLACES,
  CONSULTATION_PLACES_NOTE,
  DEFAULT_CALC_CONFIG,
  ESTIMATE_NOTE,
  REFUND_FROM_RECEIPT_HINT,
  TOP_INSURANCE,
  topInsuranceLabel,
  birthNeedsBasketCheck,
  birthNumberLabel,
  buildCalcSummary,
  calculate,
  cleanFreeText,
  outsideBasketAmount,
  discountedPrice,
  priceNumber,
  sanitizeCalcConfig,
  shekel,
  type CalcInput,
} from "./birth-basket-calculator";
import { NEWBORN } from "./email-draft-design";

const cfg = DEFAULT_CALC_CONFIG;
const none = (kupa: CalcInput["kupa"]): CalcInput => ({ kupa, used: {} });

describe("birth-basket calculator", () => {
  test("a full basket follows Shulamit's numbers of 17.12.2026 per kupa (basket, receipts, difference, credit)", () => {
    // her own figures: Clalit 2,376 / 3,175 (she wrote a difference of 800, the subtraction gives 799), Leumit 2,360 / 3,150 / 790 / 1,180, Maccabi 2,350 / 3,150 / 800 / 1,175
    const expected = { maccabi: [2350, 3150, 800, 1175], clalit: [2376, 3175, 799, 1188], leumit: [2360, 3150, 790, 1180] } as const;
    for (const kupa of ["maccabi", "clalit", "leumit"] as const) {
      const r = calculate(cfg, none(kupa));
      expect(r.status).toBe("ok");
      if (r.status !== "ok") continue;
      const [basket, receipts, difference, credit] = expected[kupa];
      expect(r.kind).toBe("full");
      expect(r.remaining).toBe(basket);
      expect(r.receipts).toBe(receipts);
      expect(r.kupaRefund).toBe(basket);
      expect(r.difference).toBe(difference);
      expect(r.credit).toBe(credit); // half of the amount redeemed
      expect(r.free).toBe(true); // a full basket = the session is free
      expect(r.toPay).toBe(0);
    }
  });

  test("a doula and a prep course lower the basket; the rest is redeemed in the same ratio", () => {
    const r = calculate(cfg, { kupa: "clalit", used: { doula: { used: true, amount: 600 }, prep_course: { used: true, amount: 250 } } });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.kind).toBe("partial");
    expect(r.usedTotal).toBe(850);
    expect(r.remaining).toBe(1526); // Clalit 2,376 - 850
    expect(r.receipts).toBe(Math.round((1526 * 3175) / 2376)); // always the same ratio as the full basket (the kupa refunds 75% of the receipt)
    expect(r.kupaRefund).toBe(1526);
    expect(r.difference).toBe(r.receipts - 1526);
    expect(r.credit).toBe(763);
    expect(r.free).toBe(false);
    expect(r.toPay).toBe(1300 - 763);
  });

  test("an unchecked service counts for nothing even when an amount was typed", () => {
    const r = calculate(cfg, { kupa: "maccabi", used: { doula: { used: false, amount: 900 } } });
    expect(r.status === "ok" && r.kind === "full").toBe(true);
  });

  test("less than the minimum left = not eligible, offered the discount (the minimum is Shulamit's number)", () => {
    const r = calculate(cfg, { kupa: "leumit", used: { doula: { used: true, amount: 1500 } } });
    expect(r.status).toBe("not_eligible");
    if (r.status === "not_eligible" && r.reason === "too_little") {
      expect(r.remaining).toBe(860); // Leumit 2,360 - 1,500
      expect(r.minPartial).toBe(1000);
      expect(r.discountPercent).toBe(10);
    } else {
      throw new Error("expected too_little");
    }
    // exactly the minimum is enough
    const edge = calculate(cfg, { kupa: "leumit", used: { doula: { used: true, amount: 1360 } } });
    expect(edge.status).toBe("ok");
  });

  test("an amount above the basket is capped at the basket (nothing left), a negative one counts as zero", () => {
    const over = calculate(cfg, { kupa: "clalit", used: { doula: { used: true, amount: 99999 } } });
    expect(over.status === "not_eligible" && over.reason === "too_little" && over.remaining === 0).toBe(true);
    const neg = calculate(cfg, { kupa: "clalit", used: { doula: { used: true, amount: -400 } } });
    expect(neg.status === "ok" && neg.kind === "full").toBe(true);
  });

  test("a fixed-amount service needs no typing", () => {
    const c = sanitizeCalcConfig({ ...cfg, services: [{ id: "doula", label: "דולה", amount: 500 }] });
    const r = calculate(c, { kupa: "clalit", used: { doula: { used: true } } });
    expect(r.status === "ok" && r.remaining === 1876).toBe(true);
  });

  test("Meuhedet is offered the discount; no kupa chosen asks for one; 'don't know' says to check", () => {
    expect(calculate(cfg, none("meuhedet"))).toEqual({ status: "not_eligible", reason: "meuhedet", discountPercent: 10 });
    expect(calculate(cfg, none("unknown")).status).toBe("unknown_kupa");
    expect(calculate(cfg, none(null)).status).toBe("need_kupa");
  });

  test("a partial basket whose credit covers the package leaves nothing to pay", () => {
    const c = sanitizeCalcConfig({ ...cfg, packagePrice: 500 });
    const r = calculate(c, { kupa: "clalit", used: { doula: { used: true, amount: 500 } } });
    expect(r.status === "ok" && r.toPay === 0 && r.free === false).toBe(true);
  });

  test("Michal can turn 'full basket = free' off", () => {
    const c = sanitizeCalcConfig({ ...cfg, fullBasketFree: false });
    const r = calculate(c, none("clalit"));
    expect(r.status === "ok" && r.free === false && r.toPay === 1300 - 1188).toBe(true);
  });

  test("every number comes from the settings (Shulamit's and Michal's)", () => {
    const c = sanitizeCalcConfig({
      kupot: { maccabi: { basket: 2000, receiptsForFull: 2800 }, clalit: {}, leumit: {} },
      minPartial: 500,
      creditRate: 0.4,
      packagePrice: 1400,
    });
    const r = calculate(c, none("maccabi"));
    expect(r.status === "ok" && r.receipts === 2800 && r.difference === 800 && r.credit === 800).toBe(true);
    // the other kupot keep the defaults
    const k = calculate(c, none("clalit"));
    expect(k.status === "ok" && k.receipts === 3175).toBe(true);
  });
});

describe("pregnancy number, multiple pregnancy and the discount for whoever cannot redeem", () => {
  test("the package covers 4 pregnancies: three earlier redemptions still leave this one, four leave nothing", () => {
    const three = calculate(cfg, { ...none("maccabi"), previousRedeemed: 3 });
    expect(three.status).toBe("ok");
    const four = calculate(cfg, { ...none("maccabi"), previousRedeemed: 4 });
    expect(four).toEqual({ status: "not_eligible", reason: "pregnancies", discountPercent: 10, maxPregnancies: 4 });
    // more than the limit is the same, nonsense input counts as zero
    expect(calculate(cfg, { ...none("clalit"), previousRedeemed: 9 }).status).toBe("not_eligible");
    expect(calculate(cfg, { ...none("clalit"), previousRedeemed: Number.NaN }).status).toBe("ok");
    expect(calculate(cfg, { ...none("clalit"), previousRedeemed: -2 }).status).toBe("ok");
  });

  test("the number of pregnancies is Shulamit's setting", () => {
    const c = sanitizeCalcConfig({ ...cfg, maxPregnancies: 2 });
    expect(calculate(c, { ...none("leumit"), previousRedeemed: 1 }).status).toBe("ok");
    expect(calculate(c, { ...none("leumit"), previousRedeemed: 2 }).status).toBe("not_eligible");
  });

  test("a multiple pregnancy is worked out personally (the kupot double the basket), but Meuhedet and used-up come first", () => {
    expect(calculate(cfg, { ...none("maccabi"), multiple: true })).toEqual({ status: "multiple" });
    expect(calculate(cfg, { ...none("meuhedet"), multiple: true }).status).toBe("not_eligible");
    expect(calculate(cfg, { ...none("maccabi"), multiple: true, previousRedeemed: 4 }).status).toBe("not_eligible");
  });

  test("recovery nights lower the basket in Maccabi but not in Leumit (which pays them outside the package)", () => {
    const used = { recovery: { used: true, amount: 900 } };
    const m = calculate(cfg, { kupa: "maccabi", used });
    expect(m.status === "ok" && m.usedTotal === 900 && m.remaining === 1450).toBe(true);
    const l = calculate(cfg, { kupa: "leumit", used });
    expect(l.status === "ok" && l.kind === "full" && l.usedTotal === 0 && l.remaining === 2360).toBe(true);
    // used up by the recovery nights alone in Maccabi -> the discount
    const gone = calculate(cfg, { kupa: "maccabi", used: { recovery: { used: true, amount: 1413 }, doula: { used: true, amount: 600 } } });
    expect(gone.status).toBe("not_eligible");
  });

  test("the discount percent is Michal's setting, and the old setting name is still read", () => {
    const c = sanitizeCalcConfig({ ...cfg, noBasketDiscountPercent: 15 });
    const r = calculate(c, none("meuhedet"));
    expect(r.status === "not_eligible" && r.discountPercent === 15).toBe(true);
    const old = sanitizeCalcConfig({ meuhedetDiscountPercent: 12 });
    expect(old.noBasketDiscountPercent).toBe(12);
    expect(sanitizeCalcConfig({ noBasketDiscountPercent: 500 }).noBasketDiscountPercent).toBe(100);
    expect(sanitizeCalcConfig({}).noBasketDiscountPercent).toBe(10);
  });

  test("10% off the newborn price list gives whole shekels", () => {
    const prices = NEWBORN.pkgs.map((p) => discountedPrice(priceNumber(p.price), 10));
    expect(prices).toEqual([873, 1170, 1485]);
    expect(priceNumber("1,300₪")).toBe(1300);
    expect(discountedPrice(1000, 0)).toBe(1000);
    expect(discountedPrice(1000, 150)).toBe(0);
  });
});

describe("sanitizeCalcConfig", () => {
  test("garbage falls back to the defaults", () => {
    expect(sanitizeCalcConfig(null)).toEqual(cfg);
    expect(sanitizeCalcConfig("x")).toEqual(cfg);
    expect(sanitizeCalcConfig({ minPartial: "abc", creditRate: "x", kupot: 5 })).toEqual(cfg);
    expect(sanitizeCalcConfig({ maxPregnancies: null }).maxPregnancies).toBe(4);
  });

  test("receipts can never be below the basket, the rate stays between 0 and 1, text is cleaned, services are capped", () => {
    const c = sanitizeCalcConfig({
      kupot: { maccabi: { basket: 2000, receiptsForFull: 100 } },
      creditRate: 7,
      services: Array.from({ length: 20 }, (_, i) => ({ id: "a b", label: `<b>שירות ${i}</b>`, amount: i % 2 ? "" : 300 })),
    });
    expect(c.kupot.maccabi.receiptsForFull).toBe(2000);
    expect(c.creditRate).toBe(1);
    expect(c.services.length).toBe(8);
    expect(c.services.every((s) => !/[<>]/.test(s.label))).toBe(true);
    expect(new Set(c.services.map((s) => s.id)).size).toBe(8); // ids stay unique
    expect(c.services[1].amount).toBeNull();
    expect(c.services[0].amount).toBe(300);
  });

  test("an empty list of services is kept (no service counts against the basket)", () => {
    expect(sanitizeCalcConfig({ services: [] }).services).toEqual([]);
  });

  test("the pregnancy limit stays between 1 and 10; exempt kupot keep only real ones", () => {
    expect(sanitizeCalcConfig({ maxPregnancies: 0 }).maxPregnancies).toBe(1);
    expect(sanitizeCalcConfig({ maxPregnancies: 99 }).maxPregnancies).toBe(10);
    expect(sanitizeCalcConfig({ maxPregnancies: "3" }).maxPregnancies).toBe(3);
    const c = sanitizeCalcConfig({ services: [{ id: "x", label: "הבראה", amount: null, exemptKupot: ["leumit", "bogus", "leumit"] }, { id: "y", label: "דולה", amount: null }] });
    expect(c.services[0].exemptKupot).toEqual(["leumit"]);
    expect("exemptKupot" in c.services[1]).toBe(false);
  });
});

describe("summary for Michal", () => {
  test("the WhatsApp text carries the kupa, what was used and the numbers, and nothing personal", () => {
    const input: CalcInput = { kupa: "clalit", used: { doula: { used: true, amount: 600 } } };
    const r = calculate(cfg, input);
    const t = buildCalcSummary(cfg, input, r);
    expect(t).toContain("מילאתי את טופס ההרשמה");
    expect(t).toContain("כללית");
    expect(t).toContain("דולה");
    expect(t).toContain(shekel(1776)); // Clalit 2,376 - 600
    expect(t).toContain("משולמית לחזור");
  });

  test("a service that does not lower the basket in that kupa is left out of the text", () => {
    const input: CalcInput = { kupa: "leumit", used: { recovery: { used: true, amount: 900 } } };
    const t = buildCalcSummary(cfg, input, calculate(cfg, input));
    expect(t).not.toContain("הבראה");
  });

  test("whoever cannot redeem asks for the discount instead of announcing a form", () => {
    for (const input of [none("meuhedet"), { ...none("maccabi"), previousRedeemed: 4 }, { kupa: "clalit", used: { doula: { used: true, amount: 5000 } } } as CalcInput]) {
      const t = buildCalcSummary(cfg, input, calculate(cfg, input));
      expect(t).toContain("10%");
      expect(t).toContain("מחשבון סל הלידה");
      expect(t).not.toContain("מילאתי את טופס ההרשמה");
    }
  });

  test("a multiple pregnancy asks to work it out with Shulamit", () => {
    const input: CalcInput = { ...none("maccabi"), multiple: true };
    const t = buildCalcSummary(cfg, input, calculate(cfg, input));
    expect(t).toContain("מרובה עוברים");
    expect(t).toContain("משולמית");
  });

  test("shekel formats thousands", () => {
    expect(shekel(3150)).toBe("₪3,150");
    expect(BIRTH_BASKET_CALC_URL).toBe("https://sweetbabyphoto.shop/birth-basket-calculator");
  });
});

describe("2026-12-17: estimate, Shulamit's intake questions, Leumit prep course outside the basket", () => {
  test("the estimate note says the result is not 100% exact and that Shulamit sets the final numbers", () => {
    expect(ESTIMATE_NOTE).toContain("לא מדויקת ב-100%");
    expect(ESTIMATE_NOTE).toContain("שולמית");
    const input = none("clalit");
    expect(buildCalcSummary(cfg, input, calculate(cfg, input))).toContain("הערכה, לא 100%");
  });

  test("a Leumit prep course: about 400 sits outside the basket, only what is above it comes off the basket", () => {
    expect(outsideBasketAmount(cfg.services.find((s) => s.id === "prep_course")!, "leumit")).toBe(400);
    const lower = calculate(cfg, { kupa: "leumit", used: { prep_course: { used: true, amount: 400 } } });
    expect(lower.status === "ok" && lower.kind === "full" && lower.usedTotal === 0 && lower.remaining === 2360).toBe(true);
    const over = calculate(cfg, { kupa: "leumit", used: { prep_course: { used: true, amount: 900 } } });
    expect(over.status === "ok" && over.usedTotal === 500 && over.remaining === 1860).toBe(true);
    // the other kupot have no such allowance
    const clalit = calculate(cfg, { kupa: "clalit", used: { prep_course: { used: true, amount: 400 } } });
    expect(clalit.status === "ok" && clalit.usedTotal === 400).toBe(true);
    // a negative or missing amount never goes below zero
    const none400 = calculate(cfg, { kupa: "leumit", used: { prep_course: { used: true, amount: 100 } } });
    expect(none400.status === "ok" && none400.usedTotal === 0).toBe(true);
  });

  test("the allowance is a setting: a saved list from before keeps the default, an explicit empty one clears it", () => {
    // saved before the field existed (no outsideBasket at all): the default prep course gets its 400 back
    const old = sanitizeCalcConfig({ services: [{ id: "prep_course", label: "קורס הכנה", amount: null }, { id: "doula", label: "דולה", amount: null }] });
    expect(old.services[0].outsideBasket).toEqual({ leumit: 400 });
    expect("outsideBasket" in old.services[1]).toBe(false);
    // she cleared it in the admin: an empty object is kept as her choice
    const cleared = sanitizeCalcConfig({ services: [{ id: "prep_course", label: "קורס הכנה", amount: null, outsideBasket: {} }] });
    expect(cleared.services[0].outsideBasket).toEqual({});
    expect(calculate(cleared, { kupa: "leumit", used: { prep_course: { used: true, amount: 400 } } }).status === "ok").toBe(true);
    const c2 = calculate(cleared, { kupa: "leumit", used: { prep_course: { used: true, amount: 400 } } });
    expect(c2.status === "ok" && c2.usedTotal === 400).toBe(true);
    // her own numbers: other kupot, nonsense dropped
    const own = sanitizeCalcConfig({ services: [{ id: "x", label: "ייעוץ", amount: null, outsideBasket: { clalit: "250", maccabi: -5, bogus: 9 } }] });
    expect(own.services[0].outsideBasket).toEqual({ clalit: 250 });
  });

  test("the text to Michal carries what Shulamit asks first, only what was filled in", () => {
    const input: CalcInput = { ...none("clalit"), birthNumber: 5, city: "בית שמש", source: "קבוצת וואטסאפ של אמהות" };
    const t = buildCalcSummary(cfg, input, calculate(cfg, input));
    expect(t).toContain("זו לידה מספר 5 ומעלה");
    expect(t).toContain("שהסל עדיין קיים");
    expect(t).toContain("המגורים שלי: בית שמש");
    expect(t).toContain("הגעתי אלייך דרך: קבוצת וואטסאפ של אמהות");
    // nothing filled in -> none of those lines
    const plain = buildCalcSummary(cfg, none("clalit"), calculate(cfg, none("clalit")));
    expect(plain).not.toContain("המגורים שלי");
    expect(plain).not.toContain("הגעתי אלייך");
    expect(plain).not.toContain("זו לידה מספר");
    // also in the text of someone who cannot redeem
    const meu: CalcInput = { ...none("meuhedet"), source: "חברה" };
    expect(buildCalcSummary(cfg, meu, calculate(cfg, meu))).toContain("הגעתי אלייך דרך: חברה");
  });

  test("birth number labels and the 'are you sure you have a basket' check start at the fifth birth", () => {
    expect(birthNumberLabel(2)).toBe("2");
    expect(birthNumberLabel(5)).toBe("5 ומעלה");
    expect(birthNeedsBasketCheck(4)).toBe(false);
    expect(birthNeedsBasketCheck(5)).toBe(true);
    expect(birthNeedsBasketCheck(undefined)).toBe(false);
  });

  test("free text from the customer is one short clean line", () => {
    expect(cleanFreeText("  <b>בית   שמש</b> [x] ")).toBe("b בית שמש /b x");
    expect(cleanFreeText("א".repeat(200)).length).toBe(60);
    expect(cleanFreeText(5)).toBe("");
    const input: CalcInput = { ...none("clalit"), city: "<script>x</script>" };
    expect(buildCalcSummary(cfg, input, calculate(cfg, input))).not.toContain("<script>");
  });
});

describe("2026-12-17 (afternoon): Shulamit's answers", () => {
  test("Leumit: whoever already redeemed a course outside the basket has the whole new course taken off the basket", () => {
    const first = calculate(cfg, { kupa: "leumit", used: { prep_course: { used: true, amount: 400 } } });
    expect(first.status === "ok" && first.usedTotal === 0).toBe(true);
    const again = calculate(cfg, { kupa: "leumit", used: { prep_course: { used: true, amount: 400, outsideUsedBefore: true } } });
    expect(again.status === "ok" && again.usedTotal === 400 && again.remaining === 1960).toBe(true);
    // Clalit and Maccabi: the course always comes off the basket, the flag changes nothing
    const clalit = calculate(cfg, { kupa: "clalit", used: { prep_course: { used: true, amount: 400, outsideUsedBefore: true } } });
    expect(clalit.status === "ok" && clalit.usedTotal === 400).toBe(true);
  });

  test("the kupa refunds 75% of the receipt: the hint says it with her own example (a receipt of 800 gives 600)", () => {
    expect(REFUND_FROM_RECEIPT_HINT).toContain("75%");
    expect(REFUND_FROM_RECEIPT_HINT).toContain(shekel(800));
    expect(REFUND_FROM_RECEIPT_HINT).toContain(shekel(600));
  });

  test("the usual consultation places are the ones she listed, with the group exception and no commitment", () => {
    expect(CONSULTATION_PLACES).toEqual(["ירושלים", "בני ברק", "מודיעין עילית", "אלעד", "בית שמש", "רכסים", "עפולה", "ביתר"]);
    expect(CONSULTATION_PLACES_NOTE).toContain("ירושלים");
    expect(CONSULTATION_PLACES_NOTE).toContain("וביתר");
    expect(CONSULTATION_PLACES_NOTE).toContain("בלי התחייבות");
  });

  test("the highest supplementary insurance of each kupa, and what goes into the text to Michal", () => {
    expect(TOP_INSURANCE).toEqual({ maccabi: "מכבי שלי", clalit: "כללית פלטינום", leumit: "לאומית זהב" });
    expect(topInsuranceLabel("clalit")).toBe("כללית פלטינום");
    expect(topInsuranceLabel("meuhedet")).toBe("");
    expect(topInsuranceLabel(null)).toBe("");
    const top: CalcInput = { ...none("leumit"), insurance: "top" };
    expect(buildCalcSummary(cfg, top, calculate(cfg, top))).toContain("הביטוח המשלים שלי: לאומית זהב");
    const other: CalcInput = { ...none("maccabi"), insurance: "other" };
    expect(buildCalcSummary(cfg, other, calculate(cfg, other))).toContain("הביטוח המשלים שלי: אחר");
    // not asked -> no line; Meuhedet has no tier here
    expect(buildCalcSummary(cfg, none("clalit"), calculate(cfg, none("clalit")))).not.toContain("הביטוח המשלים");
    const meu: CalcInput = { ...none("meuhedet"), insurance: "top" };
    expect(buildCalcSummary(cfg, meu, calculate(cfg, meu))).not.toContain("הביטוח המשלים");
  });
});
