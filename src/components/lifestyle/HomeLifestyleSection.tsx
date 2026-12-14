// "סטודיו לייפסטייל" on the home page: a calm editorial panel that leads to /lifestyle-home. Shown while the "house" part of the lifestyle
// feature is on (LifestyleGate, kept while the settings load so the link is in the server HTML). Texts and prices come from the saved
// page content (managed in the admin), the photos from the first photos of the visible corners (the bundled best shots fill the gaps).
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { LifestyleGate } from "./LifestyleGate";
import { useLifestyleHomeConfig } from "./ReelSequence";

// Warm palette of the photographer site, next to the studio's forest green.
const INK = "#3e3029";
const ACCENT = "#9c6f5e";
const CREAM = "#f5efe8";
const BORDER = "#e8d8ce";

type Shot = { src: string; alt: string; caption?: string };

// Best shots (public/lifestyle), used when the saved corners have no photos yet. No captions: the corner names are the owner's to confirm.
const FALLBACK: Shot[] = [
  { src: "/lifestyle/photos/piano-1.jpg", alt: "אחות גדולה מאכילה תינוק על הפסנתר הלבן, אור רך ושטיח כחול-אפור" },
  { src: "/lifestyle/photos/sofa-1.jpg", alt: "אמא בשמלה בז׳ מחזיקה תינוק על ספה קרם מעוגלת ליד וילון שקוף" },
  { src: "/lifestyle/photos/curtain-1.jpg", alt: "תינוק וילד ליד חלון עם וילון שקוף, אור טבעי" },
];

function useShots(): Shot[] {
  const { config } = useLifestyleHomeConfig();
  const fromCorners: Shot[] = config.corners
    .filter((c) => c.visible && c.photos.length > 0)
    .map((c) => ({ src: c.photos[0], alt: c.name, caption: c.name }));
  const out = fromCorners.slice(0, 3);
  for (const f of FALLBACK) {
    if (out.length >= 3) break;
    if (!out.some((o) => o.src === f.src)) out.push(f);
  }
  return out;
}

const fade = {
  hidden: { opacity: 0, y: 22 },
  show: (i = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.7, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] as const } }),
};

function Photo({ shot, className, arch = false }: { shot: Shot; className: string; arch?: boolean }) {
  return (
    <figure
      className={`relative overflow-hidden ${className}`}
      style={{ borderRadius: arch ? "999px 999px 1.25rem 1.25rem" : "1.25rem", backgroundColor: "#ede0d6" }}
    >
      <img src={shot.src} alt={shot.alt} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
      {shot.caption && (
        <figcaption
          className="absolute bottom-3 right-3 left-3 w-fit max-w-[calc(100%-1.5rem)] rounded-full px-3 py-1 text-[11px] tracking-wide backdrop-blur-sm"
          style={{ background: "rgba(245,239,232,0.82)", color: INK }}
        >
          {shot.caption}
        </figcaption>
      )}
    </figure>
  );
}

function Panel() {
  const { config } = useLifestyleHomeConfig();
  const shots = useShots();
  const price = config.pricing.houseFirstHalfHour;
  return (
    <section className="container-page pb-16 md:pb-24" dir="rtl" aria-labelledby="lifestyle-home-title">
      <motion.div
        initial="hidden"
        whileInView="show"
        viewport={{ once: true, amount: 0.2 }}
        variants={fade}
        className="grid overflow-hidden rounded-[2rem] lg:grid-cols-12"
        style={{ background: CREAM, border: `1px solid ${BORDER}`, color: INK }}
      >
        <div className="flex flex-col justify-center p-7 sm:p-10 lg:col-span-5 lg:p-14">
          <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.28em]" style={{ color: ACCENT }}>
            <span className="h-px w-8" style={{ background: ACCENT }} aria-hidden />
            {config.heroEyebrow}
          </div>
          <h2
            id="lifestyle-home-title"
            className="mt-5 text-[2.1rem] leading-[1.12] md:text-5xl"
            style={{ fontFamily: "'TelAviv', 'DM Serif Display', serif", fontWeight: 400, letterSpacing: "-0.01em" }}
          >
            {config.heroTitle}
          </h2>
          <p className="mt-5 max-w-md text-[15px] leading-[1.9]" style={{ color: "#6e5e52" }}>
            {config.intro}
          </p>
          <div className="mt-6 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full px-3.5 py-1.5" style={{ border: `1px solid ${BORDER}`, background: "#fffcf9", color: INK }}>
              מ-₪{price} לחצי שעה
            </span>
            <span className="rounded-full border border-[#2d3d2b]/20 px-3.5 py-1.5 text-[#2d3d2b]">אפשר לשלב עם הסטודיו</span>
          </div>
          <div className="mt-8">
            <Link
              to="/lifestyle-home"
              className="group inline-flex min-h-12 items-center gap-3 rounded-full px-7 text-[15px] font-medium transition-colors"
              style={{ background: INK, color: CREAM }}
            >
              להכיר את הסטודיו
              <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
            </Link>
          </div>
        </div>

        <div className="grid h-[22rem] grid-cols-2 grid-rows-2 gap-3 p-3 sm:h-[30rem] sm:gap-4 sm:p-5 lg:col-span-7 lg:h-[34rem] lg:p-6">
          <Photo shot={shots[0]} arch className="row-span-2" />
          <Photo shot={shots[1]} className="" />
          <Photo shot={shots[2]} className="" />
        </div>
      </motion.div>
    </section>
  );
}

export function HomeLifestyleSection() {
  return (
    <LifestyleGate part="house" whileLoading>
      <Panel />
    </LifestyleGate>
  );
}
