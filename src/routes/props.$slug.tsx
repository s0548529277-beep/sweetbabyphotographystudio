import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { ProductImage } from "@/components/ProductImage";
import { supabase } from "@/integrations/supabase/client";
import { absoluteImageUrl } from "@/lib/images";
import { PROP_CATEGORY_PAGES, findPropCategoryPage, propFaq } from "@/lib/prop-category-pages";

const SITE = "https://sweetbabyphoto.shop";

type PropRow = { id: string; name: string; sku: string; price: number | string; image_url: string | null };

export const Route = createFileRoute("/props/$slug")({
  // Read on the SERVER so the first HTML already holds the real items, title and structured data.
  loader: async ({ params }) => {
    const page = findPropCategoryPage(params.slug);
    if (!page) throw notFound();
    const { data, error } = await supabase
      .from("items")
      .select("id, name, sku, price, image_url, categories!inner(name)")
      .eq("categories.name", page.categoryName)
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .limit(300);
    if (error) return { items: [] as PropRow[] };
    const items: PropRow[] = (data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      sku: r.sku,
      price: r.price,
      image_url: r.image_url,
    }));
    return { items };
  },
  head: ({ loaderData, params }) => {
    const page = findPropCategoryPage(params.slug);
    const canonical = `${SITE}/props/${params.slug}`;
    if (!page) return { meta: [{ title: "אביזרים להשכרה | סוויט בייבי" }], links: [{ rel: "canonical", href: canonical }] };
    const items = loaderData?.items ?? [];
    const title = `${page.title} | סוויט בייבי`;
    const firstImage = absoluteImageUrl(items.find((i) => i.image_url)?.image_url);
    const faq = propFaq();
    const meta: Array<Record<string, string>> = [
      { title },
      { name: "description", content: page.description },
      { name: "keywords", content: page.keywords },
      { property: "og:title", content: title },
      { property: "og:description", content: page.description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: canonical },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: page.description },
    ];
    if (firstImage) meta.push({ property: "og:image", content: firstImage }, { name: "twitter:image", content: firstImage });
    return {
      meta,
      links: [{ rel: "canonical", href: canonical }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: page.h1,
            description: page.description,
            url: canonical,
            inLanguage: "he",
            isPartOf: { "@type": "WebSite", name: "Sweetbaby", url: SITE },
            mainEntity: {
              "@type": "ItemList",
              numberOfItems: items.length,
              itemListElement: items.slice(0, 30).map((it, i) => ({
                "@type": "ListItem",
                position: i + 1,
                url: `${SITE}/items/${it.id}`,
                name: it.name,
              })),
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
              { "@type": "ListItem", position: 3, name: page.h1, item: canonical },
            ],
          }),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faq.map((f) => ({
              "@type": "Question",
              name: f.q,
              acceptedAnswer: { "@type": "Answer", text: f.a },
            })),
          }),
        },
      ],
    };
  },
  component: PropCategoryPage,
  notFoundComponent: () => (
    <div className="min-h-screen flex flex-col bg-[#f6f1ec]" dir="rtl">
      <Header />
      <div className="container-page py-24 text-center flex-1">
        <h1 className="font-display text-4xl mb-3">הקטגוריה לא נמצאה</h1>
        <Link to="/rental-catalog" className="underline">חזרה לקטלוג האביזרים</Link>
      </div>
      <Footer />
    </div>
  ),
});

function PropCategoryPage() {
  const { slug } = Route.useParams();
  const { items } = Route.useLoaderData();
  const page = findPropCategoryPage(slug)!;
  const faq = propFaq();
  const others = PROP_CATEGORY_PAGES.filter((p) => p.slug !== slug);

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f1ec]" dir="rtl">
      <Header />
      <main className="container-page py-12 flex-1 max-w-6xl mx-auto">
        <nav className="text-xs text-muted-foreground flex items-center gap-1.5 mb-6" aria-label="מיקום באתר">
          <Link to="/" className="hover:text-foreground">בית</Link>
          <span aria-hidden="true">›</span>
          <Link to="/rental-catalog" className="hover:text-foreground">קטלוג אביזרים</Link>
          <span aria-hidden="true">›</span>
          <span className="text-foreground">{page.short}</span>
        </nav>

        <header className="mb-8 max-w-3xl">
          <h1 className="font-display text-4xl md:text-5xl leading-tight text-primary mb-4">{page.h1}</h1>
          {page.intro.map((p, i) => (
            <p key={i} className="text-muted-foreground leading-relaxed mb-3">{p}</p>
          ))}
          <p className="mt-4 text-[11px] tracking-[0.2em] uppercase text-forest/70">
            {items.length} אביזרים · בית שמש
          </p>
        </header>

        {items.length > 0 ? (
          <section aria-label={page.h1} className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mb-12">
            {items.map((it) => (
              <Link
                key={it.id}
                to="/items/$id"
                params={{ id: it.id }}
                className="group rounded-2xl bg-white border border-black/5 overflow-hidden shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="aspect-square bg-[#efe6df]">
                  <ProductImage imageUrl={it.image_url} alt={it.name} />
                </div>
                <div className="p-3">
                  <h2 className="text-sm font-medium leading-snug text-foreground group-hover:text-primary line-clamp-2">
                    {it.name}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">₪{Number(it.price).toFixed(0)} ל-24 שעות</p>
                </div>
              </Link>
            ))}
          </section>
        ) : (
          <p className="mb-12 text-muted-foreground">
            האביזרים בקטגוריה הזו נטענים כרגע. אפשר לראות את כל הקטלוג בעמוד{" "}
            <Link to="/rental-catalog" className="underline">קטלוג האביזרים</Link>.
          </p>
        )}

        <section className="rounded-3xl bg-white border border-black/5 p-6 md:p-8 mb-8 shadow-sm">
          <h2 className="font-display text-2xl md:text-3xl text-primary mb-4">איך בוחרים נכון</h2>
          <ul className="space-y-3 text-sm">
            {page.tips.map((t) => (
              <li key={t} className="flex gap-2">
                <CheckCircle2 className="h-4 w-4 text-blush-deep shrink-0 mt-0.5" />
                <span className="text-muted-foreground leading-relaxed">{t}</span>
              </li>
            ))}
          </ul>
          {page.related.length > 0 && (
            <p className="mt-5 text-sm flex flex-wrap gap-x-5 gap-y-2">
              {page.related.map((r) => (
                <a key={r.to} href={r.to} className="text-primary underline underline-offset-4 hover:opacity-80">
                  {r.label}
                </a>
              ))}
            </p>
          )}
        </section>

        <section className="mb-10">
          <h2 className="font-display text-3xl text-primary mb-5">שאלות נפוצות</h2>
          <div className="space-y-4">
            {faq.map((f) => (
              <div key={f.q} className="rounded-2xl bg-white border border-black/5 p-5">
                <h3 className="font-display text-lg text-primary mb-1">{f.q}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.a}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl bg-white border border-black/5 p-8 text-center shadow-sm mb-10">
          <h2 className="font-display text-2xl md:text-3xl text-primary mb-3">מוכנים להזמין?</h2>
          <p className="text-muted-foreground max-w-xl mx-auto mb-6">
            אפשר לעבור על כל הקטלוג, להוסיף לעגלה ולבדוק זמינות לתאריכים שלכם.
          </p>
          <div className="flex flex-wrap gap-3 justify-center">
            <Link to="/rental-catalog">
              <Button className="rounded-full h-12 px-8 bg-[#f3c9bd] hover:bg-[#eab5a4] text-[#4a2a20] text-base font-medium">
                לקטלוג המלא
              </Button>
            </Link>
            <Link to="/studio-rental">
              <Button variant="outline" className="rounded-full h-12 px-8 border-primary/20 text-base">
                השכרת הסטודיו
              </Button>
            </Link>
          </div>
        </section>

        <nav aria-label="קטגוריות נוספות">
          <h2 className="font-display text-xl text-primary mb-3">עוד קטגוריות אביזרים</h2>
          <ul className="flex flex-wrap gap-2">
            {others.map((p) => (
              <li key={p.slug}>
                <Link
                  to="/props/$slug"
                  params={{ slug: p.slug }}
                  className="inline-block rounded-full bg-white border border-black/5 px-4 py-2 text-sm hover:border-primary/40"
                >
                  {p.short}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </main>
      <Footer />
    </div>
  );
}
