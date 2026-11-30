import { createFileRoute, Link } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { InfoPageShell } from "@/components/InfoPageShell";
import { TESTIMONIALS } from "@/lib/testimonials";
import { requireOption } from "@/lib/require-option";

const CANONICAL = "https://sweetbabyphoto.shop/testimonials";
const TITLE = "המלצות לקוחות | Sweetbaby";
const DESCRIPTION = "מה אומרות לקוחות על צילומי ניוברן, השכרת הסטודיו והשכרת האביזרים אצל סטודיו Sweetbaby.";

// Switched by the options center (site_testimonials, off by default): while off the visitor lands on the home page.
// The testimonials are the SAME list the home-page section uses (src/lib/testimonials.ts).
export const Route = createFileRoute("/testimonials")({
  beforeLoad: () => requireOption("site_testimonials"),
  component: Testimonials,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: CANONICAL },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "he_IL" },
    ],
    links: [{ rel: "canonical", href: CANONICAL }],
  }),
});

function Testimonials() {
  return (
    <InfoPageShell
      wide
      eyebrow="מה אומרות הלקוחות"
      title={
        <>
          חוויות <span className="italic text-peach-deep">מהסטודיו</span>
        </>
      }
    >
      <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3 md:gap-8">
        {TESTIMONIALS.map((t) => (
          <figure key={t.name} className="flex flex-col rounded-[2rem] border border-border bg-card p-8">
            <div className="mb-4 flex gap-0.5" role="img" aria-label="חמישה כוכבים מתוך חמישה">
              {Array.from({ length: 5 }).map((_, s) => (
                <Star key={s} aria-hidden="true" className="h-4 w-4 fill-peach-deep text-peach-deep" />
              ))}
            </div>
            <blockquote className="flex-grow text-sm leading-relaxed text-foreground/80">&ldquo;{t.text}&rdquo;</blockquote>
            <figcaption className="mt-6 flex items-center gap-3 border-t border-border pt-6">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary font-display text-secondary-foreground"
              >
                {t.initial}
              </span>
              <span className="text-sm font-medium text-foreground">{t.name}</span>
            </figcaption>
          </figure>
        ))}
      </div>

      <p className="mt-12 text-sm text-muted-foreground">
        רוצה לשאול משהו או לתאם מועד?{" "}
        <Link to="/contact" className="underline underline-offset-4 text-foreground hover:text-peach-deep">
          דף יצירת הקשר
        </Link>
      </p>
    </InfoPageShell>
  );
}
