import { describe, expect, test } from "bun:test";
import {
  BIRTH_BASKET_CALC_URL,
  DEFAULT_CALC_CONFIG,
  buildCalcSummary,
  calculate,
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
  test("a full basket matches the prospectus: 2,350 basket, receipts 3,150, refund 2,350, difference 800", () => {
    for (const kupa of ["maccabi", "clalit", "leumit"] as const) {
      const r = calculate(cfg, none(kupa));
      expect(r.status).toBe("ok");
      if (r.status !== "ok") continue;
      expect(r.kind).toBe("full");
      expect(r.remaining).toBe(2350);
      expect(r.receipts).toBe(3150);
      expect(r.kupaRefund).toBe(2350);
      expect(r.difference).toBe(800);
      expect(r.credit).toBe(1175); // half of the amount redeemed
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
    expect(r.remaining).toBe(1500);
    expect(r.receipts).toBe(Math.round((1500 * 3150) / 2350)); // 2011
    expect(r.kupaRefund).toBe(1500);
    expect(r.difference).toBe(r.receipts - 1500);
    expect(r.credit).toBe(750);
    expect(r.free).toBe(false);
    expect(r.toPay).toBe(1300 - 750);
  });

  test("an unchecked service counts for nothing even when an amount was typed", () => {
    const r = calculate(cfg, { kupa: "maccabi", used: { doula: { used: false, amount: 900 } } });
    expect(r.status === "ok" && r.kind === "full").toBe(true);
  });

  test("less than the minimum left = not eligible, offered the discount (the minimum is Shulamit's number)", () => {
    const r = calculate(cfg, { kupa: "leumit", used: { doula: { used: true, amount: 1500 } } });
    expect(r.status).toBe("not_eligible");
    if (r.status === "not_eligible" && r.reason === "too_little") {
      expect(r.remaining).toBe(850);
      expect(r.minPartial).toBe(1000);
      expect(r.discountPercent).toBe(10);
    } else {
      throw new Error("expected too_little");
    }
    // exactly the minimum is enough
    const edge = calculate(cfg, { kupa: "leumit", used: { doula: { used: true, amount: 1350 } } });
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
    expect(r.status === "ok" && r.remaining === 1850).toBe(true);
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
    expect(r.status === "ok" && r.free === false && r.toPay === 1300 - 1175).toBe(true);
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
    expect(k.status === "ok" && k.receipts === 3150).toBe(true);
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
    expect(l.status === "ok" && l.kind === "full" && l.usedTotal === 0 && l.remaining === 2350).toBe(true);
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
    expect(t).toContain(shekel(1750));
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
