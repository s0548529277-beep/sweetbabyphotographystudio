import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Calculator, Loader2, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { AdminCard, AdminPageHeader } from "@/components/admin/AdminUI";
import {
  getBirthBasketCalcState,
  resetBirthBasketCalc,
  saveBirthBasketCalc,
} from "@/lib/birth-basket-calculator.functions";
import {
  BIRTH_BASKET_CALC_URL,
  KUPOT,
  calculate,
  sanitizeCalcConfig,
  shekel,
  type CalcConfig,
  type KupaId,
} from "@/lib/birth-basket-calculator";
import { heError } from "@/lib/he-errors";

// מחשבון סל לידה — the numbers of the public calculator (/birth-basket-calculator). Two groups:
//  - "המספרים של שולמית": the basket per kupa, the receipts for a full redemption, the minimum for a partial one, and the services
//    that may already have used part of the basket (a doula, a prep course ...).
//  - "המספרים שלי": the photo credit rate, the package price, and whether a full basket makes the session free.
// Saving needs no deploy: the public page reads the numbers on every visit.

export const Route = createFileRoute("/_authenticated/admin/birth-basket-calc")({
  component: BirthBasketCalcAdmin,
});

const KUPA_IDS: KupaId[] = ["maccabi", "clalit", "leumit"];

function NumberField({
  label,
  hint,
  value,
  onChange,
  suffix = "₪",
  step = 1,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (n: number) => void;
  suffix?: string;
  step?: number;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-primary">{label}</span>
      <span className="flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step={step}
          value={Number.isFinite(value) ? value : 0}
          onChange={(e) => onChange(Number(e.target.value))}
          dir="ltr"
          className="h-11 w-full max-w-[10rem] rounded-xl border border-primary/15 bg-background px-3 text-base"
        />
        <span className="text-sm text-muted-foreground">{suffix}</span>
      </span>
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

function BirthBasketCalcAdmin() {
  const load = useServerFn(getBirthBasketCalcState);
  const save = useServerFn(saveBirthBasketCalc);
  const reset = useServerFn(resetBirthBasketCalc);
  const { data, isLoading, refetch } = useQuery({ queryKey: ["birth-basket-calc-admin"], queryFn: () => load() });
  const [cfg, setCfg] = useState<CalcConfig | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data && !dirty) setCfg(data.config);
  }, [data, dirty]);

  const update = (fn: (c: CalcConfig) => CalcConfig) => {
    setCfg((c) => (c ? fn(c) : c));
    setDirty(true);
  };

  // live check: a full basket and a basket with a 600 service, with the numbers as typed (sanitised the same way the server does)
  const preview = useMemo(() => {
    if (!cfg) return null;
    const clean = sanitizeCalcConfig(cfg);
    const full = calculate(clean, { kupa: "clalit", used: {} });
    const firstSvc = clean.services[0];
    const partial = firstSvc
      ? calculate(clean, { kupa: "clalit", used: { [firstSvc.id]: { used: true, amount: firstSvc.amount ?? 600 } } })
      : null;
    return { full, partial, firstSvc };
  }, [cfg]);

  const onSave = async () => {
    if (!cfg) return;
    setSaving(true);
    try {
      const res = await save({ data: { config: cfg } });
      setCfg(res.config);
      setDirty(false);
      await refetch();
      toast.success("המספרים נשמרו — המחשבון באתר כבר משתמש בהם");
    } catch (e: any) {
      toast.error(heError(e, "השמירה נכשלה"));
    } finally {
      setSaving(false);
    }
  };

  const onReset = async () => {
    if (!window.confirm("לחזור למספרים של הפרוספקט? המספרים ששמרת יימחקו.")) return;
    setSaving(true);
    try {
      const res = await reset();
      setCfg(res.config);
      setDirty(false);
      await refetch();
      toast.success("חזרנו למספרים של הפרוספקט");
    } catch (e: any) {
      toast.error(heError(e, "השחזור נכשל"));
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !cfg) return <Loader2 className="mx-auto mt-10 size-6 animate-spin" />;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="תקשורת ושיווק"
        title="מחשבון סל לידה"
        icon={Calculator}
        description="המספרים של המחשבון שהלקוחות רואות. שינוי כאן משנה את החישוב באתר מיד, בלי פרסום."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onReset}
              disabled={saving || !data?.saved}
              className="inline-flex items-center gap-2 rounded-full border border-primary/20 px-4 py-2 text-sm text-primary disabled:opacity-40"
            >
              <RotateCcw className="size-4" />
              חזרה לפרוספקט
            </button>
            <button
              type="button"
              onClick={onSave}
              disabled={saving || !dirty}
              className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              שמירה
            </button>
          </div>
        }
      />

      <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
        {data?.saved
          ? "המספרים שמורים. אפשר לעדכן אותם אחרי שיחה עם שולמית."
          : "עדיין לא נשמר דבר: המחשבון משתמש במספרים של הפרוספקט. הנחות שעוד לא אושרו מול שולמית: שירות שכבר מומש מוריד מהסל את הסכום שהקופה החזירה עליו (במכבי זה מאומת באתר הקופה), והקבלות של סל חלקי נגזרות באותו יחס."}
      </p>

      <AdminCard title="המספרים של שולמית" icon={Calculator}>
        <div className="space-y-6">
          {KUPA_IDS.map((id) => {
            const label = KUPOT.find((k) => k.id === id)?.label ?? id;
            const k = cfg.kupot[id];
            return (
              <div key={id} className="rounded-2xl border border-primary/10 p-4">
                <div className="mb-3 font-display text-lg text-primary">{label}</div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <NumberField
                    label="גובה הסל"
                    hint="מה שהקופה מחזירה בסך הכול"
                    value={k.basket}
                    onChange={(n) => update((c) => ({ ...c, kupot: { ...c.kupot, [id]: { ...c.kupot[id], basket: n } } }))}
                  />
                  <NumberField
                    label="קבלות למימוש מלא"
                    hint="מה הלקוחה משלמת לשולמית כדי למצות את כל הסל"
                    value={k.receiptsForFull}
                    onChange={(n) => update((c) => ({ ...c, kupot: { ...c.kupot, [id]: { ...c.kupot[id], receiptsForFull: n } } }))}
                  />
                </div>
              </div>
            );
          })}

          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField
              label="מינימום למימוש חלקי"
              hint="פחות מזה בסל, אי אפשר לממש"
              value={cfg.minPartial}
              onChange={(n) => update((c) => ({ ...c, minPartial: n }))}
            />
            <NumberField
              label="כמה הריונות החבילה מכסה"
              hint="הקופות נותנות את החבילה עד 4 הריונות. מי שכבר מימשה בכל אלה, לא זכאית"
              suffix="הריונות"
              value={cfg.maxPregnancies}
              onChange={(n) => update((c) => ({ ...c, maxPregnancies: n }))}
            />
          </div>

          <div>
            <div className="mb-1 text-sm font-medium text-primary">שירותים שכבר ירדו מהסל</div>
            <p className="mb-3 text-xs text-muted-foreground">
              הלקוחה מסמנת מה מימשה. סכום ריק = היא כותבת בעצמה כמה הקופה החזירה לה. סכום קבוע = ירד תמיד אותו סכום.
            </p>
            <div className="space-y-2">
              {cfg.services.map((s, i) => (
                <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary/10 p-3">
                  <input
                    value={s.label}
                    maxLength={40}
                    onChange={(e) => update((c) => ({ ...c, services: c.services.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) }))}
                    placeholder="שם השירות"
                    className="h-11 min-w-0 flex-1 rounded-xl border border-primary/15 bg-background px-3 text-base"
                  />
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={s.amount ?? ""}
                    onChange={(e) =>
                      update((c) => ({
                        ...c,
                        services: c.services.map((x, j) => (j === i ? { ...x, amount: e.target.value === "" ? null : Number(e.target.value) } : x)),
                      }))
                    }
                    placeholder="הלקוחה כותבת"
                    dir="ltr"
                    className="h-11 w-36 rounded-xl border border-primary/15 bg-background px-3 text-base"
                  />
                  <button
                    type="button"
                    aria-label={`מחיקת ${s.label || "שירות"}`}
                    onClick={() => update((c) => ({ ...c, services: c.services.filter((_, j) => j !== i) }))}
                    className="grid size-11 place-items-center rounded-xl border border-primary/15 text-primary"
                  >
                    <Trash2 className="size-4" />
                  </button>
                  <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>לא יורד מהסל ב:</span>
                    {KUPA_IDS.map((kid) => (
                      <label key={kid} className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={!!s.exemptKupot?.includes(kid)}
                          onChange={(e) =>
                            update((c) => ({
                              ...c,
                              services: c.services.map((x, j) => {
                                if (j !== i) return x;
                                const cur = x.exemptKupot ?? [];
                                const next = e.target.checked ? [...cur.filter((k) => k !== kid), kid] : cur.filter((k) => k !== kid);
                                return { ...x, exemptKupot: next };
                              }),
                            }))
                          }
                          className="size-4 accent-[var(--ink)]"
                        />
                        {KUPOT.find((k) => k.id === kid)?.label}
                      </label>
                    ))}
                  </div>
                  <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
                    <span>חלק מחוץ לסל (₪), רק מה שמעליו יורד מהסל:</span>
                    {KUPA_IDS.map((kid) => (
                      <label key={kid} className="flex items-center gap-1.5">
                        {KUPOT.find((k) => k.id === kid)?.label}
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={s.outsideBasket?.[kid] ?? ""}
                          onChange={(e) =>
                            update((c) => ({
                              ...c,
                              services: c.services.map((x, j) => {
                                if (j !== i) return x;
                                const next = { ...(x.outsideBasket ?? {}) };
                                if (e.target.value === "" || Number(e.target.value) <= 0) delete next[kid];
                                else next[kid] = Number(e.target.value);
                                return { ...x, outsideBasket: next };
                              }),
                            }))
                          }
                          placeholder="0"
                          dir="ltr"
                          className="h-9 w-20 rounded-lg border border-primary/15 bg-background px-2 text-sm"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {cfg.services.length < 8 && (
              <button
                type="button"
                onClick={() =>
                  update((c) => ({ ...c, services: [...c.services, { id: `s${Date.now().toString(36)}`, label: "", amount: null }] }))
                }
                className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/20 px-4 py-2 text-sm text-primary"
              >
                <Plus className="size-4" />
                הוספת שירות
              </button>
            )}
          </div>
        </div>
      </AdminCard>

      <AdminCard title="המספרים שלי" icon={Calculator}>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            label="זיכוי מהסכום שמומש"
            hint="0.5 = חצי מהסכום שמומש חוזר כזיכוי לצילום"
            suffix="מתוך 1"
            step={0.05}
            value={cfg.creditRate}
            onChange={(n) => update((c) => ({ ...c, creditRate: n }))}
          />
          <NumberField
            label="מחיר החבילה המפנקת"
            hint="מולה נמדד הזיכוי כשהסל חלקי"
            value={cfg.packagePrice}
            onChange={(n) => update((c) => ({ ...c, packagePrice: n }))}
          />
          <NumberField
            label="הנחה מהמחירון למי שלא זכאית"
            hint="מאוחדת, סל שכבר מומש, או הריונות שכבר מומשו. 0 = בלי הנחה"
            suffix="%"
            value={cfg.noBasketDiscountPercent}
            onChange={(n) => update((c) => ({ ...c, noBasketDiscountPercent: n }))}
          />
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-primary/10 p-4">
            <input
              type="checkbox"
              checked={cfg.fullBasketFree}
              onChange={(e) => update((c) => ({ ...c, fullBasketFree: e.target.checked }))}
              className="mt-1 size-5 accent-[var(--ink)]"
            />
            <span>
              <span className="block text-sm font-medium text-primary">סל מלא = הצילום בחינם</span>
              <span className="block text-xs text-muted-foreground">מי שלא מימשה כלום מקבלת את החבילה המפנקת בלי תשלום (את משלימה לה את הזיכוי)</span>
            </span>
          </label>
        </div>
      </AdminCard>

      {preview && (
        <AdminCard title="בדיקה חיה (כללית)" icon={Calculator}>
          <div className="space-y-4 text-sm">
            <div>
              <div className="mb-1 font-medium text-primary">סל מלא</div>
              {preview.full.status === "ok" ? (
                <p>
                  קבלות {shekel(preview.full.receipts)} · החזר מהקופה {shekel(preview.full.kupaRefund)} · הפרש בהעברה {shekel(preview.full.difference)} · זיכוי{" "}
                  {shekel(preview.full.credit)} · {preview.full.free ? "הצילום בחינם" : `משלימה ${shekel(preview.full.toPay)}`}
                </p>
              ) : (
                <p className="text-muted-foreground">אין חישוב</p>
              )}
            </div>
            {preview.partial && preview.firstSvc && (
              <div>
                <div className="mb-1 font-medium text-primary">
                  אחרי {preview.firstSvc.label || "שירות"} ({shekel(preview.firstSvc.amount ?? 600)})
                </div>
                {preview.partial.status === "ok" ? (
                  <p>
                    נשאר {shekel(preview.partial.remaining)} · קבלות {shekel(preview.partial.receipts)} · הפרש בהעברה {shekel(preview.partial.difference)} · זיכוי{" "}
                    {shekel(preview.partial.credit)} · משלימה {shekel(preview.partial.toPay)}
                  </p>
                ) : preview.partial.status === "not_eligible" && preview.partial.reason === "too_little" ? (
                  <p className="text-muted-foreground">
                    נשאר {shekel(preview.partial.remaining)}, מתחת למינימום · הצעת {preview.partial.discountPercent}% הנחה מהמחירון
                  </p>
                ) : (
                  <p className="text-muted-foreground">אין חישוב</p>
                )}
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              קישור לשליחה ללקוחות: <span dir="ltr">{BIRTH_BASKET_CALC_URL}</span>
            </p>
          </div>
        </AdminCard>
      )}
    </div>
  );
}
