// "הבית כסטודיו לייפסטייל" (/lifestyle-home): the house presented as a lifestyle studio — corners, video, price + combination with
// the studio, and a booking REQUEST form. Content comes from the admin editor (getLifestyleHome); part of the options center
// (lifestyle_master + lifestyle_house): off = the visitor lands on the home page.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type CSSProperties } from "react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { LifestyleGate } from "@/components/lifestyle/LifestyleGate";
import { HouseHero } from "@/components/lifestyle/HouseHero";
import { HouseCorners } from "@/components/lifestyle/HouseCorners";
import { HouseGallery } from "@/components/lifestyle/HouseGallery";
import { HouseVideo } from "@/components/lifestyle/HouseVideo";
import { HousePricing, type HouseSelection } from "@/components/lifestyle/HousePricing";
import { HouseBooking } from "@/components/lifestyle/HouseBooking";
import { HouseFaq } from "@/components/lifestyle/HouseFaq";
import { HOUSE_VARS, SITE_URL, absoluteUrl, heroPhotos, snippet } from "@/components/lifestyle/house-utils";
import { getLifestyleHome } from "@/lib/lifestyle-home.functions";
import { requireLifestyle } from "@/lib/require-lifestyle";

const TITLE = "הבית כסטודיו לייפסטייל — צילום בבית אמיתי | סוויט בייבי";
const URL = `${SITE_URL}/lifestyle-home`;

export const Route = createFileRoute("/lifestyle-home")({
  beforeLoad: () => requireLifestyle("house"),
  loader: () => getLifestyleHome(),
  head: ({ loaderData }) => {
    const config = loaderData;
    const description = snippet(config?.intro || config?.heroSubtitle || "הבית כסטודיו לצילומי לייפסטייל להשכרה, עם פינות שונות, אור טבעי ואפשרות לשלב עם הסטודיו.", 155);
    const cover = config ? heroPhotos(config)[0] : undefined;
    const meta: Array<Record<string, string>> = [
      { title: TITLE },
      { name: "description", content: description },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: URL },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: description },
    ];
    if (cover) meta.push({ property: "og:image", content: absoluteUrl(cover) }, { name: "twitter:image", content: absoluteUrl(cover) });
    const ld: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "Service",
      name: "השכרת הבית כסטודיו לצילומי לייפסטייל",
      serviceType: "השכרת מקום לצילומי לייפסטייל",
      description,
      url: URL,
      provider: { "@type": "Organization", name: "סוויט בייבי", url: SITE_URL },
    };
    if (config && config.pricing.houseFirstHalfHour > 0) {
      ld.offers = {
        "@type": "Offer",
        priceCurrency: "ILS",
        price: config.pricing.houseFirstHalfHour,
        description: "חצי שעה ראשונה בבית",
      };
    }
    return {
      meta,
      links: [{ rel: "canonical", href: URL }],
      scripts: [{ type: "application/ld+json", children: JSON.stringify(ld) }],
    };
  },
  component: LifestyleHomePage,
});

function LifestyleHomePage() {
  const config = Route.useLoaderData();
  const [sel, setSel] = useState<HouseSelection>({ house: 1, studio: 0 });
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const toggleCorner = (id: string) => setPickedIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const photos = heroPhotos(config);

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <Header />
      <main id="main" dir="rtl" style={HOUSE_VARS as CSSProperties} className="bg-[var(--h-cream)] text-[var(--h-ink)]">
        <HouseHero config={config} photos={photos} />

        {config.intro && (
          <section className="bg-[var(--h-cream)] pb-20 pt-10 md:pb-32 md:pt-20" aria-label="על הבית">
            <div className="mx-auto w-full max-w-[1320px] px-6 md:px-10">
              <p className="max-w-[30ch] text-balance text-[clamp(1.55rem,3.2vw,2.7rem)] font-light leading-[1.45] tracking-[-0.005em] lg:ms-[16.66%]">
                {config.intro}
              </p>
            </div>
          </section>
        )}

        <HouseCorners config={config} pickedIds={pickedIds} onTogglePick={toggleCorner} />
        <HouseGallery photos={config.gallery} />

        <LifestyleGate part="video">
          <HouseVideo url={config.videoUrl} poster={config.videoPoster} title={config.videoTitle} />
        </LifestyleGate>

        <HousePricing config={config} sel={sel} onChange={setSel} />
        <HouseBooking config={config} sel={sel} pickedIds={pickedIds} onTogglePick={toggleCorner} />
        <HouseFaq items={config.faq} />

        <section className="bg-[var(--h-forest)] py-16 text-[var(--h-cream)] md:py-24" aria-label="המשך">
          <div className="mx-auto flex w-full max-w-[1320px] flex-col items-start gap-8 px-6 md:px-10 lg:flex-row lg:items-center lg:gap-20">
            <p className="max-w-[18ch] text-balance text-[clamp(2rem,4.4vw,3.6rem)] font-light leading-[1.05] tracking-[-0.01em]">{config.heroTitle}</p>
            <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
              <a
                href="#book"
                className="inline-flex h-12 items-center rounded-full bg-[var(--h-cream)] px-8 text-base font-medium text-[var(--h-forest)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-cream)]"
              >
                לבקשת הזמנה
              </a>
              <Link
                to="/studio-rental"
                className="text-base font-medium underline decoration-[var(--h-sage)] decoration-2 underline-offset-8 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-cream)]"
              >
                השכרת הסטודיו
              </Link>
              <Link
                to="/contact"
                className="text-base font-medium underline decoration-[var(--h-sage)] decoration-2 underline-offset-8 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--h-cream)]"
              >
                שאלה לפני
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
