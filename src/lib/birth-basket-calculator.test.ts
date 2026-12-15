import { describe, expect, test } from "bun:test";
import {
  BIRTH_BASKET_CALC_URL,
  DEFAULT_CALC_CONFIG,
  buildCalcSummary,
  calculate,
  sanitizeCalcConfig,
  shekel,
  type CalcInput,
} from "./birth-basket-calculator";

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

  test("less than the minimum left = too little (the minimum is Shulamit's number)", () => {
    const r = calculate(cfg, { kupa: "leumit", used: { doula: { used: true, amount: 1500 } } });
    expect(r.status).toBe("too_little");
    if (r.status === "too_little") {
      expect(r.remaining).toBe(850);
      expect(r.minPartial).toBe(1000);
    }
    // exactly the minimum is enough
    const edge = calculate(cfg, { kupa: "leumit", used: { doula: { used: true, amount: 1350 } } });
    expect(edge.status).toBe("ok");
  });

  test("an amount above the basket is capped at the basket, a negative one counts as zero", () => {
    const over = calculate(cfg, { kupa: "clalit", used: { doula: { used: true, amount: 99999 } } });
    expect(over.status).toBe("too_little");
    if (over.status === "too_little") expect(over.remaining).toBe(0);
    const neg = calculate(cfg, { kupa: "clalit", used: { doula: { used: true, amount: -400 } } });
    expect(neg.status === "ok" && neg.kind === "full").toBe(true);
  });

  test("a fixed-amount service needs no typing", () => {
    const c = sanitizeCalcConfig({ ...cfg, services: [{ id: "doula", label: "דולה", amount: 500 }] });
    const r = calculate(c, { kupa: "clalit", used: { doula: { used: true } } });
    expect(r.status === "ok" && r.remaining === 1850).toBe(true);
  });

  test("Meuhedet does not refund a sleep consultation; no kupa chosen asks for one", () => {
    expect(calculate(cfg, none("meuhedet"))).toEqual({ status: "meuhedet", discountPercent: 10 });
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

describe("sanitizeCalcConfig", () => {
  test("garbage falls back to the defaults", () => {
    expect(sanitizeCalcConfig(null)).toEqual(cfg);
    expect(sanitizeCalcConfig("x")).toEqual(cfg);
    expect(sanitizeCalcConfig({ minPartial: "abc", creditRate: "x", kupot: 5 })).toEqual(cfg);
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

  test("shekel formats thousands", () => {
    expect(shekel(3150)).toBe("₪3,150");
    expect(BIRTH_BASKET_CALC_URL).toBe("https://sweetbabyphoto.shop/birth-basket-calculator");
  });
});
