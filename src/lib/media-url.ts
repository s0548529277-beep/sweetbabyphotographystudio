// Client-gallery photos are stored in Lovable Cloud storage, whose host
// (*.lovable.cloud) is blocked by NetFree / Netiv / Etrog — so religious
// clients behind those filters saw an empty gallery. Per owner request,
// gallery photos are served through the site's own domain instead
// (/media/... → src/routes/media.$.ts proxies to storage), so only
// sweetbabyphoto.shop has to be whitelisted with the filters.
//
// Pure string rewrite, safe on server and client. Anything that is not a
// storage object URL (already-relative paths, Drive links, data: URLs) is
// returned unchanged.

const STORAGE_OBJECT_RE = /^https?:\/\/([^/]+)\/storage\/v1\/object\/(public|sign)\/(.+)$/i;

function isStorageHost(host: string): boolean {
  const h = host.toLowerCase();
  return h.endsWith(".lovable.cloud") || h.endsWith(".supabase.co");
}

// The photographer site (michalsiboni.co.il) has its own storage, and WhatsApp messages are mirrored between the two
// sites (drizzle/migrations/0057), so a mirrored message can carry a signed file URL of THAT project (the 053 line's
// webhook points there, so every incoming voice note / photo is stored in its storage). Its host is blocked by
// NetFree like ours, so such URLs go through /media/other/... (src/routes/media.$.ts forwards them to the photographer
// project's storage; the host is a constant there, not taken from the request).
const OTHER_SITE_STORAGE_HOSTS = [
  "c--e8817718-9163-4b31-ac2e-160807ccd75f-prod.lovable.cloud",
  "biwpatdupnwgsqubfjnc.supabase.co",
];
function isOtherSiteStorage(host: string): boolean {
  return OTHER_SITE_STORAGE_HOSTS.includes(host.toLowerCase());
}

export function toSiteMediaUrl<T extends string | null | undefined>(url: T): T {
  if (!url) return url;
  const m = STORAGE_OBJECT_RE.exec(url);
  if (!m || !isStorageHost(m[1])) return url;
  const prefix = isOtherSiteStorage(m[1]) ? "/media/other/" : "/media/";
  return `${prefix}${m[2].toLowerCase()}/${m[3]}` as T;
}

const SITE_ORIGIN = "https://sweetbabyphoto.shop";

/**
 * Small, fast thumbnail URL for emails (catalog item photos shown at ~40px).
 * Storage public photos become `https://sweetbabyphoto.shop/media/public/...?w=<px>`;
 * the /media proxy resizes them (and falls back to the original if resizing
 * is unavailable). Anything else is returned unchanged. Always absolute,
 * since mail clients can't resolve relative paths.
 */
export function emailThumbUrl<T extends string | null | undefined>(url: T, px = 80): T {
  if (!url) return url;
  // Bundled catalog photos are stored as site-relative paths
  // ("/catalog-images/101.jpg"). A relative path cannot load inside an email,
  // so make it absolute (this was why most item photos never opened in mails).
  if (url.startsWith("/") && !url.startsWith("//")) return `${SITE_ORIGIN}${url}` as T;
  const m = STORAGE_OBJECT_RE.exec(url);
  if (!m || !isStorageHost(m[1])) return url;
  const kind = m[2].toLowerCase();
  if (kind === "public") {
    const path = m[3].split("?")[0];
    return `${SITE_ORIGIN}/media/public/${path}?w=${px}` as T;
  }
  // Signed storage URLs (items uploaded from the admin) point at the blocked
  // *.lovable.cloud host — route them through the site's own /media proxy too.
  return `${SITE_ORIGIN}/media/sign/${m[3]}` as T;
}
