// Small wrappers that tie site-wide pieces to the switches of the options center (see site-options.ts).
import type { ReactNode } from "react";
import { NewsletterPopup } from "@/components/NewsletterPopup";
import { useSiteOptions } from "@/lib/use-site-options";

/**
 * Renders its children only while the option is on. Nothing is rendered until the settings have loaded, so a switched-off piece never flashes.
 * `whileLoading`: for an option that is ON by default and already part of the page today (e.g. the inspiration strips): keep rendering the
 * children while the settings load, so the page (and its server-rendered HTML) is exactly as before for everyone; they are removed only once
 * the settings have loaded and the option turns out to be off.
 */
export function OptionGate({ option, children, whileLoading = false }: { option: string; children: ReactNode; whileLoading?: boolean }) {
  const { on, isLoading } = useSiteOptions();
  if (isLoading) return whileLoading ? <>{children}</> : null;
  if (!on(option)) return null;
  return <>{children}</>;
}

/** The newsletter popup stays mounted (the on-demand "open the sign-up wheel" event keeps working); only its automatic opening follows the switch. */
export function NewsletterPopupGate() {
  const { on, isLoading } = useSiteOptions();
  return <NewsletterPopup autoOpen={!isLoading && on("site_newsletter_popup")} />;
}
