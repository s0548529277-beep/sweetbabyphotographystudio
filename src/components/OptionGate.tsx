// Small wrappers that tie site-wide pieces to the switches of the options center (see site-options.ts).
import type { ReactNode } from "react";
import { NewsletterPopup } from "@/components/NewsletterPopup";
import { useSiteOptions } from "@/lib/use-site-options";

/** Renders its children only while the option is on. Nothing is rendered until the settings have loaded, so a switched-off piece never flashes. */
export function OptionGate({ option, children }: { option: string; children: ReactNode }) {
  const { on, isLoading } = useSiteOptions();
  if (isLoading || !on(option)) return null;
  return <>{children}</>;
}

/** The newsletter popup stays mounted (the on-demand "open the sign-up wheel" event keeps working); only its automatic opening follows the switch. */
export function NewsletterPopupGate() {
  const { on, isLoading } = useSiteOptions();
  return <NewsletterPopup autoOpen={!isLoading && on("site_newsletter_popup")} />;
}
