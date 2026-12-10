import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { MIN_PROPS_ORDER } from "@/lib/order-limits";
import { findPropCategoryPage } from "@/lib/prop-category-pages";

const SITE = "https://sweetbabyphoto.shop";

export interface LandingData {
  /** Route path, e.g. "/chalaka-photography". */
  path: string;
  title: string;
  description: string;
  keywords: string;
  /** Plain text of the H1 (used for breadcrumbs and structured data). */
  h1Text: string;
  h1: ReactNode;
  eyebrow: string;
  intro: string;
  image: string;
  imageAlt: string;
  planTitle: string;
  plan: string[];
  guide?: { to: string; label: string };
  propsText: string;
  /** Slugs of /props/<slug> pages to link. */
  propSlugs: string[];
  faq: { q: string; a: string }[];
}

/** <head> of a landing page: meta, canonical, Service + FAQ + breadcrumb structured data. */
export function landingHead(d: LandingData) {
  const canonical = `${SITE}${d.path}`;
  const image = d.image.startsWith("http") ? d.image : `${SITE}${d.image}`;
  return {
    meta: [
      { title: d.title },
      { name: "description", content: d.description },
      { name: "keywords", content: d.keywords },
      { property: "og:site_name", content: "Sweetbaby" },
      { property: "og:locale", content: "he_IL" },
      { property: "og:title", content: d.title },
      { property: "og:description", content: d.description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: canonical },
      { property: "og:image", content: image },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: d.title },
      { name: "twitter:description", content: d.description },
      { name: "twitter:image", content: image },
    ],
    links: [{ rel: "canonical", href: canonical }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Service",
          name: d.h1Text,
          description: d.description,
          url: canonical,
          areaServed: { "@type": "City", name: "בית שמש" },
          provider: { "@type": "LocalBusiness", name: "Sweetbaby", url: SITE },
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: d.faq.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "בית", item: `${SITE}/` },
            { "@type": "ListItem", position: 2, name: d.h1Text, item: canonical },
          ],
        }),
      },
    ],
  };
}

export function PhotoshootLanding({ data }: { data: LandingData }) {
  const propPages = data.propSlugs
    .map((s) => findPropCategoryPage(s))
    .filter((p): p is NonNullable<typeof p> => !!p);
  const firstProps = propPages[0];

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f1ec]" dir="rtl">
      <Header />
      <main className="container-page py-12 flex-1 max-w-4xl mx-auto">
        <nav className="text-xs text-muted-foreground flex items-center gap-1.5 mb-6" aria-label="מיקום באתר">
          <Link to="/" className="hover:text-foreground">בית</Link>
          <span aria-hidden="true">›</span>
          <span className="text-foreground">{data.h1Text}</span>
        </nav>

        <header className="mb-8">
          <p className="text-xs tracking-[0.25em] uppercase text-forest/70 mb-3">{data.eyebrow}</p>
          <h1 className="font-display text-4xl md:text-5xl leading-tight text-primary mb-4">{data.h1}</h1>
          <p className="text-lg text-muted-foreground max-w-2xl leading-relaxed">{data.intro}</p>
        </header>

        <img
          src={data.image}
          alt={data.imageAlt}
          width={1200}
          height={640}
          className="w-full max-h-[420px] rounded-3xl object-cover mb-10 border border-black/5"
          loading="lazy"
          decoding="async"
        />

        <section className="mb-10" aria-labelledby="ways">
          <h2 id="ways" className="font-display text-3xl text-primary mb-5">שלוש דרכים לעשות את זה אצלנו</h2>
          <div className="grid md:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-white border border-black/5 p-5 shadow-sm flex flex-col">
              <h3 className="font-display text-xl text-primary mb-2">צילום עם מיכל סיבוני</h3>
              <p className="text-sm text-muted-foreground leading-relaxed mb-4 flex-1">
                משאירים פרטים בטופס קצר, ומיכל חוזרת אליכם במייל. אין מחירון באתר: ההצעה ניתנת בפנייה אישית.
              </p>
              <Link to="/studio-photography" hash="book-michal" className="text-sm text-primary underline underline-offset-4">
                לטופס הפנייה
              </Link>
            </div>
            <div className="rounded-2xl bg-white border border-black/5 p-5 shadow-sm flex flex-col">
              <h3 className="font-display text-xl text-primary mb-2">השכרת הסטודיו</h3>
              <p className="text-sm text-muted-foreground leading-relaxed mb-4 flex-1">
                חלל בוטיק בבית שמש עם תאורה ורקעים, לפי שעות: 180 ₪ לשעה הראשונה ו-100 ₪ לכל שעה נוספת. מצלמים בעצמכם או עם הצלם שלכם.
              </p>
              <Link to="/studio-rental" className="text-sm text-primary underline underline-offset-4">
                למחירון ולשריון
              </Link>
            </div>
            <div className="rounded-2xl bg-white border border-black/5 p-5 shadow-sm flex flex-col">
              <h3 className="font-display text-xl text-primary mb-2">השכרת אביזרים</h3>
              <p className="text-sm text-muted-foreground leading-relaxed mb-4 flex-1">
                מעל 400 אביזרים לצילום בסטודיו או בכל מקום אחר. מינימום הזמנה {MIN_PROPS_ORDER} ₪.
              </p>
              {firstProps ? (
                <Link to="/props/$slug" params={{ slug: firstProps.slug }} className="text-sm text-primary underline underline-offset-4">
                  {firstProps.short}
                </Link>
              ) : (
                <Link to="/rental-catalog" className="text-sm text-primary underline underline-offset-4">
                  לקטלוג
                </Link>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-3xl bg-white border border-black/5 p-6 md:p-8 mb-8 shadow-sm">
          <h2 className="font-display text-2xl md:text-3xl text-primary mb-4">{data.planTitle}</h2>
          <ul className="space-y-3 text-sm">
            {data.plan.map((t) => (
              <li key={t} className="flex gap-2">
                <CheckCircle2 className="h-4 w-4 text-blush-deep shrink-0 mt-0.5" />
                <span className="text-muted-foreground leading-relaxed">{t}</span>
              </li>
            ))}
          </ul>
          {data.guide && (
            <p className="mt-5 text-sm">
              <a href={data.guide.to} className="text-primary underline underline-offset-4 hover:opacity-80">
                {data.guide.label}
              </a>
            </p>
          )}
        </section>

        <section className="rounded-3xl bg-white border border-black/5 p-6 md:p-8 mb-8 shadow-sm">
          <h2 className="font-display text-2xl md:text-3xl text-primary mb-4">אביזרים לצילום</h2>
          <p className="text-muted-foreground leading-relaxed mb-4">{data.propsText}</p>
          <ul className="flex flex-wrap gap-2">
            {propPages.map((p) => (
              <li key={p.slug}>
                <Link
                  to="/props/$slug"
                  params={{ slug: p.slug }}
                  className="inline-block rounded-full bg-[#f6f1ec] border border-black/5 px-4 py-2 text-sm hover:border-primary/40"
                >
                  {p.short}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/rental-catalog" className="inline-block rounded-full bg-[#f6f1ec] border border-black/5 px-4 py-2 text-sm hover:border-primary/40">
                כל הקטלוג
              </Link>
            </li>
          </ul>
        </section>

        <section className="mb-10">
          <h2 className="font-display text-3xl text-primary mb-5">שאלות נפוצות</h2>
          <div className="space-y-4">
            {data.faq.map((f) => (
              <div key={f.q} className="rounded-2xl bg-white border border-black/5 p-5">
                <h3 className="font-display text-lg text-primary mb-1">{f.q}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.a}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-3xl bg-white border border-black/5 p-8 text-center shadow-sm">
          <h2 className="font-display text-2xl md:text-3xl text-primary mb-3">רוצים להתחיל?</h2>
          <p className="text-muted-foreground max-w-xl mx-auto mb-6">
            אפשר להשאיר פנייה לצילום עם מיכל, לשריין את הסטודיו או להזמין אביזרים: הכול באתר.
          </p>
          <div className="flex flex-wrap gap-3 justify-center">
            <Link to="/studio-photography" hash="book-michal">
              <Button className="rounded-full h-12 px-8 bg-[#f3c9bd] hover:bg-[#eab5a4] text-[#4a2a20] text-base font-medium">
                צילומים עם מיכל
              </Button>
            </Link>
            <Link to="/studio-rental">
              <Button variant="outline" className="rounded-full h-12 px-8 border-primary/20 text-base">
                השכרת הסטודיו
              </Button>
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
