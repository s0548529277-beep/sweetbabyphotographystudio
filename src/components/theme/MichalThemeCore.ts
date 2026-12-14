// Pure parts of the "photographer look" of the admin and the customers' personal area (no React, so they can be unit-tested):
// which pages get it, the class on <html>, and the inline boot script that sets the class before the first paint.
// The colours and the type themselves live in src/styles.css (.theme-michal).

/** The class on <html> that switches the photographer palette + type on (see .theme-michal in styles.css). */
export const MICHAL_THEME_CLASS = "theme-michal";

/** The customers' personal area (pages under the auth guard that are not the admin). */
export const MICHAL_THEME_CUSTOMER_PREFIXES = ["/account", "/my-photos", "/edit-order", "/orders"];

/** The whole admin gets the look... */
export const MICHAL_THEME_ADMIN_PREFIX = "/admin";

/**
 * ...except these screens, which keep their own look on purpose (owner request 2026-12-14): the WhatsApp screen and everything of
 * client management (the clients hub, its old addresses and the detail pages of a client).
 */
export const MICHAL_THEME_EXCLUDED_PREFIXES = [
  "/admin/whatsapp",
  "/admin/newborn-packages",
  "/admin/client-management",
  "/admin/outdoor-packages",
  "/admin/photo-clients",
];

function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

export function isMichalThemePath(pathname: string): boolean {
  if (MICHAL_THEME_EXCLUDED_PREFIXES.some((p) => under(pathname, p))) return false;
  if (under(pathname, MICHAL_THEME_ADMIN_PREFIX)) return true;
  return MICHAL_THEME_CUSTOMER_PREFIXES.some((p) => under(pathname, p));
}

/** Inline script for <head>: same decision as the component, so the first paint already has the look (no flash of the green palette). */
export function michalThemeBootScript(): string {
  const excluded = JSON.stringify(MICHAL_THEME_EXCLUDED_PREFIXES);
  const customer = JSON.stringify(MICHAL_THEME_CUSTOMER_PREFIXES);
  const admin = JSON.stringify(MICHAL_THEME_ADMIN_PREFIX);
  return (
    `try{var p=location.pathname;function u(x){return p===x||p.indexOf(x+"/")===0}` +
    `var ex=${excluded},cu=${customer},on=false,i;` +
    `for(i=0;i<ex.length;i++){if(u(ex[i])){on=false;ex=null;break}}` +
    `if(ex){if(u(${admin}))on=true;for(i=0;i<cu.length;i++){if(u(cu[i]))on=true}}` +
    `if(on)document.documentElement.classList.add("${MICHAL_THEME_CLASS}")}catch(_){}`
  );
}
