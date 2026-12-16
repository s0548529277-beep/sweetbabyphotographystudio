import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { timingSafeEqual } from "node:crypto";

// Tools of the studio site that the photographer site (michalsiboni.co.il) calls so that the WhatsApp screen of both sites offers exactly the
// same price lists, price-list mails and photo sets (owner, 2026-12-16: "שיהיה הכל אותו דבר בשתיהם"). One source of truth: a price or a photo
// chosen here changes on both sites. Header `x-sync-secret` must equal app_settings.photographer_sync_secret (the secret the two-way order
// sync already uses). Nothing is stored here; the mail is sent from the owner's mailbox like the studio's own one-click price-list mail.
//
//   { op: "price_text",  template }                  -> { text }          the WhatsApp price-list text (buildWhatsAppReply)
//   { op: "price_mail",  template, to, name?, force? } -> { ok, label } | { quiet: true }   the designed price-list mail, sent to `to`; on Shabbat /
//                                                      yom tov (and the hours around it) nothing is sent unless `force` is true (the caller asks the admin first)
//   { op: "photos",      topics: string[], limit? }  -> { photos: { [topic]: https urls } }   the quick-button photo sets (10 max each)
//   { op: "topic_photos", topic }                    -> { urls }          the four photos of a "תמונות:" chip (the price-list photo sets)
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const Route = createFileRoute("/api/cross-site-tools")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const given = request.headers.get("x-sync-secret") ?? "";
        const { data: row } = await db.from("app_settings").select("value").eq("key", "photographer_sync_secret").maybeSingle();
        const secret = String(row?.value ?? "");
        if (!secret || !given || !safeEqual(given, secret)) return json(401, { error: "unauthorized" });

        let body: any;
        try { body = await request.json(); } catch { return json(400, { error: "bad json" }); }
        const op = String(body?.op ?? "");

        try {
          if (op === "price_text" || op === "price_mail") {
            const { PRICE_LIST_TEMPLATE_IDS, PRICE_LIST_LABELS, buildWhatsAppReply, cleanDisplayName } = await import("@/lib/price-list-templates");
            const id = String(body?.template ?? "") as (typeof PRICE_LIST_TEMPLATE_IDS)[number];
            if (!PRICE_LIST_TEMPLATE_IDS.includes(id)) return json(400, { error: "unknown template" });
            if (op === "price_text") return json(200, { text: buildWhatsAppReply(id) });

            const to = String(body?.to ?? "").trim().toLowerCase();
            if (!EMAIL_RE.test(to) || to.length > 200) return json(400, { error: "bad address" });
            if (body?.force !== true && (await import("@/lib/mail-quiet-hours")).isQuietForMail()) return json(200, { quiet: true });
            const mail = await (await import("@/lib/price-list-mail.server")).renderPriceListMail(id, cleanDisplayName(typeof body?.name === "string" ? body.name.slice(0, 80) : null));
            const { sendGmail } = await import("@/integrations/google/gmail.server");
            const ok = await sendGmail({ to, subject: mail.subject, html: mail.html, text: mail.text, fromName: "מיכל סיבוני" });
            if (!ok) return json(502, { error: "send failed" });
            return json(200, { ok: true, label: PRICE_LIST_LABELS[id] });
          }

          if (op === "topic_photos") {
            const { PHOTO_TOPICS } = await import("@/lib/price-list-photos");
            const topic = String(body?.topic ?? "");
            if (!PHOTO_TOPICS.some((t) => t.id === topic)) return json(400, { error: "unknown topic" });
            const { loadPhotoSets } = await import("@/lib/price-list-photos.server");
            const sets = await loadPhotoSets();
            return json(200, { urls: (sets.strips as Record<string, string[]>)[topic].filter((u) => u.startsWith("https://")).slice(0, 4) });
          }

          if (op === "photos") {
            const topics = Array.isArray(body?.topics) ? body.topics.map((t: unknown) => String(t).slice(0, 40)).slice(0, 12) : [];
            const limit = Math.min(10, Math.max(1, Number(body?.limit) || 10));
            const { loadTopicPhotoMap } = await import("@/lib/whatsapp-quick-buttons.server");
            return json(200, { photos: await loadTopicPhotoMap(topics, limit) });
          }
        } catch (e) {
          console.error("[SWEETBABY] cross-site-tools failed", op, e);
          return json(500, { error: e instanceof Error ? e.message.slice(0, 200) : "failed" });
        }
        return json(400, { error: "unknown op" });
      },
    },
  },
});
