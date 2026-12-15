// Birth-basket redemption calculator (owner request 2026-12-15): "תבנה מחשבון ותשאיר מספרים שלי ושולמית".
//
// A customer says which kupat holim she is in, how many earlier pregnancies she already redeemed the pregnancy-and-birth package in, and
// whether part of this basket (סל לידה) was already used (a doula, a childbirth-preparation course, recovery nights, ...). The calculator
// tells her how much is left in the basket, how much it can be redeemed for at the sleep consultant (Shulamit Ben Naim), on how many
// receipts she pays, what the kupa refunds, the difference Shulamit returns by transfer, and the photo credit Michal gives (half of the
// amount redeemed). A customer who cannot redeem (Meuhedet, a basket already used up, all pregnancies of the package already redeemed)
// is offered a discount on Michal's regular price list instead (owner, 2026-12-15 12:10).
//
// Every number is a SETTING, not code: Shulamit's numbers (basket per kupa, receipts for a full redemption, the minimum for a partial
// one, which services count, how many pregnancies the package covers) and Michal's numbers (the credit rate, the package price,
// "full basket = free session", the discount). The defaults come from the prospectus the owner sends ("פרוספקט מימוש סל לידה", saved in
// .claude/skills/birth-basket/): 2,350 basket, receipts on 3,150, 2,350 refund, 800 difference, a partial basket from 1,000, a credit of
// half the amount redeemed.
//
// What the kupot publish (researched 2026-12-15, details in AGENTS.md):
//  - Maccabi Sheli (OFFICIAL page): one cap per pregnancy (2,358.97; twins 4,717.95) that the doula, a private prep course, recovery
//    nights (births 1-3) and the personal counselling after birth ALL draw from; up to 4 pregnancies (total 9,435.90).
//  - Leumit Gold (official page): recovery nights for a mother are NOT charged to the pregnancy package (so they do not lower the basket).
//  - Clalit Platinum, Leumit Gold, Meuhedet Shia: secondary sources only (comparison sites): the same shape, 75%, up to 4 pregnancies.
//
// The ASSUMPTIONS that are not in the prospectus (and are waiting for Shulamit's answers, see the questions in AGENTS.md):
//  - a service that already used the basket lowers it by the amount the kupa refunded for it (the customer types it, or a fixed amount
//    is set); backed by Maccabi's official page, not yet by Clalit's or Leumit's own pages;
//  - receipts for a partial redemption scale in the same ratio as the full one (receiptsForFull / basket);
//  - the credit is the rate times the amount redeemed.
// The page therefore says the result is an estimate and that the exact numbers are set with Shulamit.
//
// Pure module (no I/O): the page, the admin editor and the tests share it.

export type KupaId = "maccabi" | "clalit" | "leumit";
export type KupaChoice = KupaId | "meuhedet" | "unknown";

const KUPA_IDS: KupaId[] = ["maccabi", "clalit", "leumit"];

export const KUPOT: Array<{ id: KupaChoice; label: string }> = [
  { id: "maccabi", label: "מכבי" },
  { id: "clalit", label: "כללית" },
  { id: "leumit", label: "לאומית" },
  { id: "meuhedet", label: "מאוחדת" },
  { id: "unknown", label: "לא יודעת" },
];

/** Shulamit's numbers for one kupa. */
export type KupaNumbers = {
  /** The height of the basket (what the kupa can refund in total). */
  basket: number;
  /** The receipts needed to redeem the whole basket (the customer pays this much). */
  receiptsForFull: number;
};

/**
 * A service that may already have used part of the basket. amount = a fixed amount, null = the customer types the amount the kupa
 * refunded. exemptKupot = kupot whose refund for this service does NOT come out of the basket (it has its own entitlement there).
 */
export type PriorService = { id: string; label: string; amount: number | null; exemptKupot?: KupaId[] };

export type CalcConfig = {
  // Shulamit's numbers
  kupot: Record<KupaId, KupaNumbers>;
  /** The least that must be left in the basket to redeem it (partial redemption). */
  minPartial: number;
  services: PriorService[];
  /** The package covers this many pregnancies; whoever redeemed it in that many earlier pregnancies has nothing left. */
  maxPregnancies: number;
  // Michal's numbers
  /** The part of the redeemed amount that comes back as a photo credit (0.5 = half). */
  creditRate: number;
  /** The package the credit is measured against (the pampering package). */
  packagePrice: number;
  /** A full basket (nothing used before) = the photo session is free (Michal tops up the credit to the package price). */
  fullBasketFree: boolean;
  /** Offered to whoever cannot redeem (Meuhedet, a basket already used up, all pregnancies redeemed): a discount on the price list. */
  noBasketDiscountPercent: number;
};

export const CALC_SETTING_KEY = "birth_basket_calc";

export const DEFAULT_CALC_CONFIG: CalcConfig = {
  kupot: {
    maccabi: { basket: 2350, receiptsForFull: 3150 },
    clalit: { basket: 2350, receiptsForFull: 3150 },
    leumit: { basket: 2350, receiptsForFull: 3150 },
  },
  minPartial: 1000,
  services: [
    { id: "doula", label: "דולה", amount: null },
    { id: "prep_course", label: "קורס הכנה ללידה פרטי", amount: null },
    // Maccabi: recovery nights (births 1-3) come out of the package cap. Leumit's own page: not charged to the package.
    { id: "recovery", label: "הבראה אחרי לידה (חופשה, מלונית)", amount: null, exemptKupot: ["leumit"] },
    { id: "other_counsel", label: "ייעוץ אחר אחרי לידה (שינה, אחות, תזונה)", amount: null },
  ],
  maxPregnancies: 4,
  creditRate: 0.5,
  packagePrice: 1300,
  fullBasketFree: true,
  noBasketDiscountPercent: 10,
};

const MAX_MONEY = 50000;

const money = (v: unknown, fallback: number): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_MONEY, Math.max(0, Math.round(n)));
};

const cleanText = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/[<>{}\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Turns anything saved (or typed) into a safe config; whatever is missing or wrong falls back to the default. */
export function sanitizeCalcConfig(raw: unknown): CalcConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const d = DEFAULT_CALC_CONFIG;
  const kupot = {} as Record<KupaId, KupaNumbers>;
  for (const id of KUPA_IDS) {
    const k = r.kupot?.[id] ?? {};
    const basket = money(k.basket, d.kupot[id].basket) || d.kupot[id].basket;
    // receipts can never be below the basket itself (the kupa refunds the basket out of the receipts)
    const receiptsForFull = Math.max(basket, money(k.receiptsForFull, d.kupot[id].receiptsForFull));
    kupot[id] = { basket, receiptsForFull };
  }

  let services: PriorService[] = d.services;
  if (Array.isArray(r.services)) {
    const seen = new Set<string>();
    services = [];
    for (const s of r.services.slice(0, 8)) {
      const label = cleanText(s?.label, 40);
      if (!label) continue;
      let id = cleanText(s?.id, 30).replace(/[^\w-]/g, "") || `s${services.length + 1}`;
      while (seen.has(id)) id = `${id}x`;
      seen.add(id);
      const amount = s?.amount === null || s?.amount === undefined || s?.amount === "" ? null : money(s.amount, 0);
      const exempt: KupaId[] = Array.isArray(s?.exemptKupot) ? KUPA_IDS.filter((k) => s.exemptKupot.includes(k)) : [];
      services.push({ id, label, amount, ...(exempt.length ? { exemptKupot: exempt } : {}) });
    }
  }

  const rate = typeof r.creditRate === "number" ? r.creditRate : Number(r.creditRate);
  const maxRaw = r.maxPregnancies;
  const maxNum = maxRaw === null || maxRaw === undefined || maxRaw === "" ? NaN : Number(maxRaw);
  return {
    kupot,
    minPartial: money(r.minPartial, d.minPartial),
    services,
    maxPregnancies: Number.isFinite(maxNum) ? Math.min(10, Math.max(1, Math.round(maxNum))) : d.maxPregnancies,
    creditRate: Number.isFinite(rate) ? Math.min(1, Math.max(0, rate)) : d.creditRate,
    packagePrice: money(r.packagePrice, d.packagePrice),
    fullBasketFree: typeof r.fullBasketFree === "boolean" ? r.fullBasketFree : d.fullBasketFree,
    // the old name of this setting (meuhedetDiscountPercent, 2026-12-15 morning) is still read
    noBasketDiscountPercent: Math.min(100, money(r.noBasketDiscountPercent ?? r.meuhedetDiscountPercent, d.noBasketDiscountPercent)),
  };
}

export type CalcInput = {
  kupa: KupaChoice | null;
  /** Per service id: did she use it, and (for a service without a fixed amount) the amount the kupa refunded. */
  used: Record<string, { used: boolean; amount?: number | string }>;
  /** In how many EARLIER pregnancies she already redeemed the pregnancy-and-birth package of her kupa (0 = none, or not sure). */
  previousRedeemed?: number;
  /** A multiple pregnancy (twins or more): the kupot double the basket, so this one is worked out personally. */
  multiple?: boolean;
};

export type CalcResult =
  | { status: "need_kupa" }
  | { status: "unknown_kupa" }
  | { status: "multiple" }
  | { status: "not_eligible"; reason: "meuhedet"; discountPercent: number }
  | { status: "not_eligible"; reason: "pregnancies"; discountPercent: number; maxPregnancies: number }
  | {
      status: "not_eligible";
      reason: "too_little";
      discountPercent: number;
      basket: number;
      usedTotal: number;
      remaining: number;
      minPartial: number;
    }
  | {
      status: "ok";
      kind: "full" | "partial";
      basket: number;
      usedTotal: number;
      /** What is left in the basket and is redeemed. */
      remaining: number;
      /** What she pays on the receipts. */
      receipts: number;
      /** What the kupa refunds (= the amount redeemed). */
      kupaRefund: number;
      /** receipts - kupaRefund: returned by transfer. */
      difference: number;
      /** Michal's photo credit (the credit rate times the amount redeemed). */
      credit: number;
      packagePrice: number;
      /** The photo session is free (a full basket and the setting is on). */
      free: boolean;
      /** What is still to pay for the package after the credit (0 when it is free or the credit covers it). */
      toPay: number;
    };

/** The amount of one service that is taken off the basket. */
export function priorAmount(service: PriorService, entry: CalcInput["used"][string] | undefined, basket: number): number {
  if (!entry?.used) return 0;
  const a = service.amount ?? money(entry.amount, 0);
  return Math.min(basket, Math.max(0, a));
}

/** Does the refund of this service come out of the basket in this kupa? (false = the kupa has a separate entitlement for it.) */
export function countsAgainstBasket(service: PriorService, kupa: KupaChoice | null): boolean {
  return !(kupa && service.exemptKupot?.includes(kupa as KupaId));
}

export function calculate(config: CalcConfig, input: CalcInput): CalcResult {
  if (!input.kupa) return { status: "need_kupa" };
  const discountPercent = config.noBasketDiscountPercent;
  if (input.kupa === "meuhedet") return { status: "not_eligible", reason: "meuhedet", discountPercent };
  if (input.kupa === "unknown") return { status: "unknown_kupa" };

  const previous = Math.max(0, Math.floor(Number(input.previousRedeemed) || 0));
  if (previous >= config.maxPregnancies) {
    return { status: "not_eligible", reason: "pregnancies", discountPercent, maxPregnancies: config.maxPregnancies };
  }
  if (input.multiple) return { status: "multiple" };

  const k = config.kupot[input.kupa];
  const usedTotal = Math.min(
    k.basket,
    config.services.reduce(
      (sum, s) => sum + (countsAgainstBasket(s, input.kupa) ? priorAmount(s, input.used[s.id], k.basket) : 0),
      0,
    ),
  );
  const remaining = Math.max(0, k.basket - usedTotal);
  if (remaining < config.minPartial) {
    return { status: "not_eligible", reason: "too_little", discountPercent, basket: k.basket, usedTotal, remaining, minPartial: config.minPartial };
  }

  const kind: "full" | "partial" = usedTotal <= 0 ? "full" : "partial";
  const receipts = Math.round((remaining * k.receiptsForFull) / k.basket);
  const credit = Math.round(remaining * config.creditRate);
  const free = kind === "full" && config.fullBasketFree;
  const toPay = free ? 0 : Math.max(0, config.packagePrice - credit);
  return {
    status: "ok",
    kind,
    basket: k.basket,
    usedTotal,
    remaining,
    receipts,
    kupaRefund: remaining,
    difference: receipts - remaining,
    credit,
    packagePrice: config.packagePrice,
    free,
    toPay,
  };
}

export const shekel = (n: number): string => `₪${Math.round(n).toLocaleString("en-US")}`;

/** "1,300₪" -> 1300 (the price lists keep their prices as text). */
export const priceNumber = (label: string): number => Number(String(label).replace(/[^\d]/g, "")) || 0;

/** A price after a percent discount, in whole shekels. */
export const discountedPrice = (price: number, percent: number): number =>
  Math.round(price * (1 - Math.min(100, Math.max(0, percent)) / 100));

export const BIRTH_BASKET_CALC_URL = "https://sweetbabyphoto.shop/birth-basket-calculator";

/** The message a customer sends to Michal on WhatsApp with her result (so Michal gets the numbers without a form). */
export function buildCalcSummary(config: CalcConfig, input: CalcInput, result: CalcResult): string {
  const kupaLabel = KUPOT.find((k) => k.id === input.kupa)?.label ?? "";

  if (result.status === "not_eligible") {
    const why =
      result.reason === "meuhedet"
        ? "אני במאוחדת"
        : result.reason === "pregnancies"
          ? "כבר מימשתי את חבילת הריון ולידה של הקופה"
          : result.remaining > 0
            ? `נשאר לי בסל ${shekel(result.remaining)}`
            : "הסל שלי כבר מומש";
    return [
      "היי מיכל, ניסיתי את מחשבון סל הלידה 💗",
      kupaLabel ? `הקופה: ${kupaLabel}` : "",
      `${why}, ולכן אי אפשר לממש את הסל.`,
      result.discountPercent > 0 ? `אשמח לקבל את ${result.discountPercent}% ההנחה מהמחירון 🙏` : "אשמח שתעזרי לי לבחור חבילה 🙏",
    ]
      .filter(Boolean)
      .join("\n");
  }

  const lines = ["היי מיכל, מילאתי את טופס ההרשמה לסל לידה 💗", kupaLabel ? `הקופה: ${kupaLabel}` : ""];
  const basket = input.kupa && input.kupa !== "meuhedet" && input.kupa !== "unknown" ? config.kupot[input.kupa].basket : MAX_MONEY;
  for (const s of config.services) {
    const e = input.used[s.id];
    if (!e?.used || !countsAgainstBasket(s, input.kupa)) continue;
    const a = priorAmount(s, e, basket);
    lines.push(`מימשתי ${s.label}${a ? ` (${shekel(a)} מהסל)` : ""}`);
  }
  const prev = Math.max(0, Math.floor(Number(input.previousRedeemed) || 0));
  if (prev > 0) lines.push(`מימשתי את חבילת הריון ולידה ב-${prev} הריונות קודמים`);
  if (result.status === "multiple") {
    lines.push("זה הריון מרובה עוברים, אז הסל גדול יותר. אשמח שנחשב ביחד עם שולמית.");
  } else if (result.status === "ok") {
    lines.push(
      `לפי המחשבון: נשאר בסל ${shekel(result.remaining)}, קבלות ${shekel(result.receipts)}, החזר מהקופה ${shekel(result.kupaRefund)}, הפרש ${shekel(result.difference)}.`,
    );
  }
  lines.push("אשמח שתבקשי משולמית לחזור אליי 🙏");
  return lines.filter(Boolean).join("\n");
}
