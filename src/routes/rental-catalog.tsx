import { ColorHeart } from "@/components/Heart";
import { MIN_PROPS_ORDER } from "@/lib/order-limits";
import { PROP_CATEGORY_PAGES } from "@/lib/prop-category-pages";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PROPS_HANDOFF_NOTE, PROPS_LATEST_HANDOFF } from "@/lib/props-hours";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AnimatePresence, motion } from "framer-motion";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { smartSearchItems } from "@/lib/ai.functions";
import { checkItemsAvailability } from "@/lib/orders.functions";
import { useCart } from "@/lib/cart";
import { useWishlist } from "@/lib/wishlist";
import { useAuth } from "@/lib/auth";
import { EmailDatalist } from "@/components/EmailDatalist";
import {
  Sparkles,
  Search,
  X,
  ShoppingBag,
  Check,
  Plus,
  Trash2,
  ZoomIn,
  CalendarDays,
  Download,
  Heart,
} from "lucide-react";
import { downloadImage } from "@/lib/download-image";

export const Route = createFileRoute("/rental-catalog")({
  head: () => ({
    meta: [
      { title: "קטלוג אביזרים להשכרה | Sweetbaby" },
      {
        name: "description",
        content:
          "מעל 400 אביזרים להשכרה לצילומי ניו-בורן, גיל שנה ומשפחה. בחירה, סל צד וקופה מאובטחת.",
      },
      { property: "og:title", content: "קטלוג אביזרים להשכרה | Sweetbaby" },
      { property: "og:description", content: "מעל 400 אביזרים להשכרה — בחירה, סל וקופה." },
      { property: "og:url", content: "https://sweetbabyphoto.shop/rental-catalog" },
    ],
    links: [{ rel: "canonical", href: "https://sweetbabyphoto.shop/rental-catalog" }],
  }),
  component: RentalCatalogPage,
});

import { PropInspirationImage } from "@/components/PropInspirationImage";
import { mergedInspiration, useItemInspiration } from "@/lib/item-inspiration";
import { PAGE_IMAGE_KEYS, usePageGalleryWithAspect } from "@/lib/page-images";
import { useQuery } from "@tanstack/react-query";
import { getShowItemDescriptions } from "@/lib/item-descriptions.functions";
import { useCatalogCategories, useCatalogStatus, type CatalogCategory, type CatalogItem } from "@/lib/catalog";
import {
  makeHebrewMatcher,
  makeTopicMatcher,
  relevanceScore,
  suggestQuery,
} from "@/lib/hebrew-search";

type Item = CatalogItem;
type Category = CatalogCategory;

// Theme-filter chips come from the shared TOPICS list in hebrew-search.ts (the
// same keywords the typed search and the chat bot use). The catalog has no
// curated tags field, so a topic matches keywords that really appear in item
// names / categories.

function resultCountOf(groups: { items: unknown[] }[]): number {
  return groups.reduce((n, c) => n + c.items.length, 0);
}

function RentalCatalogPage() {
  // Live catalog — admin edits (name/price/category/image) show up here.
  const categories = useCatalogCategories();
  const catalogStatus = useCatalogStatus();
  const showDescQuery = useQuery({ queryKey: ["show-item-descriptions"], queryFn: () => getShowItemDescriptions(), staleTime: 60_000 });
  const showDesc = showDescQuery.data !== false;
  const { lines, add, remove, subtotal, count } = useCart();
  const { has: isWished, toggle: toggleWishlist } = useWishlist();
  const { user } = useAuth();
  const nav = useNavigate();
  const inCart = useMemo(() => new Set(lines.map((l) => l.id)), [lines]);

  const [query, setQuery] = useState("");
  const [aiSkus, setAiSkus] = useState<Set<string> | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [lightbox, setLightbox] = useState<Item | null>(null);
  const [activeCat, setActiveCat] = useState<string>("all");
  const [activeTheme, setActiveTheme] = useState<string | null>(null);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [timeFrom, setTimeFrom] = useState("09:00");
  const [timeTo, setTimeTo] = useState("18:00");

  const [availability, setAvailability] = useState<Record<string, { available: number }> | null>(
    null,
  );
  const [availLoading, setAvailLoading] = useState(false);
  const [form, setForm] = useState({
    orderType: "הזמנת אביזרים",
    email: "",
    name: "",
    phone: "",
    referral: "",
    pickup: "",
    payment: "מזומן במקום",
    amount: "",
    agree: false,
    suggestion: "",
  });
  useEffect(() => {
    if (user?.email) setForm((f) => ({ ...f, email: f.email || user.email! }));
  }, [user]);
  const runSmartSearch = useServerFn(smartSearchItems);
  const runCheckAvail = useServerFn(checkItemsAvailability);

  const remoteInspiration = useItemInspiration();
  const allItems = useMemo(() => categories.flatMap((c) => c.items), [categories]);
  const inspirationGallery = usePageGalleryWithAspect(PAGE_IMAGE_KEYS.rentalInspiration);
  const inspirationImages = useMemo(
    () =>
      inspirationGallery.images.length > 0
        ? inspirationGallery.images
        : allItems.filter((it) => it.hasHand && it.img).map((it) => it.img),
    [allItems, inspirationGallery.images],
  );
  const [inspoIdx, setInspoIdx] = useState(0);
  const [showInspo, setShowInspo] = useState(false);
  useEffect(() => {
    if (inspirationImages.length < 2) return;
    const id = setInterval(() => setInspoIdx((i) => (i + 1) % inspirationImages.length), 3200);
    return () => clearInterval(id);
  }, [inspirationImages.length]);

  // Fetch availability for the whole catalog whenever the date range changes.
  useEffect(() => {
    if (!dateFrom || !dateTo || dateTo < dateFrom) {
      setAvailability(null);
      return;
    }
    const skus = allItems.filter((i) => !i.hasHand).map((i) => i.sku);
    if (skus.length === 0) return;
    let cancelled = false;
    setAvailLoading(true);
    runCheckAvail({ data: { skus, from: dateFrom, to: dateTo } })
      .then((r) => {
        if (!cancelled) setAvailability(r);
      })
      .catch(() => {
        if (!cancelled) setAvailability(null);
      })
      .finally(() => {
        if (!cancelled) setAvailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dateFrom, dateTo, allItems, runCheckAvail]);

  // Remember the chosen rental window so checkout can prefill it.
  useEffect(() => {
    if (!dateFrom) return;
    try {
      localStorage.setItem(
        "sb_rental_window",
        JSON.stringify({ from: dateFrom, to: dateTo || dateFrom, timeFrom, timeTo }),
      );
    } catch {
      /* storage unavailable */
    }
  }, [dateFrom, dateTo, timeFrom, timeTo]);

  const activeThemeMatch = useMemo(
    () => (activeTheme ? makeTopicMatcher(activeTheme) : null),
    [activeTheme],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const searching = !!aiSkus || !!q || !!activeThemeMatch;
    const matches = makeHebrewMatcher(q);
    return (
      categories
        // While searching we look across every category, otherwise the result
        // can be counted but never rendered (it lives in another category).
        .filter((c) => searching || activeCat === "all" || c.title === activeCat)
        .map((c) => ({
          ...c,
          items: c.items.filter((it) => {
            if (it.hasHand) return false;
            const tagText = (it.tags ?? []).join(" ");
            if (activeThemeMatch && !activeThemeMatch(`${it.name} ${it.alt} ${c.title} ${tagText}`))
              return false;
            if (aiSkus?.has(it.sku)) return true;
            if (aiSkus && !q) return false;
            if (!q) return true;
            if (it.sku.toLowerCase().includes(q)) return true;
            return matches(`${it.name} ${it.alt} ${c.title} ${tagText}`);
          }),
        }))
        // Best matches first inside each category (name hit before description hit).
        .map((c) =>
          q && !aiSkus
            ? {
                ...c,
                items: [...c.items].sort(
                  (a, b) =>
                    relevanceScore(q, `${b.name}`, `${b.alt} ${c.title} ${(b.tags ?? []).join(" ")}`) -
                    relevanceScore(q, `${a.name}`, `${a.alt} ${c.title} ${(a.tags ?? []).join(" ")}`),
                ),
              }
            : c,
        )
        .filter((c) => c.items.length > 0)
    );
  }, [query, aiSkus, activeCat, activeThemeMatch, categories]);

  // "Did you mean…?" when a typed search finds nothing.
  const didYouMean = useMemo(() => {
    const q = query.trim();
    if (!q || aiSkus || resultCountOf(filtered) > 0) return null;
    return suggestQuery(
      q,
      categories.flatMap((c) => [c.title, ...c.items.map((i) => `${i.name} ${i.alt}`)]),
    );
  }, [query, aiSkus, filtered, categories]);

  const resultCount = useMemo(() => filtered.reduce((n, c) => n + c.items.length, 0), [filtered]);

  // Remember typed searches that found nothing (shown to the admin in
  // /admin/items). Waits until typing stopped, once per query per visit,
  // fire-and-forget — a failure here must never affect the catalog.
  const loggedMisses = useRef(new Set<string>());
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || aiSkus || activeTheme || resultCount > 0 || categories.length === 0) return;
    if (loggedMisses.current.has(q)) return;
    const t = setTimeout(() => {
      loggedMisses.current.add(q);
      void Promise.resolve(supabase.rpc("log_catalog_search_miss" as never, { _query: q } as never)).catch(
        () => {},
      );
    }, 1800);
    return () => clearTimeout(t);
  }, [query, aiSkus, activeTheme, resultCount, categories.length]);

  const doAiSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setAiLoading(true);
    setActiveCat("all");
    try {
      const { skus } = await runSmartSearch({ data: { query: q } });
      setAiSkus(new Set(skus));
    } catch {
      setAiSkus(null);
    } finally {
      setAiLoading(false);
    }
  };

  const clearSearch = () => {
    setAiSkus(null);
    setQuery("");
  };

  const toggleCart = (it: Item) => {
    if (inCart.has(it.sku)) {
      remove(it.sku);
    } else {
      add({
        id: it.sku,
        sku: it.sku,
        name: it.name || it.alt,
        price: it.price,
        image_url: it.img || null,
        description: it.description,
      });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-cream">
      <Header />

      {/* Hero — full-bleed rotating photo strip (edge to edge, not a small
          side box) with the title overlaid, per explicit request. Only
          child-lifestyle photos (hasHand-flagged items) ever appear here —
          see inspirationImages above. */}
      <section className="relative w-full h-[300px] md:h-[420px] overflow-hidden border-b border-primary/10">
        {inspirationImages.length > 0 ? (
          <>
            <AnimatePresence mode="wait">
              <motion.img
                key={inspoIdx}
                src={inspirationImages[inspoIdx]}
                alt="אביזר מהקטלוג בשימוש עם ילד בסטודיו"
                initial={{ opacity: 0, scale: 1.05 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.02 }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0 w-full h-full object-cover"
              />
            </AnimatePresence>
            <div className="absolute inset-0 bg-gradient-to-t from-[#2d3d2b]/85 via-[#2d3d2b]/35 to-[#2d3d2b]/10" />

            {inspirationImages.length > 1 && (
              <div className="absolute top-5 inset-x-0 flex items-center justify-center gap-1.5 z-10">
                {inspirationImages.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all duration-500 ${i === inspoIdx ? "w-6 bg-white" : "w-1.5 bg-white/50"}`}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-blush/40 to-cream" />
        )}

        <div className="absolute inset-0 flex items-end">
          <div className="container-page pb-8 md:pb-10 text-center md:text-right w-full">
            <div
              className={`text-xs tracking-[0.35em] uppercase mb-3 ${inspirationImages.length > 0 ? "text-white/80" : "text-forest/70"}`}
            >
              Rental Catalog
            </div>
            <h1
              className={`font-display text-4xl sm:text-5xl md:text-6xl mb-3 ${inspirationImages.length > 0 ? "text-white" : "text-primary"}`}
            >
              קטלוג אביזרים להשכרה לצילום
            </h1>
            <p
              className={`max-w-xl md:mx-0 mx-auto ${inspirationImages.length > 0 ? "text-white/85" : "text-muted-foreground"}`}
            >
              {allItems.length}+ אביזרים · {categories.length} קטגוריות · מינימום הזמנה {MIN_PROPS_ORDER} ₪
            </p>
            <p
              className={`mt-2 inline-block rounded-full px-3 py-1 text-xs ${inspirationImages.length > 0 ? "bg-white/20 text-white" : "bg-[#f5d5cf]/70 text-[#2d3d2b]"}`}
            >
              <ColorHeart kind="bot" /> צבירה לכולן: 10% מכל הזמנה חוזרים אלייך כקרדיט להזמנה הבאה
            </p>
          </div>
        </div>
      </section>

      <section className="container-page py-10 flex-1">
        <div className="grid lg:grid-cols-[1fr_340px] gap-8 items-start">
          {/* MAIN */}
          <div className="min-w-0">
            {/* Date picker — must choose to see live availability per item */}
            <div className="bg-[#f5d5cf] rounded-3xl border border-primary/10 p-5 mb-4 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <CalendarDays className="h-4 w-4 text-primary" />
                <div className="text-sm font-semibold text-primary">
                  בחרי תאריך ושעת איסוף והחזרה כדי לראות זמינות חיה
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <label className="text-xs text-primary/80">
                    מתאריך
                    <input
                      type="date"
                      min={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" })}
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="mt-1 w-full min-w-0 h-11 px-3 rounded-full bg-white border border-primary/15 text-sm"
                    />
                  </label>
                  <label className="text-xs text-primary/80">
                    שעת איסוף
                    <input
                      type="time"
                      max={PROPS_LATEST_HANDOFF}
                      value={timeFrom}
                      onChange={(e) => setTimeFrom(e.target.value)}
                      className="mt-1 w-[104px] sm:w-[110px] h-11 px-3 rounded-full bg-white border border-primary/15 text-sm"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <label className="text-xs text-primary/80">
                    עד תאריך
                    <input
                      type="date"
                      min={dateFrom || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" })}
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="mt-1 w-full min-w-0 h-11 px-3 rounded-full bg-white border border-primary/15 text-sm"
                    />
                  </label>
                  <label className="text-xs text-primary/80">
                    שעת החזרה
                    <input
                      type="time"
                      max={PROPS_LATEST_HANDOFF}
                      value={timeTo}
                      onChange={(e) => setTimeTo(e.target.value)}
                      className="mt-1 w-[104px] sm:w-[110px] h-11 px-3 rounded-full bg-white border border-primary/15 text-sm"
                    />
                  </label>
                </div>
              </div>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom("");
                    setDateTo("");
                    setAvailability(null);
                  }}
                  className="mt-2 h-9 px-4 rounded-full bg-white border border-primary/15 text-xs text-primary hover:bg-cream"
                >
                  ניקוי תאריכים
                </button>
              )}
              <p className="text-[11px] text-primary/70 mt-2">
                💡 חישוב מחיר לפי 24 שעות מרגע האיסוף · {PROPS_HANDOFF_NOTE} · חובה לעדכן לפני איחור בהחזרה.
                {availLoading && " · בודקת זמינות…"}
                {availability &&
                  !availLoading &&
                  ` · ${Object.values(availability).filter((a) => a.available > 0).length} פריטים זמינים בתאריכים אלה`}
              </p>
            </div>

            {/* Search */}
            <div className="bg-card rounded-3xl border border-primary/10 p-5 mb-6 shadow-sm">
              <div className="flex gap-2 items-center">
                <div className="flex-1 relative">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary/50" />
                  <input
                    type="search"
                    className="w-full h-12 pr-10 pl-4 rounded-full bg-cream/60 border border-primary/10 text-sm outline-none focus:border-primary/40"
                    placeholder='חיפוש חכם: "משהו ורוד לניו-בורן", "כובע סרוג", מק״ט…'
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      if (aiSkus) setAiSkus(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") doAiSearch();
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={doAiSearch}
                  disabled={aiLoading || !query.trim()}
                  className="h-12 px-5 rounded-full bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 disabled:opacity-40 flex items-center gap-2"
                >
                  <Sparkles className="h-4 w-4" />
                  {aiLoading ? "מחפשת…" : "חיפוש חכם"}
                </button>
                {(aiSkus || query) && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    className="h-12 w-12 rounded-full border border-primary/15 text-primary/70 hover:bg-cream flex items-center justify-center"
                    aria-label="נקה חיפוש"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              {(aiSkus || query.trim() || activeTheme) && (
                <div className="mt-3 text-xs text-forest/70">
                  {resultCount > 0
                    ? `${aiSkus ? "✨ תוצאות חיפוש חכם" : "תוצאות חיפוש"}: ${resultCount} פריטים`
                    : "לא נמצאו אביזרים מתאימים."}
                  {resultCount === 0 && didYouMean && (
                    <>
                      {" "}
                      התכוונת ל
                      <button
                        type="button"
                        className="underline font-medium text-primary mx-1"
                        onClick={() => setQuery(didYouMean)}
                      >
                        {didYouMean}
                      </button>
                      ?
                    </>
                  )}
                  {resultCount === 0 && (
                    <>
                      {" "}
                      {query.trim() && (
                        <button
                          type="button"
                          className="underline mx-1"
                          onClick={doAiSearch}
                        >
                          נסי חיפוש חכם
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Category chips */}
              <div className="flex flex-wrap gap-2 mt-4">
                <Chip active={activeCat === "all"} onClick={() => setActiveCat("all")}>
                  הכל
                </Chip>
                {categories.map((c) => (
                  <Chip
                    key={c.title}
                    active={activeCat === c.title}
                    onClick={() => setActiveCat(c.title)}
                  >
                    {c.title}
                  </Chip>
                ))}
              </div>
            </div>

            {/* Grid by category */}
            {filtered.length === 0 && catalogStatus.isError && (
              <div className="rounded-3xl bg-card border border-primary/10 p-16 text-center text-muted-foreground">
                לא הצלחנו לטעון את האביזרים כרגע.{" "}
                <button type="button" onClick={() => catalogStatus.retry()} className="underline text-primary">
                  לנסות שוב
                </button>
              </div>
            )}
            {filtered.length === 0 && !catalogStatus.isError && catalogStatus.isLoading && (
              <div className="rounded-3xl bg-card border border-primary/10 p-16 text-center text-muted-foreground">
                טוענת את האביזרים…
              </div>
            )}
            {filtered.length === 0 && !catalogStatus.isError && !catalogStatus.isLoading && (
              <div className="rounded-3xl bg-card border border-primary/10 p-16 text-center text-muted-foreground">
                לא נמצאו פריטים בחיפוש. נסו ניסוח אחר או נקו את החיפוש.
              </div>
            )}

            {filtered.map((cat) => (
              <div key={cat.title} className="mb-10">
                <div className="flex items-baseline justify-between mb-4">
                  <h2 className="font-display text-2xl text-primary">{cat.title}</h2>
                  <span className="text-xs text-forest/60 tracking-wider">
                    {cat.items.length} פריטים
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {cat.items.map((it) => {
                    const inspiration = !!it.hasHand;
                    const selected = inCart.has(it.sku);
                    const availInfo = availability?.[it.sku];
                    const unavailable =
                      !inspiration && availInfo != null && availInfo.available <= 0;
                    return (
                      <div
                        key={it.sku}
                        className={
                          "group relative rounded-2xl overflow-hidden border bg-card transition-all " +
                          (inspiration
                            ? "col-span-2 border-dashed border-primary/25"
                            : unavailable
                              ? "border-primary/10 opacity-60"
                              : selected
                                ? "border-primary shadow-lg -translate-y-0.5"
                                : "border-primary/10 hover:border-primary/30 hover:shadow-md")
                        }
                      >
                        <button
                          type="button"
                          className="block w-full relative overflow-hidden"
                          onClick={() => setLightbox(it)}
                          aria-label={`הגדל תמונה של ${it.name || it.sku}`}
                        >
                          {it.img ? (
                            <PropInspirationImage
                              src={it.img}
                              alt={it.alt}
                              shots={mergedInspiration(it.sku, remoteInspiration.data)}
                              grayscale={unavailable}
                              className={
                                (inspiration
                                  ? "h-56 md:h-64 object-contain bg-cream"
                                  : "h-40 object-cover") +
                                " w-full transition-transform duration-500 group-hover:scale-105"
                              }
                            />
                          ) : (
                            <div className="h-40 flex items-center justify-center text-xs text-muted-foreground bg-cream">
                              אין תמונה
                            </div>
                          )}
                          <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity bg-primary/10 flex items-center justify-center">
                            <ZoomIn className="h-6 w-6 text-white drop-shadow-lg" />
                          </div>
                          {inspiration && (
                            <span className="absolute bottom-2 right-2 bg-primary/90 text-primary-foreground text-[10px] tracking-widest uppercase px-2 py-1 rounded-full">
                              להשראה בלבד
                            </span>
                          )}
                          {unavailable && (
                            <span className="absolute top-2 right-2 bg-destructive text-destructive-foreground text-[10px] tracking-widest uppercase px-2 py-1 rounded-full font-semibold">
                              תפוס בתאריך שנבחר
                            </span>
                          )}
                          {!inspiration && !unavailable && availInfo && availInfo.available > 0 && (
                            <span className="absolute top-2 right-2 bg-forest/90 text-white text-[10px] tracking-widest uppercase px-2 py-1 rounded-full">
                              זמין
                            </span>
                          )}
                        </button>

                        {!inspiration && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleWishlist({
                                id: it.sku,
                                sku: it.sku,
                                name: it.name || it.alt,
                                price: it.price,
                                image_url: it.img || null,
                              });
                            }}
                            className={
                              "absolute top-2 left-2 h-8 w-8 rounded-full flex items-center justify-center transition-colors " +
                              (isWished(it.sku)
                                ? "bg-peach-deep text-primary"
                                : "bg-white/80 text-primary/60 hover:text-primary")
                            }
                            aria-label={
                              isWished(it.sku)
                                ? `הסר מרשימת המשאלות: ${it.name}`
                                : `הוסף לרשימת המשאלות: ${it.name}`
                            }
                          >
                            <Heart className={"h-4 w-4" + (isWished(it.sku) ? " fill-current" : "")} />
                          </button>
                        )}

                        {!inspiration && (
                          <div className="p-3">
                           <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[10px] tracking-widest text-forest/60 uppercase">
                                מק״ט {it.sku}
                              </div>
                              {it.name && (
                                <div
                                  className="text-xs text-primary/85 truncate mt-1"
                                  title={it.name}
                                >
                                  {it.name}
                                </div>
                              )}
                              <div className="font-display text-peach-deep text-lg leading-none mt-1">
                                ₪{it.price}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleCart(it)}
                              disabled={unavailable}
                              className={
                                "h-9 w-9 rounded-full flex items-center justify-center shrink-0 transition-colors " +
                                (unavailable
                                  ? "bg-muted text-muted-foreground cursor-not-allowed"
                                  : selected
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-cream text-primary hover:bg-blush")
                              }
                              aria-label={
                                unavailable
                                  ? `${it.name} תפוס בתאריך שנבחר`
                                  : selected
                                    ? `הסר מהסל את ${it.name}`
                                    : `הוסף לסל ${it.name}`
                              }
                            >
                              {selected ? (
                                <Check className="h-4 w-4" />
                              ) : (
                                <Plus className="h-4 w-4" />
                              )}
                            </button>
                           </div>
                           {showDesc && it.description && (
                             <div
                               className="text-[11px] leading-snug text-primary/60 mt-2 line-clamp-2"
                               title={it.description}
                             >
                               {it.description}
                             </div>
                           )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* CART SIDEBAR */}
          <aside className="lg:sticky lg:top-24 bg-[#f5d5cf] text-[#2d3d2b] rounded-3xl p-6 shadow-xl border border-[#2d3d2b]/10">
            <div className="flex items-center gap-2 mb-1">
              <ShoppingBag className="h-4 w-4 text-[#2d3d2b]/70" />
              <div className="text-[#2d3d2b]/70 text-[11px] tracking-[0.3em] uppercase">
                My Order
              </div>
            </div>
            <h2 className="font-display text-2xl mb-4 text-[#2d3d2b]">הסל שלי</h2>

            {lines.length === 0 ? (
              <div className="text-[#2d3d2b]/60 text-sm py-8 text-center">
                לחצו על <Plus className="inline h-3 w-3 mx-1" /> ליד פריט כדי להוסיף לסל.
              </div>
            ) : (
              <div className="space-y-3 max-h-[46vh] overflow-y-auto pr-1 -mr-2">
                {lines.map((l) => (
                  <div
                    key={l.id}
                    className="flex gap-3 items-center bg-white/60 rounded-2xl p-2 pr-3"
                  >
                    <div className="h-12 w-12 rounded-xl overflow-hidden bg-white shrink-0">
                      {l.image_url && (
                        <img
                          src={l.image_url}
                          alt={l.name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm truncate text-[#2d3d2b]">{l.name}</div>
                      <div className="text-[10px] text-[#2d3d2b]/60 tracking-widest">
                        #{l.sku} · ₪{l.price}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(l.id)}
                      className="h-7 w-7 rounded-full bg-white/70 hover:bg-white flex items-center justify-center"
                      aria-label={`הסר את ${l.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="h-px bg-[#2d3d2b]/15 my-5" />
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-[#2d3d2b]/80">{count} פריטים</span>
              <span className="font-display text-3xl text-[#2d3d2b]">₪{subtotal.toFixed(0)}</span>
            </div>
            {subtotal > 0 && subtotal < MIN_PROPS_ORDER && (
              <p className="text-[#2d3d2b]/80 text-xs mt-2">
                מינימום {MIN_PROPS_ORDER} ₪ — הוסיפו ₪{(MIN_PROPS_ORDER - subtotal).toFixed(0)}.
              </p>
            )}
            <div className="relative mt-6">
              <span className="absolute -top-2.5 right-4 z-10 rounded-full bg-[#e8b4bc] px-3 py-0.5 text-[10px] font-semibold text-[#2d3d2b] shadow-sm">
                מומלץ
              </span>
              <Link to="/checkout" className="block">
                <button
                  type="button"
                  disabled={lines.length === 0 || subtotal < MIN_PROPS_ORDER}
                  className="w-full h-12 rounded-full bg-[#2d3d2b] text-[#f5d5cf] font-medium hover:bg-[#2d3d2b]/90 disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  המשך להזמנה
                </button>
              </Link>
              <p className="mt-1.5 text-center text-[11px] text-[#6b8a63]">
                שריון מיידי של הפריטים לתאריך שנבחר.
              </p>
            </div>
            <button
              type="button"
              disabled={lines.length === 0}
              onClick={() => setShowOrderForm(true)}
              className="w-full mt-4 h-11 rounded-full bg-white text-[#2d3d2b] font-medium border border-[#2d3d2b]/15 hover:bg-white/80 disabled:opacity-40 transition-colors flex items-center justify-center gap-2"
            >
              ✉️ שליחת הסל במייל ללא שריון
            </button>
            <p className="mt-1.5 text-center text-[11px] text-[#8b3a2a]/80 leading-relaxed">
              שימי לב: שליחה במייל אינה משריינת את הפריטים — הם עלולים להיתפס ולא להיות זמינים
              בתאריך שביקשת.
            </p>

            <Link
              to="/cart"
              className="block text-center text-xs text-[#2d3d2b]/60 mt-3 hover:text-[#2d3d2b]"
            >
              צפייה בסל המלא
            </Link>
          </aside>
        </div>
      </section>

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 bg-black/85 z-[200] flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-3xl max-h-[90vh] bg-card rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="absolute top-3 left-3 h-9 w-9 rounded-full bg-black/60 text-white flex items-center justify-center z-10"
              onClick={() => setLightbox(null)}
              aria-label="סגור"
            >
              <X className="h-4 w-4" />
            </button>
            <button
              className="absolute top-3 left-14 h-9 w-9 rounded-full bg-black/60 text-white flex items-center justify-center z-10 hover:bg-black/75 transition"
              onClick={() => downloadImage(lightbox.img, `${lightbox.sku || "item"}.jpg`)}
              aria-label="הורדת התמונה"
              title="הורדת התמונה"
            >
              <Download className="h-4 w-4" />
            </button>
            <img
              src={lightbox.img}
              alt={lightbox.alt}
              className="max-h-[75vh] w-auto mx-auto object-contain bg-black"
            />
            {!lightbox.hasHand && (
              <div className="p-4 flex items-center justify-between">
                <div>
                  <div className="text-[10px] tracking-widest text-forest/60 uppercase">
                    מק״ט {lightbox.sku}
                  </div>
                  <div className="font-display text-lg text-primary">
                    {lightbox.name || lightbox.alt}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="font-display text-peach-deep text-2xl">₪{lightbox.price}</div>
                  <button
                    type="button"
                    onClick={() => {
                      toggleCart(lightbox);
                      setLightbox(null);
                    }}
                    className="h-10 px-5 rounded-full bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90"
                  >
                    {inCart.has(lightbox.sku) ? "בסל" : "הוסף לסל"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Order form modal */}
      {showOrderForm && (
        <div
          className="fixed inset-0 bg-black/60 z-[210] flex items-start justify-center overflow-y-auto p-4"
          onClick={() => setShowOrderForm(false)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.agree) return;
              const skusText = lines.map((l) => `${l.sku} × ${l.quantity}`).join(", ");
              const body = [
                `👋 ${form.orderType} — Sweetbaby`,
                "",
                `סוג פנייה: ${form.orderType}`,
                `1. מייל: ${form.email}`,
                `2. שם: ${form.name}`,
                `3. טלפון: ${form.phone}`,
                `4. איך הגעת אלינו: ${form.referral}`,
                `5. מתי נתראה (תאריך + שעות איסוף): ${form.pickup}`,
                "",
                "6. מק״טים של האביזרים להשכרה:",
                skusText || "(אין)",
                "",
                "פירוט פריטים:",
                ...lines.map((l) => `• ${l.name} (מק״ט ${l.sku}) — ₪${l.price} × ${l.quantity}${l.description ? `\n   ${l.description}` : ""}`),
                `סה״כ: ₪${subtotal.toFixed(0)}`,
                "",
                `7. אופן תשלום: ${form.payment}`,
                `8. סכום: ${form.amount}`,
                `9. אישור כללי השכרה: ${form.agree ? "כן, אני מאשרת" : "לא"}`,
                `11. הצעה לשיפור: ${form.suggestion || "—"}`,
              ].join("\n");
              const url = `https://mail.google.com/mail/?view=cm&fs=1&to=m0548529277@gmail.com&su=${encodeURIComponent(`${form.orderType} — Sweetbaby`)}&body=${encodeURIComponent(body)}`;
              window.open(url, "_blank", "noopener,noreferrer");
              setShowOrderForm(false);
            }}
            className="relative w-full max-w-2xl my-8 bg-cream rounded-3xl p-6 md:p-8 shadow-2xl border border-primary/10"
          >
            <button
              type="button"
              onClick={() => setShowOrderForm(false)}
              className="absolute top-4 left-4 h-9 w-9 rounded-full bg-white text-primary flex items-center justify-center border border-primary/10"
              aria-label="סגור"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="text-center mb-6">
              <div className="text-xs tracking-[0.3em] uppercase text-forest/70 mb-2">
                Rental Order
              </div>
              <h3 className="font-display text-3xl text-primary">הזמנת אביזרים</h3>
              <p className="text-sm text-muted-foreground mt-2">
                👋 מלאי את הפרטים ונשלח את ההזמנה למייל של הסטודיו.
              </p>
            </div>

            <div className="space-y-3 text-right">
              <Field label="סוג פנייה *">
                <select
                  value={form.orderType}
                  onChange={(e) => setForm({ ...form, orderType: e.target.value })}
                  className="input-field"
                >
                  <option>הזמנת אביזרים</option>
                  <option>איסוף אביזרים</option>
                  <option>החזרת אביזרים</option>
                </select>
              </Field>
              <Field label="1. מייל">
                <input
                  type="email"
                  list="email-suggest-rental-catalog-modal"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="input-field"
                />
                <EmailDatalist id="email-suggest-rental-catalog-modal" value={form.email} />
              </Field>
              <Field label="2. שם *">
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="input-field"
                />
              </Field>
              <Field label="3. טלפון *">
                <input
                  required
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="input-field"
                />
              </Field>
              <Field label="4. איך הגעת אלינו? 📍">
                <input
                  value={form.referral}
                  onChange={(e) => setForm({ ...form, referral: e.target.value })}
                  className="input-field"
                  placeholder="חברה, אינסטגרם, גוגל…"
                />
              </Field>
              <Field label="5. מתי נתראה? (תאריך + טווח שעות איסוף)">
                <input
                  value={form.pickup}
                  onChange={(e) => setForm({ ...form, pickup: e.target.value })}
                  className="input-field"
                  placeholder="לדוגמה: 20.7 בין 10:00–12:00"
                />
              </Field>

              <div className="rounded-2xl bg-white/70 border border-primary/10 p-4 text-xs text-forest/80 leading-relaxed">
                <b>6. מק״טים של האביזרים להשכרה</b> (ממולא אוטומטית מהסל):
                <div className="mt-2 font-mono text-primary">
                  {lines.length
                    ? lines.map((l) => `${l.sku} × ${l.quantity}`).join(", ")
                    : "— אין פריטים בסל —"}
                </div>
                <ul className="list-disc pr-5 mt-3 space-y-1">
                  <li>מינימום להזמנה: {MIN_PROPS_ORDER} ₪.</li>
                  <li>איסוף והחזרה תוך 24 שעות — כל יום נוסף מחויב בעלות השכרה נוספת.</li>
                  <li>{PROPS_HANDOFF_NOTE}.</li>
                  <li>האביזרים באחריות מלאה של השוכר — נזק יחויב לפי מחיר מלא.</li>
                  <li>יש להחזיר נקי ובמצב טוב.</li>
                </ul>
              </div>

              <Field label="7. איך את משלמת?">
                <select
                  value={form.payment}
                  onChange={(e) => setForm({ ...form, payment: e.target.value })}
                  className="input-field"
                >
                  <option>מזומן במקום</option>
                  <option>העברה</option>
                  <option>BIT / PAYBOX</option>
                </select>
              </Field>
              <Field label="8. מה הסכום?">
                <input
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="input-field"
                  placeholder={`מוצע: ₪${subtotal.toFixed(0)}`}
                />
              </Field>

              <label className="flex items-start gap-2 text-sm text-forest/80 bg-white/70 border border-primary/10 rounded-2xl p-3">
                <input
                  type="checkbox"
                  checked={form.agree}
                  onChange={(e) => setForm({ ...form, agree: e.target.checked })}
                  className="mt-1"
                  required
                />
                <span>
                  9. אני מאשרת כי קראתי בעיון את כללי השכרת האביזרים, מחירי ההשכרה והמדיניות, ואני
                  מסכימה לפעול לפיהם במלואם.*
                </span>
              </label>

              <Field label="11. יש לך הצעה לשיפור? (לא חובה)">
                <textarea
                  value={form.suggestion}
                  onChange={(e) => setForm({ ...form, suggestion: e.target.value })}
                  className="w-full min-h-[80px] px-4 py-3 rounded-2xl bg-white/85 border border-primary/15 text-sm outline-none focus:border-primary/40"
                />
              </Field>

              <div className="text-[11px] text-forest/60 text-center pt-2">
                10. לכל שאלה: 054-8529277 · m0548529277@gmail.com
              </div>
            </div>

            <button
              type="submit"
              disabled={!form.agree || lines.length === 0}
              className="w-full mt-6 h-12 rounded-full bg-primary text-primary-foreground font-medium hover:bg-primary/90 disabled:opacity-40 transition-colors"
            >
              ✉️ שליחת ההזמנה למייל
            </button>
          </form>
        </div>
      )}

      {/* Inline order form section — always visible on page */}
      <section id="order-form" className="max-w-4xl mx-auto px-6 md:px-10 py-16">
        <div className="text-center mb-8">
          <div className="text-xs tracking-[0.3em] uppercase text-forest/70 mb-2">
            Rental Order Form
          </div>
          <h2 className="font-display text-4xl md:text-5xl text-primary">טופס הזמנת אביזרים</h2>
          <p className="text-sm text-muted-foreground mt-3 max-w-xl mx-auto">
            👋 ברוכות הבאות! מלאי את כל הפרטים למטה — ההזמנה תישלח ישירות למייל של הסטודיו
            <br />
            (המק״טים ממולאים אוטומטית מהסל שבחרת).
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!form.agree) return;
            const skusText = lines.map((l) => `${l.sku} × ${l.quantity}`).join(", ");
            const body = [
              `👋 ${form.orderType} — Sweetbaby`,
              "",
              `סוג פנייה: ${form.orderType}`,
              `1. מייל: ${form.email}`,
              `2. שם: ${form.name}`,
              `3. טלפון: ${form.phone}`,
              `4. איך הגעת אלינו: ${form.referral}`,
              `5. מתי נתראה (תאריך + שעות איסוף): ${form.pickup}`,
              "",
              "6. מק״טים של האביזרים להשכרה:",
              skusText || "(אין)",
              "",
              "פירוט פריטים:",
              ...lines.map((l) => `• ${l.name} (מק״ט ${l.sku}) — ₪${l.price} × ${l.quantity}${l.description ? `\n   ${l.description}` : ""}`),
              `סה״כ: ₪${subtotal.toFixed(0)}`,
              "",
              `7. אופן תשלום: ${form.payment}`,
              `8. סכום: ${form.amount}`,
              `9. אישור כללי השכרה: ${form.agree ? "כן, אני מאשרת" : "לא"}`,
              `11. הצעה לשיפור: ${form.suggestion || "—"}`,
            ].join("\n");
            const url = `https://mail.google.com/mail/?view=cm&fs=1&to=m0548529277@gmail.com&su=${encodeURIComponent(`${form.orderType} — Sweetbaby`)}&body=${encodeURIComponent(body)}`;
            window.open(url, "_blank", "noopener,noreferrer");
          }}
          className="bg-cream rounded-3xl p-6 md:p-10 shadow-xl border border-primary/10 space-y-4 text-right"
        >
          <Field label="סוג פנייה *">
            <select
              value={form.orderType}
              onChange={(e) => setForm({ ...form, orderType: e.target.value })}
              className="input-field"
            >
              <option>הזמנת אביזרים</option>
              <option>איסוף אביזרים</option>
              <option>החזרת אביזרים</option>
            </select>
          </Field>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="1. מייל">
              <input
                type="email"
                list="email-suggest-rental-catalog-inline"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="input-field"
              />
              <EmailDatalist id="email-suggest-rental-catalog-inline" value={form.email} />
            </Field>
            <Field label="2. שם *">
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input-field"
              />
            </Field>
            <Field label="3. טלפון *">
              <input
                required
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="input-field"
              />
            </Field>
            <Field label="4. איך הגעת אלינו? 📍">
              <input
                value={form.referral}
                onChange={(e) => setForm({ ...form, referral: e.target.value })}
                className="input-field"
                placeholder="חברה, אינסטגרם, גוגל…"
              />
            </Field>
          </div>

          <Field label="5. מתי נתראה? (תאריך + טווח שעות איסוף)">
            <input
              value={form.pickup}
              onChange={(e) => setForm({ ...form, pickup: e.target.value })}
              className="input-field"
              placeholder="לדוגמה: 20.7 בין 10:00–12:00"
            />
          </Field>

          <div className="rounded-2xl bg-white/70 border border-primary/10 p-4 text-xs text-forest/80 leading-relaxed">
            <b>6. מק״טים של האביזרים להשכרה</b> (ממולא אוטומטית מהסל):
            <div className="mt-2 font-mono text-primary text-sm">
              {lines.length
                ? lines.map((l) => `${l.sku} × ${l.quantity}`).join(", ")
                : "— אין פריטים בסל, הוסיפי פריטים מהקטלוג —"}
            </div>
            <div className="mt-4 font-semibold">כללי השכרת אביזרים:</div>
            <ul className="list-disc pr-5 mt-2 space-y-1">
              <li>מינימום להזמנה: {MIN_PROPS_ORDER} ₪.</li>
              <li>איסוף והחזרה תוך 24 שעות — כל יום נוסף מחויב בעלות השכרה נוספת.</li>
                  <li>{PROPS_HANDOFF_NOTE}.</li>
              <li>האביזרים באחריות מלאה של השוכר — נזק יחויב לפי מחיר מלא.</li>
              <li>יש להחזיר נקי ובמצב טוב.</li>
            </ul>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <Field label="7. איך את משלמת?">
              <select
                value={form.payment}
                onChange={(e) => setForm({ ...form, payment: e.target.value })}
                className="input-field"
              >
                <option>מזומן במקום</option>
                <option>העברה</option>
                <option>BIT / PAYBOX</option>
              </select>
            </Field>
            <Field label="8. מה הסכום?">
              <input
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="input-field"
                placeholder={`מוצע: ₪${subtotal.toFixed(0)}`}
              />
            </Field>
          </div>

          <label className="flex items-start gap-2 text-sm text-forest/80 bg-white/70 border border-primary/10 rounded-2xl p-3">
            <input
              type="checkbox"
              checked={form.agree}
              onChange={(e) => setForm({ ...form, agree: e.target.checked })}
              className="mt-1"
              required
            />
            <span>
              9. אני מאשרת כי קראתי בעיון את כללי השכרת האביזרים, מחירי ההשכרה והמדיניות, ואני
              מסכימה לפעול לפיהם במלואם. *
            </span>
          </label>

          <Field label="11. יש לך הצעה לשיפור? (לא חובה)">
            <textarea
              value={form.suggestion}
              onChange={(e) => setForm({ ...form, suggestion: e.target.value })}
              className="w-full min-h-[100px] px-4 py-3 rounded-2xl bg-white/85 border border-primary/15 text-sm outline-none focus:border-primary/40"
            />
          </Field>

          <div className="text-[11px] text-forest/60 text-center pt-2">
            10. לכל שאלה: 054-8529277 · m0548529277@gmail.com
          </div>

          <button
            type="submit"
            disabled={!form.agree || lines.length === 0}
            className="w-full mt-2 py-4 rounded-full bg-primary text-primary-foreground font-medium text-base hover:bg-primary/90 disabled:opacity-40 transition-colors"
          >
            ✉️ שליחת ההזמנה למייל
          </button>
          {lines.length === 0 && (
            <p className="text-center text-xs text-muted-foreground">
              הוסיפי לפחות פריט אחד מהקטלוג כדי לשלוח את ההזמנה.
            </p>
          )}
        </form>
      </section>

      {showInspo && inspirationImages.length > 0 && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowInspo(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[88vh] overflow-y-auto bg-cream rounded-3xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl text-primary">השראות מהסטודיו</h3>
              <button
                type="button"
                aria-label="סגירה"
                onClick={() => setShowInspo(false)}
                className="h-9 w-9 rounded-full hover:bg-primary/10 flex items-center justify-center text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {inspirationImages.map((src, i) => (
                <img
                  key={`${src}-${i}`}
                  src={src}
                  alt="השראה מהסטודיו"
                  loading="lazy"
                  className="w-full aspect-square object-cover rounded-2xl"
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Plain links to the category pages (their own URLs, for people and for search engines). */}
      <nav aria-label="קטגוריות אביזרים" className="container-page pb-10 -mt-2">
        <h2 className="font-display text-xl text-primary mb-3">אביזרים לפי קטגוריה</h2>
        <ul className="flex flex-wrap gap-2">
          {PROP_CATEGORY_PAGES.map((p) => (
            <li key={p.slug}>
              <Link
                to="/props/$slug"
                params={{ slug: p.slug }}
                className="inline-block rounded-full bg-white border border-black/5 px-4 py-2 text-sm hover:border-primary/40"
              >
                {p.title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <Footer />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="text-xs text-forest/70 mb-1">{label}</div>
      {children}
    </label>
  );
}

function Chip({
  children,
  active,
  onClick,
}: {
  children: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "px-4 h-8 rounded-full text-xs whitespace-nowrap transition-colors " +
        (active
          ? "bg-primary text-primary-foreground"
          : "bg-cream text-primary/80 hover:bg-blush border border-primary/10")
      }
    >
      {children}
    </button>
  );
}
