// Pure parts of the lifestyle tint (no React): the storage key, the class, the pages that never get the tint and the inline boot
// script that sets the class before the first paint. Kept apart from LifestyleTint.tsx so they can be unit-tested.

/** localStorage key: "1" / "0" = the last known state of the switch in this browser (missing = on, the default). */
export const LIFESTYLE_TINT_STORAGE_KEY = "sb_ls_tint";
/** The class on <html> that switches the generated stylesheet on. */
export const LIFESTYLE_TINT_CLASS = "ls-tint";

/**
 * Pages that never get the tint: the whole admin (including the full-screen mail / WhatsApp screens) and the customers' personal
 * area, which wear the photographer look instead (components/theme/MichalThemeCore.ts; the tint would override its colours).
 */
export const LIFESTYLE_TINT_EXCLUDED_PREFIXES = ["/admin", "/account", "/my-photos", "/edit-order", "/orders"];

export function isLifestyleTintExcluded(pathname: string): boolean {
  return LIFESTYLE_TINT_EXCLUDED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/**
 * Inline script for <head>: sets the class before the first paint. Same decision as the component: not on excluded paths, and only
 * when the last known state is not "off". Kept tiny and wrapped in try/catch (storage can be blocked).
 */
export function lifestyleTintBootScript(): string {
  const excluded = JSON.stringify(LIFESTYLE_TINT_EXCLUDED_PREFIXES);
  return (
    `try{var p=location.pathname;var x=${excluded};var e=false;` +
    `for(var i=0;i<x.length;i++){if(p===x[i]||p.indexOf(x[i]+"/")===0)e=true}` +
    `if(!e&&localStorage.getItem("${LIFESTYLE_TINT_STORAGE_KEY}")!=="0")document.documentElement.classList.add("${LIFESTYLE_TINT_CLASS}")}catch(_){}`
  );
}
