import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import defaultOgImage from "@/assets/home-hero-0.png.asset.json";
import { AuthProvider } from "@/lib/auth";
import { CartProvider } from "@/lib/cart";
import { WishlistProvider } from "@/lib/wishlist";
import { Toaster } from "@/components/ui/sonner";
import { ChatBot } from "@/components/ChatBot";
import { AccessibilityWidget } from "@/components/AccessibilityWidget";
import { CookieConsent } from "@/components/CookieConsent";
import { WhatsAppFloat } from "@/components/WhatsAppFloat";
import { FunnelDialog, FunnelFloat } from "@/components/FunnelDialog";
import { Analytics } from "@/components/Analytics";
import { SiteTracking } from "@/lib/site-tracking";
import { NewsletterPopupGate, OptionGate } from "@/components/OptionGate";
import { SiteTexts } from "@/components/SiteTexts";
import { LifestyleTint, lifestyleTintBootScript } from "@/components/lifestyle/LifestyleTint";
import { MichalTheme, michalThemeBootScript } from "@/components/theme/MichalTheme";
import { supabase } from "@/integrations/supabase/client";
import { useSiteIcon } from "@/lib/page-images";

/**
 * Swaps the browser-tab icon to the admin-uploaded one (see useSiteIcon /
 * /admin/gallery), if any — on the client, after hydration. The static
 * /favicon.ico link in head() (below) is left untouched as the fallback for
 * the very first paint and for anything that reads the icon without running
 * this component's JS (crawlers, link-preview bots).
 */
function DynamicFavicon() {
  const { url } = useSiteIcon();
  useEffect(() => {
    if (!url) return;
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.type = "image/png";
    link.href = url;
  }, [url]);
  return null;
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-display text-primary">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">הדף לא נמצא</h2>
        <p className="mt-2 text-sm text-muted-foreground">הדף שחיפשת אינו קיים או הועבר.</p>
        <div className="mt-6">
          <Link to="/" className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2 text-sm text-primary-foreground hover:opacity-90">
            חזרה לעמוד הבית
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-display text-primary">משהו השתבש</h1>
        <p className="mt-2 text-sm text-muted-foreground">ניתן לרענן את הדף או לחזור לעמוד הבית.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => { router.invalidate(); reset(); }}
            className="rounded-full bg-primary px-5 py-2 text-sm text-primary-foreground"
          >נסה שוב</button>
          <a href="/" className="rounded-full border border-input bg-background px-5 py-2 text-sm">עמוד הבית</a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "google-site-verification", content: "bVKoRuVHLJqkskLUll1ptQdDR3AEbZGYiB02z0Nm7sw" },
      // Meta (Facebook) Business domain verification — needed for business verification / WhatsApp (2026-11-15). Keep.
      { name: "facebook-domain-verification", content: "pc4ygv0lybj0lk0grco83o72oz5tqw" },
      { title: "סטודיו לצילום להשכרה - סוויט בייבי - צלמת מיכל סיבוני" },
      { name: "description", content: "סטודיו לצילום להשכרה סוויט בייבי — התמונה הראשונה שלי. סטודיו בוטיק להשכרה בבית שמש, השכרת אביזרים לצילומי ניו-בורן, חלאקה, סמאש קייק ועוד, וסשן צילום עם הצלמת מיכל סיבוני." },
      { property: "og:title", content: "סטודיו לצילום להשכרה - סוויט בייבי - צלמת מיכל סיבוני" },
      { property: "og:description", content: "סטודיו לצילום להשכרה סוויט בייבי — התמונה הראשונה שלי. סטודיו בוטיק להשכרה בבית שמש, השכרת אביזרים לצילומי ניו-בורן, חלאקה, סמאש קייק ועוד, וסשן צילום עם הצלמת מיכל סיבוני." },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Sweetbaby" },
      { property: "og:locale", content: "he_IL" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "סטודיו לצילום להשכרה - סוויט בייבי - צלמת מיכל סיבוני" },
      { name: "twitter:description", content: "סטודיו לצילום להשכרה סוויט בייבי — התמונה הראשונה שלי. סטודיו בוטיק להשכרה בבית שמש, השכרת אביזרים לצילומי ניו-בורן, חלאקה, סמאש קייק ועוד, וסשן צילום עם הצלמת מיכל סיבוני." },
      { property: "og:image", content: `https://sweetbabyphoto.shop${defaultOgImage.url}` },
      { name: "twitter:image", content: `https://sweetbabyphoto.shop${defaultOgImage.url}` },
      { name: "theme-color", content: "#2d3d2b" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,600;1,400&family=Fira+Sans:wght@300;400;500;600;700&family=Karla:wght@300;400;500;600&family=Assistant:wght@300;400;500;600;700&display=swap" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
    scripts: [
      // Lifestyle tint: sets the class on <html> before the first paint (see components/lifestyle/LifestyleTint.tsx).
      { children: lifestyleTintBootScript() },
      // Photographer look of the admin and the personal area: sets the class on <html> before the first paint (components/theme/MichalTheme.tsx).
      { children: michalThemeBootScript() },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": ["Organization", "LocalBusiness"],
          name: "Sweetbaby",
          // The Hebrew brand name, so Google can match searches for "סוויט בייבי" (the Latin name collides with US shops).
          alternateName: ["סוויט בייבי", "סוויט בייבי סטודיו"],
          url: "https://sweetbabyphoto.shop",
          logo: "https://sweetbabyphoto.shop/icon-512.png",
          image: `https://sweetbabyphoto.shop${defaultOgImage.url}`,
          areaServed: { "@type": "City", name: "בית שמש" },
          knowsAbout: ["סטודיו לצילום להשכרה", "השכרת אביזרים לצילומי ניו בורן", "צילומי חלאקה", "סמאש קייק"],
          description: "השכרת אביזרים מעוצבים לצילומי ניוברן, גיל שנה, חלאקה ומשפחה.",
          telephone: "+972-54-8529277",
          email: "m0548529277@gmail.com",
          address: {
            "@type": "PostalAddress",
            streetAddress: "תלמוד ירושלמי 24",
            addressLocality: "בית שמש",
            addressCountry: "IL",
          },
          sameAs: ["https://michalsiboni.co.il"],
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Sweetbaby",
          alternateName: "סוויט בייבי",
          url: "https://sweetbabyphoto.shop",
          inLanguage: "he-IL",
        }),
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="he" dir="rtl" suppressHydrationWarning>
      <head><HeadContent /></head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  // The mail screen and the WhatsApp screen are full-screen apps: no site-wide floating buttons (site bot, accessibility,
  // newsletter, cookie bar...) on top of them (owner, 2026-11-25 for mail, 2026-12-09 for WhatsApp).
  const pathname = useRouterState({ select: (st) => st.location.pathname });
  const appScreen = pathname.startsWith("/admin/mail-chat") || pathname.startsWith("/admin/whatsapp");
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        router.invalidate();
        if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
            <Outlet />
            <Toaster position="top-center" richColors />
            {!appScreen && (
              <OptionGate option="site_chatbot">
                <ChatBot />
              </OptionGate>
            )}
            {!appScreen && <AccessibilityWidget />}
            {!appScreen && (
              <OptionGate option="site_whatsapp_button">
                <WhatsAppFloat />
              </OptionGate>
            )}
            <OptionGate option="site_analytics">
              <Analytics />
              <SiteTracking />
            </OptionGate>
            {!appScreen && <NewsletterPopupGate />}
            <DynamicFavicon />
            <LifestyleTint />
            <MichalTheme />
            {!appScreen && <SiteTexts />}
            {!appScreen && <CookieConsent />}
            <FunnelDialog />
            {!appScreen && <FunnelFloat />}
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
