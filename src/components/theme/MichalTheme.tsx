// Puts the photographer look (class "theme-michal" on <html>) on the admin and on the customers' personal area, and takes it off
// everywhere else, also after a client-side navigation. The first paint is handled by the boot script in <head> (michalThemeBootScript).
import { useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { MICHAL_THEME_CLASS, isMichalThemePath, michalThemeBootScript } from "@/components/theme/MichalThemeCore";

export { michalThemeBootScript };

export function MichalTheme() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    const html = document.documentElement;
    if (isMichalThemePath(pathname)) html.classList.add(MICHAL_THEME_CLASS);
    else html.classList.remove(MICHAL_THEME_CLASS);
  }, [pathname]);

  useEffect(() => () => document.documentElement.classList.remove(MICHAL_THEME_CLASS), []);

  return null;
}
