import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

// Same-domain image proxy for client galleries — see src/lib/media-url.ts
// for why (NetFree/Netiv/Etrog block the storage host, not this site).
//
// /media/public/<bucket>/<path>          → storage public object
// /media/sign/<bucket>/<path>?token=...  → storage signed object
// /media/other/sign/<bucket>/<path>?token=...  → the same, but in the PHOTOGRAPHER site's storage (WhatsApp files that
//   arrive there are mirrored here with that project's signed URL; its storage host is blocked by NetFree too).
//   The host is a fixed constant, so this is not an open proxy.
//
// Adds no privileges: it only forwards the caller's own path + signed token
// to the storage endpoint, never a service key, so anything it returns was
// already reachable at the original storage URL.
const OTHER_SITE_STORAGE_ORIGIN = "https://c--e8817718-9163-4b31-ac2e-160807ccd75f-prod.lovable.cloud";

export const Route = createFileRoute("/media/$")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const rawSplat = String((params as { _splat?: string })._splat ?? "");
        const other = rawSplat.startsWith("other/");
        const splat = other ? rawSplat.slice("other/".length) : rawSplat;
        if (!/^(public|sign)\/[^?#]+$/.test(splat) || splat.split("/").some((s) => s === ".." || s === "")) {
          return new Response("Not found", { status: 404 });
        }
        const base = other
          ? OTHER_SITE_STORAGE_ORIGIN
          : (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
        if (!base) return new Response("Storage not configured", { status: 500 });

        const incoming = new URL(request.url);
        const target = new URL(`${base}/storage/v1/object/${splat}`);
        const token = incoming.searchParams.get("token");
        if (token) target.searchParams.set("token", token);

        // Optional thumbnail (?w=<px>, public objects only) — used by emails so a
        // 40px thumbnail doesn't download the full-size original. Uses the
        // storage image-transform endpoint; if it is unavailable or fails we
        // silently fall through to the original file below.
        const w = Number(incoming.searchParams.get("w"));
        if (!other && splat.startsWith("public/") && Number.isFinite(w) && w >= 16 && w <= 400) {
          try {
            const px = Math.round(w * 2); // 2x for retina screens
            const thumbUrl = `${base}/storage/v1/render/image/${splat}?width=${px}&height=${px}&resize=cover&quality=70`;
            const t = await fetch(thumbUrl);
            const type = t.headers.get("content-type") ?? "";
            if (t.ok && type.startsWith("image/")) {
              return new Response(t.body, {
                status: 200,
                headers: {
                  "content-type": type,
                  "cache-control": "public, max-age=2592000",
                  "x-content-type-options": "nosniff",
                },
              });
            }
          } catch {
            /* fall back to the original below */
          }
        }

        const upstream = await fetch(target.toString(), {
          headers: request.headers.get("range") ? { range: request.headers.get("range")! } : undefined,
        });
        if (!upstream.ok && upstream.status !== 206) {
          return new Response("Not found", { status: upstream.status === 400 ? 404 : upstream.status });
        }

        const headers = new Headers();
        for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
          const v = upstream.headers.get(h);
          if (v) headers.set(h, v);
        }
        // Gallery files use random UUID names and are never overwritten, so
        // browsers may cache them; "private" keeps signed photos out of
        // shared caches.
        headers.set("cache-control", "private, max-age=604800");
        headers.set("x-content-type-options", "nosniff");
        return new Response(upstream.body, { status: upstream.status, headers });
      },
    },
  },
});
