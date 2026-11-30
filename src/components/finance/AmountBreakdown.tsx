import { useMemo, useState } from "react";
import { ChevronDown, ListTree } from "lucide-react";
import { Button } from "@/components/ui/button";
import { groupBreakdown, type BreakdownTxn, type GroupBy } from "@/lib/finance-breakdown";

const ils = (n: number) => `₪${Math.round(n).toLocaleString("he-IL")}`;
const dayLabel = (d: string) => (d ? new Date(d).toLocaleDateString("he-IL") : "");

/**
 * "פירוט הסכום": opens under the total cards and lists what the income / expense total is made of,
 * grouped by who (client / supplier) or by what (business line / category). It receives the rows the
 * page already filtered (dates, type, search, payment status), so it always adds up to the card above.
 */
export function AmountBreakdown({
  txns,
  from,
  to,
  initialKind = "income",
}: {
  txns: BreakdownTxn[];
  from: string;
  to: string;
  initialKind?: "income" | "expense";
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"income" | "expense">(initialKind);
  const [by, setBy] = useState<GroupBy>("who");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const { groups, total, count } = useMemo(() => groupBreakdown(txns, kind, by), [txns, kind, by]);

  const period =
    from && to ? `${dayLabel(from)} – ${dayLabel(to)}` : from ? `מ-${dayLabel(from)}` : to ? `עד ${dayLabel(to)}` : "כל התקופה";

  const toggleGroup = (key: string) => setOpenGroups((p) => ({ ...p, [key]: !p[key] }));
  const allOpen = groups.length > 0 && groups.every((g) => openGroups[g.key]);
  const setAll = (value: boolean) => setOpenGroups(Object.fromEntries(groups.map((g) => [g.key, value])));

  const pill = (active: boolean) =>
    `shrink-0 rounded-full border px-4 py-1.5 text-sm transition-colors ${active ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-primary/10 bg-card text-foreground hover:bg-cream"}`;

  return (
    <div className="rounded-3xl border border-primary/10 bg-card p-5 shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 text-right"
        aria-expanded={open}
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          <ListTree className="h-5 w-5" />
        </span>
        <span className="flex-1">
          <span className="block font-display text-lg text-primary">פירוט הסכום — מי ומה</span>
          <span className="text-xs text-muted-foreground">מה מרכיב את הסכום הכולל לתקופה שבחרת ({period})</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-5 space-y-4 border-t border-primary/10 pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={pill(kind === "income")} onClick={() => setKind("income")}>
              הכנסות
            </button>
            <button type="button" className={pill(kind === "expense")} onClick={() => setKind("expense")}>
              הוצאות
            </button>
            <span className="mx-1 h-5 w-px bg-primary/10" aria-hidden />
            <button type="button" className={pill(by === "who")} onClick={() => setBy("who")}>
              לפי מי ({kind === "income" ? "לקוחה" : "ספק"})
            </button>
            <button type="button" className={pill(by === "what")} onClick={() => setBy("what")}>
              לפי מה ({kind === "income" ? "סוג עבודה" : "קטגוריה"})
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-cream/60 px-4 py-3">
            <div className="text-sm text-muted-foreground">
              {kind === "income" ? "סה״כ הכנסות" : "סה״כ הוצאות"} · {count} תנועות
            </div>
            <div className={`font-display text-2xl ${kind === "income" ? "text-forest" : "text-destructive"}`}>{ils(total)}</div>
          </div>

          {groups.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-primary/20 bg-card/60 px-4 py-6 text-center text-sm text-muted-foreground">אין תנועות בתקופה ובסינון שנבחרו.</p>
          ) : (
            <>
              <div className="flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => setAll(!allOpen)}>
                  {allOpen ? "סגירת הכל" : "פתיחת הכל"}
                </Button>
              </div>
              <div className="divide-y divide-primary/5">
                {groups.map((g) => {
                  const isOpen = !!openGroups[g.key];
                  return (
                    <div key={g.key} className="py-1">
                      <button
                        type="button"
                        onClick={() => toggleGroup(g.key)}
                        className="w-full flex items-center gap-3 py-2.5 text-right"
                        aria-expanded={isOpen}
                      >
                        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} />
                        <span className="flex-1 min-w-0">
                          <span className="font-medium text-sm block truncate">{g.label}</span>
                          <span className="mt-1.5 block h-1.5 rounded-full bg-primary/10 overflow-hidden">
                            <span
                              className={`block h-full rounded-full ${kind === "income" ? "bg-forest" : "bg-destructive"}`}
                              style={{ width: `${Math.max(g.share, 2)}%` }}
                            />
                          </span>
                        </span>
                        <span className="shrink-0 text-left">
                          <span className="font-medium text-sm block">{ils(g.total)}</span>
                          <span className="text-xs text-muted-foreground">
                            {g.count} · {g.share}%
                          </span>
                        </span>
                      </button>
                      {isOpen && (
                        <div className="mb-2 mr-7 divide-y divide-primary/5 rounded-2xl bg-cream/40">
                          {g.rows.map((r) => (
                            <div key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                              <div className="min-w-0">
                                <div className="truncate">{r.title}</div>
                                <div className="text-xs text-muted-foreground">
                                  {dayLabel(r.date)} · {r.type}
                                </div>
                              </div>
                              <div className="shrink-0">{ils(r.amount)}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <p className="text-xs text-muted-foreground">הפירוט מתעדכן לפי אותם תאריכים וסינונים של הסכומים שלמעלה.</p>
        </div>
      )}
    </div>
  );
}
