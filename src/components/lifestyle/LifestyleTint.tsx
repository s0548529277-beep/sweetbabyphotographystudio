// The gentle "lifestyle" tint of the whole public site (options center: lifestyle_master + lifestyle_tint).
//
// HOW IT WORKS: the colours are NOT changed by an overlay. A generated stylesheet (lifestyle-tint.generated.css, made by
// scripts/gen-lifestyle-tint-css.mjs, imported by src/styles.css) holds a copy of every rule that uses a brand colour of the studio,
// moved a little towards the photographer site's palette, and it applies only while <html> carries the class "ls-tint".
// Photos and videos are therefore never touched, nothing changes in size or layout, and removing the class gives back
// the original colours exactly. This component only decides whether the class is on.
//
// NO FLASH: the class is set by a tiny inline script in <head> (see lifestyleTintBootScript, used by __root.tsx) before the first
// paint, from the last answer of the options center that this browser saw (default = on, like the option). When the settings have
// loaded, this component confirms or removes it. When the tint is switched on AFTER the page was painted (a visitor who had it off in her
// cache, or the first visit to a page) the colours fade in over ~0.8 s ("ls-tint-fade", see styles.css).
import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useLifestyleOn } from "@/components/lifestyle/LifestyleGate";
import {
  LIFESTYLE_TINT_CLASS,
  LIFESTYLE_TINT_STORAGE_KEY,
  isLifestyleTintExcluded,
  lifestyleTintBootScript,
} from "@/components/lifestyle/LifestyleTintCore";

export { lifestyleTintBootScript };

const FADE_CLASS = "ls-tint-fade";
const FADE_MS = 1000;

export function LifestyleTint() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { on, isLoading } = useLifestyleOn("tint");
  const fadeTimer = useRef<number | null>(null);

  useEffect(() => {
    const html = document.documentElement;
    const has = html.classList.contains(LIFESTYLE_TINT_CLASS);
    // Excluded pages (admin): always off, at once (the switch is an app, not the public site).
    if (isLifestyleTintExcluded(pathname)) {
      if (has) html.classList.remove(LIFESTYLE_TINT_CLASS);
      return;
    }
    // Until the settings have loaded keep whatever the boot script decided (no flicker).
    if (isLoading) return;
    try {
      window.localStorage.setItem(LIFESTYLE_TINT_STORAGE_KEY, on ? "1" : "0");
    } catch {
      /* storage blocked: the default (on) is used by the boot script next time */
    }
    if (on === has) return;
    if (on) {
      // Switched on after the first paint (back from an admin page, or a cached "off" that is now "on"): fade the colours in.
      html.classList.add(FADE_CLASS);
      html.classList.add(LIFESTYLE_TINT_CLASS);
      if (fadeTimer.current) window.clearTimeout(fadeTimer.current);
      fadeTimer.current = window.setTimeout(() => html.classList.remove(FADE_CLASS), FADE_MS);
    } else {
      html.classList.remove(LIFESTYLE_TINT_CLASS);
    }
  }, [pathname, on, isLoading]);

  useEffect(
    () => () => {
      if (fadeTimer.current) window.clearTimeout(fadeTimer.current);
    },
    [],
  );

  return null;
}
