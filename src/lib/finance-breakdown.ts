// Breakdown of a finance total: the rows behind "סה״כ הכנסות" / "סה״כ הוצאות", grouped by who (client / supplier)
// or by what (business line / expense category). Pure, so the admin page and the tests share it.

export type BreakdownTxn = {
  id: string;
  kind: "income" | "expense";
  type: string;
  title: string;
  client: string;
  date: string;
  amount: number;
  /** supplier of an expense, when one was recorded */
  vendorName?: string | null;
  debt?: { vendorName: string | null } | null;
};

export type BreakdownRow = { id: string; title: string; type: string; date: string; amount: number };

export type BreakdownGroup = {
  key: string;
  label: string;
  total: number;
  count: number;
  /** share of the whole total, 0-100 */
  share: number;
  rows: BreakdownRow[];
};

export type GroupBy = "who" | "what";

export const NO_CLIENT_LABEL = "ללא שם לקוח";
export const NO_VENDOR_LABEL = "ללא ספק מצוין";
export const NO_TYPE_LABEL = "אחר";

/** Who paid (income) or who was paid (expense). Expenses keep their free-text notes out of it: only a real supplier name counts. */
export function whoOf(t: BreakdownTxn): string {
  if (t.kind === "income") return t.client.trim() || NO_CLIENT_LABEL;
  return (t.vendorName ?? t.debt?.vendorName ?? "").trim() || NO_VENDOR_LABEL;
}

export function whatOf(t: BreakdownTxn): string {
  return t.type.trim() || NO_TYPE_LABEL;
}

export function groupBreakdown(txns: BreakdownTxn[], kind: "income" | "expense", by: GroupBy): { groups: BreakdownGroup[]; total: number; count: number } {
  const picked = txns.filter((t) => t.kind === kind);
  const total = picked.reduce((s, t) => s + t.amount, 0);
  const map = new Map<string, BreakdownGroup>();
  for (const t of picked) {
    const label = by === "who" ? whoOf(t) : whatOf(t);
    let g = map.get(label);
    if (!g) {
      g = { key: label, label, total: 0, count: 0, share: 0, rows: [] };
      map.set(label, g);
    }
    g.total += t.amount;
    g.count += 1;
    g.rows.push({ id: t.id, title: t.title, type: t.type, date: t.date, amount: t.amount });
  }
  const groups = Array.from(map.values());
  for (const g of groups) {
    g.share = total > 0 ? Math.round((g.total / total) * 100) : 0;
    g.rows.sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);
  }
  // Biggest first; the "no name" buckets go last so named ones lead.
  const isNoName = (l: string) => l === NO_CLIENT_LABEL || l === NO_VENDOR_LABEL;
  groups.sort((a, b) => Number(isNoName(a.label)) - Number(isNoName(b.label)) || b.total - a.total || a.label.localeCompare(b.label, "he"));
  return { groups, total, count: picked.length };
}
