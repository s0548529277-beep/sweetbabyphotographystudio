// Shared building blocks of the admin pages, so every page looks and is organized the same way:
// a page header (icon tile, small label, title, one-line explanation, action buttons on the side),
// a card with its own header, a number tile, an empty state, and pill filters with counts.
// Use theme tokens only (primary / cream / card / forest), never hard-coded colours.
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";

export function AdminPageHeader({
  title,
  description,
  icon: Icon,
  eyebrow,
  actions,
}: {
  title: ReactNode;
  /** one short sentence: what this page is for */
  description?: ReactNode;
  icon?: LucideIcon;
  /** tiny label above the title, e.g. the group name */
  eyebrow?: ReactNode;
  /** buttons shown on the far side of the header */
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Icon className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0">
          {eyebrow && <p className="text-[11px] font-medium tracking-wide text-forest/80">{eyebrow}</p>}
          <h2 className="font-display text-2xl leading-tight text-primary">{title}</h2>
          {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function AdminCard({
  title,
  description,
  icon: Icon,
  actions,
  children,
  className = "",
}: {
  title?: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-3xl border border-primary/10 bg-card p-5 shadow-sm ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            {Icon && <Icon className="mt-1 h-4 w-4 shrink-0 text-forest" />}
            <div className="min-w-0">
              {title && <h3 className="font-display text-lg leading-tight text-primary">{title}</h3>}
              {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const TONE: Record<string, string> = {
  default: "text-primary",
  good: "text-forest",
  warn: "text-amber-600",
  bad: "text-destructive",
};

export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  to,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: "default" | "good" | "warn" | "bad";
  /** makes the whole tile a link */
  to?: string;
}) {
  const body = (
    <>
      <div className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        {Icon && <Icon className="h-3.5 w-3.5" />} {label}
      </div>
      <div className={`font-display text-2xl leading-none ${TONE[tone]}`}>{value}</div>
      {hint && <div className="mt-1.5 text-xs text-muted-foreground">{hint}</div>}
    </>
  );
  const cls = "block rounded-2xl border border-primary/10 bg-card p-4 shadow-sm";
  return to ? (
    <Link to={to} className={`${cls} transition-colors hover:border-primary/30 hover:bg-cream/40`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function EmptyState({
  title,
  text,
  icon: Icon,
  action,
}: {
  title: ReactNode;
  text?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-dashed border-primary/20 bg-card/60 px-6 py-10 text-center">
      {Icon && (
        <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary">
          <Icon className="h-6 w-6" />
        </span>
      )}
      <p className="font-display text-lg text-primary">{title}</p>
      {text && <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export type ChipItem<K extends string> = { key: K; label: ReactNode; count?: number };

/** Pill filters in one scrolling row; the active one is filled, counts sit inside the pill. */
export function AdminChips<K extends string>({
  items,
  value,
  onChange,
  wrap = false,
  onDark = false,
}: {
  items: ChipItem<K>[];
  value: K;
  onChange: (key: K) => void;
  /** many chips: wrap onto several lines instead of one scrolling row */
  wrap?: boolean;
  /** chips sitting on a dark green band (cream pill when selected) */
  onDark?: boolean;
}) {
  return (
    <div className={`flex gap-2 ${wrap ? "flex-wrap" : "overflow-x-auto pb-1"}`} role="tablist">
      {items.map((it) => {
        const active = it.key === value;
        return (
          <button
            key={it.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(it.key)}
            className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-1.5 text-sm transition-colors ${
              onDark
                ? active
                  ? "border-primary-foreground bg-primary-foreground text-primary shadow-sm"
                  : "border-primary-foreground/25 bg-transparent text-primary-foreground/85 hover:bg-primary-foreground/10"
                : active
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : "border-primary/10 bg-card text-foreground hover:bg-cream"
            }`}
          >
            {it.label}
            {it.count !== undefined && (
              <span className={`text-xs ${onDark ? (active ? "text-primary/70" : "text-primary-foreground/70") : active ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{it.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
