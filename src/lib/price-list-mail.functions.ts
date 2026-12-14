import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PRICE_LIST_TEMPLATE_IDS, PRICE_LIST_LABELS, buildPriceListMail, cleanDisplayName } from "@/lib/price-list-templates";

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

const PHOTOS_KEY = "email_drafts_sample_photos";

/** The sample baby photos the draft assistant uses (through the site's /media proxy, so filtered networks can open them). */
async function loadNewbornPhotos(): Promise<string[]> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any).from("app_settings").select("value").eq("key", PHOTOS_KEY).maybeSingle();
    if (!data?.value) return [];
    const parsed = JSON.parse(data.value) as { newborn?: unknown };
    const list = Array.isArray(parsed.newborn) ? parsed.newborn.filter((u): u is string => typeof u === "string" && u.startsWith("http")) : [];
    const { emailThumbUrl } = await import("@/lib/media-url");
    return list.slice(0, 4).map((u) => emailThumbUrl(u, 600));
  } catch {
    return [];
  }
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
    const name = cleanDisplayName(data.name);

    const needsBabies = id === "newborn" || id === "newborn_basket";
    const [newbornPhotos, design] = await Promise.all([
      needsBabies ? loadNewbornPhotos() : Promise.resolve<string[]>([]),
      import("@/lib/email-design.server").then((m) => m.readEmailDesign()),
    ]);
    const mail = buildPriceListMail(id, {
      name,
      newbornPhotos,
      cardPhotos: { newborn: design.cardPhotos.newborn, outdoor: design.cardPhotos.outdoor },
    });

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
