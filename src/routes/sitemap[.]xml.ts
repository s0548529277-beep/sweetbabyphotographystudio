import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { PROP_CATEGORY_PAGES } from "@/lib/prop-category-pages";

const BASE_URL = "https://sweetbabyphoto.shop";

interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
  /** Only a real last-change date (YYYY-MM-DD). A guessed date is worse than none, so static pages carry none. */
  lastmod?: string;
}

// NOTE: there is deliberately NO public/sitemap.xml: a static file there hides this route (the live sitemap used to be
// that file, which is why the ~350 product pages were never in it). Pages that are noindex or thin (/track, /start,
// /sleep-consultant, checkout and account pages) are not listed.
const staticEntries: SitemapEntry[] = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/rental-catalog", changefreq: "weekly", priority: "0.9" },
  { path: "/studio-photography", changefreq: "weekly", priority: "0.9" },
  { path: "/studio-rental", changefreq: "weekly", priority: "0.9" },
  { path: "/newborn", changefreq: "weekly", priority: "0.9" },
  // Keyword landing pages (what we offer for a halaka / smash cake / first-birthday shoot).
  { path: "/chalaka-photography", changefreq: "monthly", priority: "0.8" },
  { path: "/smash-cake-photography", changefreq: "monthly", priority: "0.8" },
  { path: "/one-year-photography", changefreq: "monthly", priority: "0.8" },
  // One page per props category (each lists its live items).
  ...PROP_CATEGORY_PAGES.map((p): SitemapEntry => ({ path: `/props/${p.slug}`, changefreq: "weekly", priority: "0.8" })),
  { path: "/booking", changefreq: "weekly", priority: "0.8" },
  { path: "/photo-retouch", changefreq: "monthly", priority: "0.7" },
  { path: "/about", changefreq: "monthly", priority: "0.7" },
  { path: "/contact", changefreq: "monthly", priority: "0.7" },
  { path: "/terms", changefreq: "monthly", priority: "0.7" },
  { path: "/blog", changefreq: "weekly", priority: "0.7" },
  { path: "/blog/essential-newborn-props", changefreq: "monthly", priority: "0.7" },
  { path: "/blog/chalakah-photoshoot-guide", changefreq: "monthly", priority: "0.7" },
  { path: "/blog/smash-cake-toddler-prep", changefreq: "monthly", priority: "0.7" },
  { path: "/blog/newborn-photo-safety", changefreq: "monthly", priority: "0.7" },
  { path: "/blog/newborn-photo-timing", changefreq: "monthly", priority: "0.7" },
  { path: "/blog/newborn-photo-crying-baby", changefreq: "monthly", priority: "0.7" },
];

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  const isNewKey = supabaseKey.startsWith("sb_publishable_") || supabaseKey.startsWith("sb_secret_");
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (isNewKey && headers.get("Authorization") === `Bearer ${supabaseKey}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [...staticEntries];

        // A page that is switched off in the options center (it redirects home) does not belong in the sitemap.
        try {
          const { loadSiteOptions } = await import("@/lib/site-options.server");
          const { isOptionOn } = await import("@/lib/site-options");
          const options = await loadSiteOptions();
          if (!isOptionOn(options, "site_photo_retouch")) {
            const at = entries.findIndex((e) => e.path === "/photo-retouch");
            if (at >= 0) entries.splice(at, 1);
          }
        } catch {
          // Unreadable settings = defaults = the page stays listed.
        }

        // The lifestyle-house page is listed only while its switch (and the master switch) is on; off = the page redirects home.
        try {
          const { loadSiteOptions } = await import("@/lib/site-options.server");
          const { lifestyleOn } = await import("@/lib/lifestyle-home");
          if (lifestyleOn(await loadSiteOptions(), "house")) {
            entries.push({ path: "/lifestyle-home", changefreq: "weekly", priority: "0.8" });
          }
        } catch {
          // Unreadable settings = not listed (the new page is only announced once the settings are readable).
        }

        // The information pages (accessibility statement, website regulations, testimonials) are off by default: listed only while their switch is on.
        try {
          const { loadSiteOptions } = await import("@/lib/site-options.server");
          const { infoPageSitemapEntries } = await import("@/lib/info-pages");
          entries.push(...infoPageSitemapEntries(await loadSiteOptions()));
        } catch {
          // Unreadable settings = defaults = not listed.
        }

        try {
          const url = process.env.SUPABASE_URL;
          const key = process.env.SUPABASE_PUBLISHABLE_KEY;
          if (url && key) {
            const supabase = createClient<Database>(url, key, {
              global: { fetch: createSupabaseFetch(key) },
              auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
            });
            const { data: items } = await supabase
              .from("items")
              .select("id, sku, active, updated_at")
              .eq("active", true)
              .limit(1000);
            (items ?? []).forEach((item) => {
              entries.push({
                path: `/items/${item.id}`,
                changefreq: "weekly",
                priority: "0.6",
                lastmod: item.updated_at ? String(item.updated_at).slice(0, 10) : undefined,
              });
            });
          }
        } catch {
          // If the DB query fails, still serve the static sitemap.
        }

        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${BASE_URL}${e.path}</loc>`,
            e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n"),
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
