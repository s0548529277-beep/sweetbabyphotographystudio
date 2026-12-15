import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PRICE_LIST_TEMPLATE_IDS, PRICE_LIST_LABELS, cleanDisplayName } from "@/lib/price-list-templates";

/**
 * One-click price-list mail (owner request 2026-12-14: "שליחה בלחיצה אחת רק לשים מייל"). The admin types ONLY an address
 * (a name is optional) and presses one of four buttons; the site builds the designed mail from its own price constants
 * (src/lib/price-list-templates.ts), with the real sample photos, and sends it from Michal's mailbox.
 *
 * Admin only. The browser sends only the template id, the address and an optional first name - never HTML.
 */

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

export const sendPriceListMail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        template: z.enum(PRICE_LIST_TEMPLATE_IDS as [string, ...string[]]),
        to: z.string().trim().toLowerCase().email("כתובת המייל אינה תקינה").max(200),
        name: z.string().max(80).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const id = data.template as (typeof PRICE_LIST_TEMPLATE_IDS)[number];
    const mail = await (await import("@/lib/price-list-mail.server")).renderPriceListMail(id, cleanDisplayName(data.name));

    const { sendGmail } = await import("@/integrations/google/gmail.server");
    const ok = await sendGmail({
      to: data.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      fromName: "מיכל סיבוני",
    });
    if (!ok) throw new Error("שליחת המייל נכשלה — נסי שוב בעוד רגע");
    return { ok: true as const, to: data.to, label: PRICE_LIST_LABELS[id] };
  });
