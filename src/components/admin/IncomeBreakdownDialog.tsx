import { useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { groupBreakdown, NO_CLIENT_LABEL, type BreakdownTxn } from "@/lib/finance-breakdown";
import type { IncomeRow } from "@/lib/income-summary";

const ils = (n: number) => `₪${Math.round(n).toLocaleString("he-IL")}`;

/** "2026-12-15" -> "15.12.2026" (read from the text itself, so the browser's time zone cannot move the day). */
function fmtDay(d: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  return m ? `${Number(m[3])}.${Number(m[2])}.${m[1]}` : "";
}

const PENDING_CHIP = "rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary";

/**
 * The client list behind one figure of the income band on the main admin page. It receives exactly the rows the figure was summed
 * from, so the list always adds up to the number she tapped.
 *  - mode "byClient": one line per client with her total (a client with several jobs opens to show each one) — for the done figures
 *  - mode "byDate": one line per job, soonest first — for "צפוי עד סוף החודש"
 */
export function IncomeBreakdownDialog({
  open,
  onOpenChange,
  title,
  description,
  rows,
  mode,
  summaryNote,
  footnote,
  link,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  rows: IncomeRow[];
  mode: "byClient" | "byDate";
  /** a small line under the total (for example "נכנס עד היום … · אם הכל יתקיים …") */
  summaryNote?: ReactNode;
  footnote?: ReactNode;
  /** the full page behind this figure */
  link?: { to: string; label: string };
}) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const total = useMemo(() => rows.reduce((s, r) => s + r.amount, 0), [rows]);

  const groups = useMemo(() => {
    const txns: BreakdownTxn[] = rows.map((r) => ({ id: r.id, kind: "income", type: r.title, title: r.title, client: r.client, date: r.date, amount: r.amount }));
    return groupBreakdown(txns, "income", "who").groups;
  }, [rows]);

  const byDate = useMemo(
    () => [...rows].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || b.amount - a.amount),
    [rows],
  );

  const toggle = (key: string) => setOpenGroups((p) => ({ ...p, [key]: !p[key] }));

  const jobLine = (r: { title: string; date: string; id: string }) => {
    const pending = byId.get(r.id)?.pending;
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
        {fmtDay(r.date) && <span>{fmtDay(r.date)}</span>}
        <span>{r.title}</span>
        {pending && <span className={PENDING_CHIP}>ממתין לאישור</span>}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader className="pr-7 text-right sm:text-right">
          <DialogTitle className="font-display text-xl leading-tight text-primary">{title}</DialogTitle>
          {description && <DialogDescription className="text-right">{description}</DialogDescription>}
        </DialogHeader>

        <div className="rounded-2xl bg-cream/60 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-muted-foreground">
              סה״כ · {rows.length} {rows.length === 1 ? "תנועה" : "תנועות"}
            </div>
            <div className="font-display text-2xl text-forest">{ils(total)}</div>
          </div>
          {summaryNote && <div className="mt-1.5 text-xs text-muted-foreground">{summaryNote}</div>}
        </div>

        {rows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-primary/20 px-4 py-6 text-center text-sm text-muted-foreground">אין כאן תנועות בתקופה שנבחרה.</p>
        ) : mode === "byDate" ? (
          <div className="divide-y divide-primary/5">
            {byDate.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{r.client || NO_CLIENT_LABEL}</div>
                  {jobLine(r)}
                </div>
                <div className="shrink-0 text-sm font-medium">{ils(r.amount)}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-primary/5">
            {groups.map((g) => {
              if (g.count === 1) {
                const r = g.rows[0];
                return (
                  <div key={g.key} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{g.label}</div>
                      {jobLine(r)}
                    </div>
                    <div className="shrink-0 text-sm font-medium">{ils(g.total)}</div>
                  </div>
                );
              }
              const isOpen = !!openGroups[g.key];
              return (
                <div key={g.key} className="py-1">
                  <button type="button" onClick={() => toggle(g.key)} className="flex w-full items-center gap-3 py-2.5 text-right" aria-expanded={isOpen}>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{g.label}</span>
                      <span className="text-xs text-muted-foreground">{g.count} עבודות</span>
                    </span>
                    <span className="shrink-0 text-sm font-medium">{ils(g.total)}</span>
                  </button>
                  {isOpen && (
                    <div className="mb-2 mr-7 divide-y divide-primary/5 rounded-2xl bg-cream/40">
                      {g.rows.map((r) => (
                        <div key={r.id} className="flex items-center justify-between gap-3 px-3 py-2">
                          <div className="min-w-0">{jobLine(r)}</div>
                          <div className="shrink-0 text-sm">{ils(r.amount)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {footnote && <div className="text-xs text-muted-foreground">{footnote}</div>}

        {link && (
          <Link to={link.to as never} className="text-sm font-medium text-forest underline-offset-4 hover:underline" onClick={() => onOpenChange(false)}>
            {link.label}
          </Link>
        )}
      </DialogContent>
    </Dialog>
  );
}
