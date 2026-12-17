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
// CONFIRMED BY SHULAMIT (her mails of 2026-12-17, 13:38 and 13:50 Israel):
//  - the numbers of the day per kupa (see DEFAULT_CALC_CONFIG), Meuhedet she does not handle;
//  - a service that already used the basket lowers it by what the kupa refunded for it (a doula leaves almost nothing);
//  - the receipts are always the basket plus a third, because the kupa refunds 75% of what is written on the receipt, also for a partial basket
//    (so receipts for a partial redemption scale in the same ratio as the full one: receiptsForFull / basket);
//  - the customer writes what the kupa refunded; if she has no refund yet it is 75% of the receipt;
//  - Clalit and Maccabi: a prep course comes out of the basket; Leumit: the first one sits outside the basket (about 400), a second one,
//    after a course was already redeemed outside the basket in the past, comes only out of the basket;
//  - she consults face to face, usually in a fixed list of places (CONSULTATION_PLACES).
// STILL ASSUMED (not asked): the credit is the rate times the amount redeemed (Shulamit's own "credit" figures 1,190 / 1,180 / 1,175 are
// the same, rounded). The page says the result is an estimate and that the exact numbers are set with Shulamit.
//
// 2026-12-17 (owner: "התשובה היא לא ב-100%" + Shulamit's own list of what she asks a customer):
//  - the result is shown as an estimate, NOT 100% exact (ESTIMATE_NOTE), on the page and in the WhatsApp text;
//  - the page also collects what Shulamit asks first: which birth this is, where she lives, who sent her (CalcInput.birthNumber / city /
//    source; all optional, all go into the WhatsApp text to Michal);
//  - Leumit: a prep course outside the basket costs about 400 and sits outside the basket; only what is above that comes off the basket
//    (PriorService.outsideBasket, Shulamit's words, waiting for her confirmation).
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
export type PriorService = {
  id: string;
  label: string;
  amount: number | null;
  exemptKupot?: KupaId[];
  /** Per kupa: the first part (in shekels) of this service that sits OUTSIDE the basket; only what is above it comes off the basket. */
  outsideBasket?: Partial<Record<KupaId, number>>;
};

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
    // Shulamit, 2026-12-17 13:38 ("כללית היום", etc.). Her own figures: Clalit 2,376 / 3,175 (difference she wrote: 800), Leumit 2,360 / 3,150
    // (790), Maccabi 2,350 / 3,150 (800). They change during the year (Jan 2026 and Jul 2026 files differed), so check again before the new year.
    maccabi: { basket: 2350, receiptsForFull: 3150 },
    clalit: { basket: 2376, receiptsForFull: 3175 },
    leumit: { basket: 2360, receiptsForFull: 3150 },
  },
  minPartial: 1000,
  services: [
    { id: "doula", label: "דולה", amount: null },
    // Shulamit (2026-12-17): in Leumit a prep course outside the basket is about 400; what is paid above that usually comes off the basket.
    // Clalit and Maccabi: the course comes out of the basket. In Leumit, whoever already redeemed a course outside the basket in the past has the
    // whole new course taken off the basket (CalcInput.used[id].outsideUsedBefore).
    { id: "prep_course", label: "קורס הכנה ללידה פרטי", amount: null, outsideBasket: { leumit: 400 } },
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
      // A list saved before this field existed has no `outsideBasket` at all: a default service of the same id then takes the default.
      // An object that is there, even an empty one, is what she chose (so she can clear it).
      const ownOutside = s?.outsideBasket && typeof s.outsideBasket === "object";
      const outsideSource = ownOutside ? s.outsideBasket : d.services.find((x) => x.id === id)?.outsideBasket;
      const outside: Partial<Record<KupaId, number>> = {};
      for (const k of KUPA_IDS) {
        const n = money(outsideSource?.[k], 0);
        if (n > 0) outside[k] = n;
      }
      services.push({
        id,
        label,
        amount,
        ...(exempt.length ? { exemptKupot: exempt } : {}),
        ...(ownOutside || Object.keys(outside).length ? { outsideBasket: outside } : {}),
      });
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
  used: Record<string, { used: boolean; amount?: number | string; /** She already redeemed this service outside the basket in the past (Leumit course): no allowance now. */ outsideUsedBefore?: boolean }>;
  /** In how many EARLIER pregnancies she already redeemed the pregnancy-and-birth package of her kupa (0 = none, or not sure). */
  previousRedeemed?: number;
  /** A multiple pregnancy (twins or more): the kupot double the basket, so this one is worked out personally. */
  multiple?: boolean;
  /** What Shulamit asks every customer first (all optional, only sent to Michal in the WhatsApp text): which birth this is (5 = five or more)... */
  birthNumber?: number;
  /** ...where she lives (the consultation is face to face, so a far-away customer is not always a fit)... */
  city?: string;
  /** ...and who sent her (it tells which advertising works). */
  source?: string;
  /** The supplementary insurance in her kupa: the highest tier (Maccabi Sheli / Leumit Gold / Clalit Platinum, TOP_INSURANCE) or another one. */
  insurance?: "top" | "other";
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
export function priorAmount(
  service: PriorService,
  entry: CalcInput["used"][string] | undefined,
  basket: number,
  kupa?: KupaChoice | null,
): number {
  if (!entry?.used) return 0;
  const a = service.amount ?? money(entry.amount, 0);
  // the part of the service that sits outside the basket in this kupa does not lower it
  const outside = kupa && !entry.outsideUsedBefore ? (service.outsideBasket?.[kupa as KupaId] ?? 0) : 0;
  return Math.min(basket, Math.max(0, a - outside));
}

/** The part (in shekels) of this service that sits outside the basket in this kupa (0 = none). */
export function outsideBasketAmount(service: PriorService, kupa: KupaChoice | null): number {
  return kupa ? (service.outsideBasket?.[kupa as KupaId] ?? 0) : 0;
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
      (sum, s) => sum + (countsAgainstBasket(s, input.kupa) ? priorAmount(s, input.used[s.id], k.basket, input.kupa) : 0),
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

/** Said next to every result (owner, 2026-12-17): the numbers are an estimate, not 100% exact. */
export const ESTIMATE_NOTE = "זו הערכה בלבד ולא מדויקת ב-100%. את המספרים הסופיים קובעת שולמית מול הקופה.";

/** The kupa refunds 75% of what is written on the receipt (Shulamit, 2026-12-17: "קבלה של 800, תקבל מזה 600"). */
export const RECEIPT_REFUND_RATE = 0.75;
export const REFUND_FROM_RECEIPT_HINT = `אם עוד לא קיבלת החזר, הקופה מחזירה ${Math.round(RECEIPT_REFUND_RATE * 100)}% מהסכום שרשום בקבלה (למשל על קבלה של ${shekel(800)} מחזירים ${shekel(800 * RECEIPT_REFUND_RATE)}).`;

/** Where Shulamit usually consults (face to face; she writes: "if a group forms, more places are possible, without commitment"). */
export const CONSULTATION_PLACES = ["ירושלים", "בני ברק", "מודיעין עילית", "אלעד", "בית שמש", "רכסים", "עפולה", "ביתר"];
export const CONSULTATION_PLACES_NOTE = `הייעוץ אצל שולמית הוא פרונטלי, לא בטלפון. המקומות הרגילים שלה: ${CONSULTATION_PLACES.slice(0, -1).join(", ")} ו${CONSULTATION_PLACES[CONSULTATION_PLACES.length - 1]}. אם מתגבשת קבוצה אפשר גם במקומות אחרים, בלי התחייבות.`;

/** The highest supplementary insurance of each kupa (Shulamit's table column "ביטוח הכי גבוה"). */
export const TOP_INSURANCE: Record<KupaId, string> = { maccabi: "מכבי שלי", clalit: "כללית פלטינום", leumit: "לאומית זהב" };
export const topInsuranceLabel = (kupa: KupaChoice | null | undefined): string => (kupa && kupa in TOP_INSURANCE ? TOP_INSURANCE[kupa as KupaId] : "");

/** The births a customer can pick (5 = five or more). */
export const BIRTH_NUMBERS = [1, 2, 3, 4, 5];
export const birthNumberLabel = (n: number): string => (n >= BIRTH_NUMBERS[BIRTH_NUMBERS.length - 1] ? "5 ומעלה" : String(n));
/** Shulamit asks a mother of a fifth birth or more whether she is sure she still has a basket. */
export const birthNeedsBasketCheck = (n: number | undefined): boolean => Number(n) >= 5;

/** Free text typed by the customer: one line, no markup, short. */
export const cleanFreeText = (v: unknown, max = 60): string =>
  typeof v === "string" ? v.replace(/[<>{}\[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

/** The lines of the WhatsApp text that carry what Shulamit asks first (only what the customer filled in). */
function intakeLines(input: CalcInput): string[] {
  const out: string[] = [];
  if (input.insurance === "top" && topInsuranceLabel(input.kupa)) out.push(`הביטוח המשלים שלי: ${topInsuranceLabel(input.kupa)}`);
  else if (input.insurance === "other" && topInsuranceLabel(input.kupa)) out.push("הביטוח המשלים שלי: אחר (לא הגבוה ביותר)");
  const n = Math.floor(Number(input.birthNumber) || 0);
  if (n >= 1) out.push(`זו לידה מספר ${birthNumberLabel(n)}${birthNeedsBasketCheck(n) ? " (אשמח שתבדקו שהסל עדיין קיים)" : ""}`);
  const city = cleanFreeText(input.city);
  if (city) out.push(`המגורים שלי: ${city}`);
  const source = cleanFreeText(input.source);
  if (source) out.push(`הגעתי אלייך דרך: ${source}`);
  return out;
}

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
      ...intakeLines(input),
      `${why}, ולכן אי אפשר לממש את הסל.`,
      result.discountPercent > 0 ? `אשמח לקבל את ${result.discountPercent}% ההנחה מהמחירון 🙏` : "אשמח שתעזרי לי לבחור חבילה 🙏",
    ]
      .filter(Boolean)
      .join("\n");
  }

  const lines = ["היי מיכל, מילאתי את טופס ההרשמה לסל לידה 💗", kupaLabel ? `הקופה: ${kupaLabel}` : "", ...intakeLines(input)];
  const basket = input.kupa && input.kupa !== "meuhedet" && input.kupa !== "unknown" ? config.kupot[input.kupa].basket : MAX_MONEY;
  for (const s of config.services) {
    const e = input.used[s.id];
    if (!e?.used || !countsAgainstBasket(s, input.kupa)) continue;
    const a = priorAmount(s, e, basket, input.kupa);
    lines.push(`מימשתי ${s.label}${a ? ` (${shekel(a)} מהסל)` : ""}`);
  }
  const prev = Math.max(0, Math.floor(Number(input.previousRedeemed) || 0));
  if (prev > 0) lines.push(`מימשתי את חבילת הריון ולידה ב-${prev} הריונות קודמים`);
  if (result.status === "multiple") {
    lines.push("זה הריון מרובה עוברים, אז הסל גדול יותר. אשמח שנחשב ביחד עם שולמית.");
  } else if (result.status === "ok") {
    lines.push(
      `לפי המחשבון (הערכה, לא 100%): נשאר בסל ${shekel(result.remaining)}, קבלות ${shekel(result.receipts)}, החזר מהקופה ${shekel(result.kupaRefund)}, הפרש ${shekel(result.difference)}.`,
    );
  }
  lines.push("אשמח שתבקשי משולמית לחזור אליי 🙏");
  return lines.filter(Boolean).join("\n");
}
