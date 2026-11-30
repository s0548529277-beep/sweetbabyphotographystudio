// The printable props catalog page. The same sheet is shown as a preview inside /admin/catalog and, while printing,
// as a copy that is mounted straight under <body> (CatalogPrintPortal) so the print CSS can hide the rest of the admin.
// Print / "save as PDF" is the browser's own print dialog: no PDF library.
import { createPortal } from "react-dom";
import { PROPS_HANDOFF_NOTE } from "@/lib/props-hours";
import { MIN_PROPS_ORDER } from "@/lib/order-limits";
import { formatPrice, priceRangeText, type CatalogLayout, type CatalogSection, type CatalogStats } from "@/lib/catalog-print";

export const CATALOG_PRINT_ROOT_ID = "sb-catalog-print-root";

export type CatalogSheetProps = {
  sections: CatalogSection[];
  stats: CatalogStats;
  layout: CatalogLayout;
  /** the "updated on" date, already written with Hebrew letters */
  dateText: string;
  /** load every image at once (needed for printing; lazy images are not loaded by the print dialog) */
  eager?: boolean;
};

export const CATALOG_PRINT_CSS = `
@media screen { #${CATALOG_PRINT_ROOT_ID} { display: none; } }
@media print {
  @page { size: A4; margin: 12mm; }
  html, body { background: white !important; }
  body > *:not(#${CATALOG_PRINT_ROOT_ID}) { display: none !important; }
  #${CATALOG_PRINT_ROOT_ID} { display: block !important; }
  #${CATALOG_PRINT_ROOT_ID} .sb-catalog-sheet { border: 0 !important; border-radius: 0 !important; box-shadow: none !important; padding: 0 !important; }
  #${CATALOG_PRINT_ROOT_ID} * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sb-catalog-card { break-inside: avoid; page-break-inside: avoid; }
  .sb-catalog-head { break-after: avoid; page-break-after: avoid; }
}
`;

export function CatalogSheet({ sections, stats, layout, dateText, eager = false }: CatalogSheetProps) {
  const range = priceRangeText(stats);
  const meta = [`${stats.items} אביזרים`, range, dateText ? `מעודכן ל${dateText}` : ""].filter(Boolean).join(" · ");
  return (
    <div dir="rtl" className="sb-catalog-sheet rounded-3xl border border-primary/10 bg-card p-6 text-primary">
      <div className="border-b border-primary/15 pb-4 text-center">
        <div dir="ltr" className="text-[11px] font-medium tracking-[0.4em] text-forest/70">
          SWEET BABY
        </div>
        <div className="mt-1 font-display text-3xl leading-tight">{layout.title}</div>
        {layout.subtitle && <div className="mt-1 text-sm text-foreground/70">{layout.subtitle}</div>}
        <div className="mt-2 text-xs text-muted-foreground">{meta}</div>
      </div>

      {sections.map((s) => (
        <div key={s.title} className="mt-6">
          <div className="sb-catalog-head mb-3 flex items-baseline justify-between border-b border-primary/20 pb-1">
            <div className="font-display text-xl">{s.title}</div>
            <div className="text-xs text-muted-foreground">{s.items.length} אביזרים</div>
          </div>
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))` }}>
            {s.items.map((it) => (
              <div key={it.sku} className="sb-catalog-card rounded-2xl border border-primary/10 bg-background p-2 text-center">
                {layout.showPhotos && it.img && (
                  <img
                    src={it.img}
                    alt=""
                    loading={eager ? "eager" : "lazy"}
                    decoding="async"
                    className="aspect-square w-full rounded-xl bg-cream object-cover"
                  />
                )}
                <div className="mt-1.5 line-clamp-2 text-[12px] font-medium leading-tight">{it.name}</div>
                {layout.showDescription && it.description && (
                  <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-muted-foreground">{it.description}</div>
                )}
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  <span dir="ltr" className="text-muted-foreground">
                    {layout.showSku ? `#${it.sku}` : ""}
                  </span>
                  <span className="font-display text-sm">{formatPrice(it.price)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="mt-6 space-y-0.5 border-t border-primary/15 pt-3 text-center text-xs text-foreground/70">
        {layout.showMinOrder && (
          <div>
            מינימום הזמנה ₪{MIN_PROPS_ORDER} · {PROPS_HANDOFF_NOTE}
          </div>
        )}
        {layout.footer && <div>{layout.footer}</div>}
      </div>
    </div>
  );
}

/** The copy that is printed. Mounted under <body> only while printing (see admin.catalog.tsx). */
export function CatalogPrintPortal(props: Omit<CatalogSheetProps, "eager">) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div id={CATALOG_PRINT_ROOT_ID}>
      <style>{CATALOG_PRINT_CSS}</style>
      <CatalogSheet {...props} eager />
    </div>,
    document.body,
  );
}

/** Resolves when every image under `root` has loaded (or failed), or after `timeoutMs`. */
export function waitForImages(root: ParentNode | null, timeoutMs = 10000): Promise<void> {
  if (!root) return Promise.resolve();
  const pending = Array.from(root.querySelectorAll("img"))
    .filter((img) => !img.complete)
    .map(
      (img) =>
        new Promise<void>((resolve) => {
          img.addEventListener("load", () => resolve(), { once: true });
          img.addEventListener("error", () => resolve(), { once: true });
        }),
    );
  if (!pending.length) return Promise.resolve();
  return Promise.race([Promise.all(pending).then(() => undefined), new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))]);
}
