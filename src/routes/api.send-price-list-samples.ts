import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

// Secret-guarded route that sends the designed price-list mails (src/lib/price-list-templates.ts) to the STUDIO's OWN address
// as saved examples — through the site's own Gmail path, which keeps the photos (the Gmail connector used by Claude sessions
// removes every linked <img>, so a mail sent from there arrives without the package photos). Owner request 2026-12-15.
//
// POST, header `x-cron-secret` = app_settings.email_drafts_cron_secret (admin-only table; same secret as /api/run-email-drafts),
// body {"to": "<studio address>", "templates": ["outdoor","studio","newborn","newborn_basket"], "subjectPrefix": "דוגמה — "}.
// The recipient must be one of the studio's own addresses; nothing is ever sent to a customer from here.
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const Route = createFileRoute("/api/send-price-list-samples")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const given = request.headers.get("x-cron-secret") ?? "";
        const { data } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", "email_drafts_cron_secret").maybeSingle();
        if (!sameSecret(given, String(data?.value ?? ""))) return json(401, { error: "unauthorized" });

        let body: { to?: string; templates?: string[]; subjectPrefix?: string } = {};
        try {
          body = await request.json();
        } catch {
          return json(400, { error: "bad json" });
        }
        const to = String(body.to ?? "").trim().toLowerCase();
        const { isOwnStudioAddress } = await import("@/lib/studio-addresses");
        if (!to || !isOwnStudioAddress(to)) return json(403, { error: "recipient must be a studio address" });

        const { PRICE_LIST_TEMPLATE_IDS } = await import("@/lib/price-list-templates");
        const ids = (body.templates?.length ? body.templates : PRICE_LIST_TEMPLATE_IDS).filter((t): t is (typeof PRICE_LIST_TEMPLATE_IDS)[number] =>
          (PRICE_LIST_TEMPLATE_IDS as string[]).includes(t),
        );
        if (!ids.length) return json(400, { error: "no valid template" });
        const prefix = String(body.subjectPrefix ?? "").slice(0, 60);

        const { renderPriceListMail } = await import("@/lib/price-list-mail.server");
        const { sendGmailDetailed } = await import("@/integrations/google/gmail.server");
        const sent: Array<{ template: string; ok: boolean; id?: string; threadId?: string; imgs: number }> = [];
        for (const id of ids) {
          const mail = await renderPriceListMail(id, "");
          const r = await sendGmailDetailed({ to, subject: `${prefix}${mail.subject}`, html: mail.html, text: mail.text, fromName: "מיכל סיבוני" });
          sent.push({ template: id, ok: r.ok, id: r.id, threadId: r.threadId, imgs: (mail.html.match(/<img\b/g) ?? []).length });
        }
        return json(200, { ok: sent.every((s) => s.ok), sent });
      },
    },
  },
});
