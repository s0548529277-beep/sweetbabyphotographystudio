import { createFileRoute, Link, useNavigate, notFound } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ProductImage } from "@/components/ProductImage";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart";
import { absoluteImageUrl, normalizeImageUrl } from "@/lib/images";
import { toast } from "sonner";
import { ChevronRight, ShoppingBag, Plus, Minus, Heart } from "lucide-react";
import { InspirationStrip } from "@/components/InspirationStrip";
import { OptionGate } from "@/components/OptionGate";
import { inspirationFor } from "@/lib/inspiration";
import { useWishlist } from "@/lib/wishlist";
import { propCategoryPageByName } from "@/lib/prop-category-pages";
import { heError } from "@/lib/he-errors";

const SITE = "https://sweetbabyphoto.shop";

// Short text for the search-result snippet (about 150 characters at most).
function snippet(text: string, max: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

export const Route = createFileRoute("/items/$id")({
  // The item is read on the SERVER so the page has its own title, description and structured data in the first HTML
  // (before this, all ~350 product pages shared the home page title and Google saw an empty skeleton).
  loader: async ({ params }) => {
    const { data, error } = await supabase
      .from("items")
      .select("*, categories(name)")
      .eq("id", params.id)
      .maybeSingle();
    if (error) {
      // A malformed id (not a uuid) is simply "not found"; any other error leaves the page to load it in the browser.
      if (error.code === "22P02") throw notFound();
      return { item: null };
    }
    if (!data) throw notFound();
    return { item: data };
  },
  head: ({ loaderData, params }) => {
    const canonical = `${SITE}/items/${params.id}`;
    const item = loaderData?.item;
    if (!item) {
      return { meta: [{ title: "אביזר להשכרה | סוויט בייבי" }], links: [{ rel: "canonical", href: canonical }] };
    }
    const image = absoluteImageUrl(item.image_url);
    const catPage = propCategoryPageByName(item.categories?.name);
    const title = `${item.name} — להשכרה לצילום בבית שמש | סוויט בייבי`;
    const base = item.description?.trim();
    const description = snippet(
      `${base ? `${item.name}: ${base}` : `${item.name} — אביזר להשכרה לצילומי ניו-בורן, גיל שנה וחלאקה`}. ₪${Number(item.price).toFixed(0)} ל-24 שעות, איסוף מהסטודיו בבית שמש.`,
      155,
    );
    const meta: Array<Record<string, string>> = [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "product" },
      { property: "og:url", content: canonical },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
    ];
    if (image) {
      meta.push({ property: "og:image", content: image }, { name: "twitter:image", content: image });
    }
    // A hidden item is not for search results.
    if (!item.active) meta.push({ name: "robots", content: "noindex, follow" });
    return {
      meta,
      links: [{ rel: "canonical", href: canonical }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Product",
            name: item.name,
            sku: item.sku,
            image,
            description: base || `${item.name} — אביזר להשכרה לצילומי ניו-בורן, גיל שנה וחלאקה בסטודיו Sweetbaby בבית שמש.`,
            category: item.categories?.name ?? undefined,
            url: canonical,
            offers: {
              "@type": "Offer",
              url: canonical,
              price: item.price,
              priceCurrency: "ILS",
              availability: item.active ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
              seller: { "@type": "Organization", name: "Sweetbaby", url: SITE },
            },
          }),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "בית", item: `${SITE}/` },
              { "@type": "ListItem", position: 2, name: "קטלוג אביזרים", item: `${SITE}/rental-catalog` },
              ...(catPage
                ? [
                    { "@type": "ListItem", position: 3, name: catPage.short, item: `${SITE}/props/${catPage.slug}` },
                    { "@type": "ListItem", position: 4, name: item.name, item: canonical },
                  ]
                : [{ "@type": "ListItem", position: 3, name: item.name, item: canonical }]),
            ],
          }),
        },
      ],
    };
  },
  component: ItemPage,
  errorComponent: ({ error }) => (
    <div className="min-h-screen flex items-center justify-center" dir="rtl">
      <div className="text-center">
        <p className="text-lg mb-2">שגיאה בטעינת הפריט</p>
        <p className="text-sm text-muted-foreground">{heError(error, "נסי לרענן את הדף או לנסות שוב בעוד רגע.")}</p>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="min-h-screen flex flex-col bg-[#f6f1ec]" dir="rtl">
      <Header />
      <div className="container-page py-24 text-center flex-1">
        <h1 className="font-display text-4xl mb-3">האביזר לא נמצא</h1>
        <p className="text-muted-foreground mb-6">ייתכן שהפריט הוסר מהקטלוג.</p>
        <Link to="/rental-catalog" className="underline">חזרה לקטלוג</Link>
      </div>
      <Footer />
    </div>
  ),
});

function ItemPage() {
  const { id } = Route.useParams();
  const loaded = Route.useLoaderData();
  const navigate = useNavigate();
  const { lines, add, remove, setQty } = useCart();
  const { has: isWished, toggle: toggleWishlist } = useWishlist();

  const item = useQuery({
    queryKey: ["item", id],
    // The server already read it: the first HTML carries the real content instead of a loading skeleton.
    initialData: loaded?.item ?? undefined,
    queryFn: async () => {
      const { data, error } = await supabase.from("items").select("*, categories(name)").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!data) throw notFound();
      return data;
    },
  });

  const line = lines.find((l) => l.id === id);
  const inCart = line?.quantity ?? 0;

  const combos = useQuery({
    queryKey: ["item-combos", id, item.data?.category_id],
    enabled: !!item.data?.category_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("items")
        .select("id, name, sku, price, image_url")
        .eq("category_id", item.data!.category_id as string)
        .neq("id", id)
        .limit(3);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (item.isLoading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#f6f1ec]" dir="rtl">
        <Header />
        <div className="container-page py-16 flex-1">
          <div className="grid md:grid-cols-2 gap-10">
            <div className="aspect-square rounded-3xl bg-[#efe6df] animate-pulse" />
            <div className="space-y-4">
              <div className="h-10 w-2/3 bg-[#efe6df] animate-pulse rounded" />
              <div className="h-4 w-1/3 bg-[#efe6df] animate-pulse rounded" />
              <div className="h-24 bg-[#efe6df] animate-pulse rounded" />
            </div>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  const it = item.data!;
  const itemCatPage = propCategoryPageByName((it as { categories?: { name: string } | null }).categories?.name);

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f1ec]" dir="rtl">
      <Header />

      <section className="container-page pt-8 pb-16 flex-1">
        {/* Breadcrumbs */}
        <nav className="text-xs text-muted-foreground flex items-center gap-1.5 mb-6">
          <Link to="/" className="hover:text-foreground">בית</Link>
          <ChevronRight className="h-3 w-3 rotate-180" />
          <Link to="/rental-catalog" className="hover:text-foreground">קטלוג</Link>
          <ChevronRight className="h-3 w-3 rotate-180" />
          {itemCatPage && (
            <>
              <Link to="/props/$slug" params={{ slug: itemCatPage.slug }} className="hover:text-foreground">{itemCatPage.short}</Link>
              <ChevronRight className="h-3 w-3 rotate-180" />
            </>
          )}
          <span className="text-foreground">{it.name}</span>
        </nav>

        <div className="grid md:grid-cols-2 gap-8 md:gap-12">
          {/* Image */}
          <div className="aspect-square rounded-3xl bg-[#efe6df] overflow-hidden border border-black/5">
            <ProductImage imageUrl={it.image_url} alt={it.name} fallbackClassName="h-16 w-16" />
          </div>

          {/* Details */}
          <div className="flex flex-col">
            {(it as any).categories?.name && (
              <div className="text-xs uppercase tracking-widest text-[#b98a7a] mb-2">
                {(it as any).categories.name}
              </div>
            )}
            <h1 className="font-display text-4xl md:text-5xl leading-tight tracking-tight">{it.name}</h1>

            <div className="mt-4 flex items-center gap-4 text-sm text-muted-foreground">
              <span>מק״ט <span className="font-mono text-foreground">{it.sku}</span></span>
            </div>

            <div className="mt-6 font-display text-4xl">₪{Number(it.price).toFixed(0)}</div>

            {it.description && (
              <p className="mt-6 text-base leading-relaxed text-foreground/80 whitespace-pre-line">
                {it.description}
              </p>
            )}

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              {inCart > 0 ? (
                <div className="inline-flex items-center gap-2 rounded-full bg-white border border-black/10 px-2 py-1.5">
                  <button
                    onClick={() => (inCart <= 1 ? remove(it.id) : setQty(it.id, inCart - 1))}
                    className="h-9 w-9 inline-flex items-center justify-center rounded-full hover:bg-[#f6f1ec]"
                    aria-label="הפחת"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center font-medium">{inCart}</span>
                  <button
                    onClick={() => setQty(it.id, inCart + 1)}
                    className="h-9 w-9 inline-flex items-center justify-center rounded-full hover:bg-[#f6f1ec]"
                    aria-label="הוסף"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <Button
                  onClick={() => {
                    add({ id: it.id, name: it.name, sku: it.sku, price: Number(it.price), image_url: normalizeImageUrl(it.image_url) });
                    toast.success(`${it.name} נוסף להזמנה`);
                  }}
                  className="h-12 rounded-full bg-[#f3c9bd] hover:bg-[#eab5a4] text-[#4a2a20] text-base font-medium px-8"
                >
                  <ShoppingBag className="h-4 w-4 ml-2" />
                  הוספה להזמנה
                </Button>
              )}

              <Button
                variant="outline"
                onClick={() => navigate({ to: "/cart" })}
                className="h-12 rounded-full px-8"
              >
                לצפייה בעגלה
              </Button>

              <Button
                variant="outline"
                onClick={() =>
                  toggleWishlist({
                    id: it.id,
                    sku: it.sku,
                    name: it.name,
                    price: Number(it.price),
                    image_url: normalizeImageUrl(it.image_url),
                  })
                }
                className="h-12 w-12 rounded-full p-0 shrink-0"
                aria-label={
                  isWished(it.id) ? "הסר מרשימת המשאלות" : "הוסף לרשימת המשאלות"
                }
              >
                <Heart className={"h-5 w-5" + (isWished(it.id) ? " fill-current text-[#eab5a4]" : "")} />
              </Button>
            </div>

            <div className="mt-10 pt-6 border-t border-black/5 text-xs text-muted-foreground leading-relaxed">
              המחיר להשכרה למשך יום הצילום. הזמנת אביזרים נחשבת להסכמה{" "}
              <Link to="/terms" className="underline hover:text-foreground">לתנאי השימוש</Link>.
            </div>
          </div>
        </div>

        <OptionGate option="site_inspiration" whileLoading>
          <InspirationStrip
            images={inspirationFor(it.sku)}
            title="כך זה נראה בצילומים"
            subtitle="השראה בלבד — הצילומים לא כלולים בהשכרה."
          />
        </OptionGate>

        {combos.data && combos.data.length > 0 && (
          <div className="mt-14 pt-10 border-t border-black/5">
            <h2 className="font-display text-2xl mb-5">שילובים מומלצים</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {combos.data.map((c) => (
                <Link
                  key={c.id}
                  to="/items/$id"
                  params={{ id: c.id }}
                  className="group rounded-2xl overflow-hidden bg-white border border-black/5 hover:border-black/15 transition-colors"
                >
                  <div className="aspect-square bg-[#efe6df]">
                    <ProductImage imageUrl={c.image_url} alt={c.name} fallbackClassName="h-10 w-10" />
                  </div>
                  <div className="p-3">
                    <div className="text-sm font-medium truncate">{c.name}</div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      ₪{Number(c.price).toFixed(0)}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>

      <Footer />
    </div>
  );
}
