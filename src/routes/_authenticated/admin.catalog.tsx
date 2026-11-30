import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { BookOpen, Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AdminPageHeader, AdminCard, AdminChips, EmptyState, StatTile } from "@/components/admin/AdminUI";
import { CATALOG_PRINT_ROOT_ID, CatalogPrintPortal, CatalogSheet, waitForImages } from "@/components/admin/CatalogSheet";
import { useCatalogCategories, useCatalogStatus } from "@/lib/catalog";
import { requireAdminOption } from "@/lib/require-admin-option";
import { hebrewDate } from "@/lib/hebrew-date";
import {
  ALL_CATEGORIES,
  DEFAULT_CATALOG_LAYOUT,
  buildCatalogSections,
  catalogStats,
  categoryCounts,
  formatPrice,
  type CatalogLayout,
} from "@/lib/catalog-print";

export const Route = createFileRoute("/_authenticated/admin/catalog")({
  beforeLoad: () => requireAdminOption("admin_catalog"),
  component: CatalogPage,
});

const input = "w-full rounded-md border border-primary/10 bg-background px-3 py-2 text-sm";

function CatalogPage() {
  const categories = useCatalogCategories();
  const status = useCatalogStatus();
  const [category, setCategory] = useState<string>(ALL_CATEGORIES);
  const [query, setQuery] = useState("");
  const [layout, setLayout] = useState<CatalogLayout>(DEFAULT_CATALOG_LAYOUT);
  const [printing, setPrinting] = useState(false);

  const counts = useMemo(() => categoryCounts(categories), [categories]);
  const total = useMemo(() => counts.reduce((n, c) => n + c.count, 0), [counts]);
  // A category that disappeared (renamed or emptied in /admin/items) falls back to "all".
  const activeCategory = category === ALL_CATEGORIES || counts.some((c) => c.title === category) ? category : ALL_CATEGORIES;
  const sections = useMemo(() => buildCatalogSections(categories, { category: activeCategory, query }), [categories, activeCategory, query]);
  const stats = useMemo(() => catalogStats(sections), [sections]);
  const dateText = useMemo(() => hebrewDate(), []);

  const setL = <K extends keyof CatalogLayout>(k: K, v: CatalogLayout[K]) => setLayout((x) => ({ ...x, [k]: v }));

  // Print: mount the print copy under <body>, wait for its images, open the browser's print dialog (which can also save as PDF).
  useEffect(() => {
    if (!printing) return;
    let cancelled = false;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    const fallback = window.setTimeout(done, 5 * 60_000);
    (async () => {
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      await waitForImages(document.getElementById(CATALOG_PRINT_ROOT_ID), 12000);
      if (!cancelled) window.print();
    })();
    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", done);
      window.clearTimeout(fallback);
    };
  }, [printing]);

  const chips = [
    { key: ALL_CATEGORIES, label: "כל הקטגוריות", count: total },
    ...counts.map((c) => ({ key: c.title, label: c.title, count: c.count })),
  ];

  const loading = !categories.length && status.isLoading;
  const failed = !categories.length && status.isError;

  return (
    <div dir="rtl" className="space-y-6">
      <AdminPageHeader
        icon={BookOpen}
        eyebrow="תמונות וגלריות"
        title="קטלוג אביזרים להדפסה"
        description="דף קטלוג נקי עם תמונה, שם, מק״ט ומחיר לכל אביזר, מתוך רשימת האביזרים של האתר. בוחרים קטגוריה ומדפיסים, או שומרים כ-PDF."
        actions={
          <Button onClick={() => setPrinting(true)} disabled={printing || stats.items === 0}>
            <Printer className="ml-2 h-4 w-4" /> {printing ? "מכין להדפסה…" : "הדפסה / שמירה כ-PDF"}
          </Button>
        }
      />

      {failed ? (
        <EmptyState
          title="רשימת האביזרים לא נטענה"
          text="אין חיבור לרשימה כרגע. אפשר לנסות שוב."
          action={
            <Button variant="outline" onClick={() => status.retry()}>
              <RefreshCw className="ml-2 h-4 w-4" /> לנסות שוב
            </Button>
          }
        />
      ) : loading ? (
        <p className="text-sm text-muted-foreground">טוענת את רשימת האביזרים…</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatTile label="אביזרים בדף" value={stats.items} hint={activeCategory === ALL_CATEGORIES ? "בכל הקטגוריות" : "בקטגוריה שנבחרה"} />
            <StatTile label="קטגוריות בדף" value={stats.categories} />
            <StatTile
              label="טווח מחירים"
              value={stats.minPrice != null && stats.maxPrice != null ? `${formatPrice(stats.minPrice)}–${formatPrice(stats.maxPrice)}` : "—"}
            />
          </div>

          <AdminCard title="מה יופיע בדף" description="הרשימה והמחירים נלקחים מניהול האביזרים: אביזר שהוסתר שם לא יופיע כאן.">
            <div className="space-y-4">
              <AdminChips items={chips} value={activeCategory} onChange={setCategory} wrap />
              <label className="block text-sm">
                חיפוש באביזרים
                <input className={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="שם, מק״ט או נושא" />
              </label>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={layout.showPhotos} onChange={(e) => setL("showPhotos", e.target.checked)} /> תמונות
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={layout.showSku} onChange={(e) => setL("showSku", e.target.checked)} /> מק״ט
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={layout.showDescription} onChange={(e) => setL("showDescription", e.target.checked)} /> תיאור קצר
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={layout.showMinOrder} onChange={(e) => setL("showMinOrder", e.target.checked)} /> שורת מינימום הזמנה ושעות איסוף
                </label>
                <span className="flex items-center gap-2">
                  עמודות
                  {([2, 3, 4] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setL("columns", n)}
                      className={`h-8 w-8 rounded-full border text-sm ${layout.columns === n ? "border-primary bg-primary text-primary-foreground" : "border-primary/10 bg-card hover:bg-cream"}`}
                    >
                      {n}
                    </button>
                  ))}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  כותרת
                  <input className={input} value={layout.title} onChange={(e) => setL("title", e.target.value)} />
                </label>
                <label className="block text-sm">
                  שורה שנייה
                  <input className={input} value={layout.subtitle} onChange={(e) => setL("subtitle", e.target.value)} />
                </label>
                <label className="block text-sm sm:col-span-2">
                  שורה תחתונה (כתובת וטלפון)
                  <input className={input} value={layout.footer} onChange={(e) => setL("footer", e.target.value)} />
                </label>
              </div>
            </div>
          </AdminCard>

          <AdminCard
            title="תצוגה מקדימה"
            description="כך הדף ייראה בהדפסה. כדי לקבל קובץ, בחלון ההדפסה בוחרים שמירה כ-PDF ביעד ההדפסה."
          >
            {stats.items === 0 ? (
              <EmptyState title="אין אביזרים להצגה" text="אפשר לנקות את החיפוש או לבחור קטגוריה אחרת." />
            ) : (
              <CatalogSheet sections={sections} stats={stats} layout={layout} dateText={dateText} />
            )}
          </AdminCard>
        </>
      )}

      {printing && <CatalogPrintPortal sections={sections} stats={stats} layout={layout} dateText={dateText} />}
    </div>
  );
}
