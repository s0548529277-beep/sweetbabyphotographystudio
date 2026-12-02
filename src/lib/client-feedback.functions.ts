// Client feedback quiz: the public submit and the admin results functions. Pure logic lives in client-feedback.ts.
// Storage: one kv row per answer in app_settings (key `feedback:<uuid>`), no migration. The table is admin-only (RLS),
// so the public form writes with the service role and nothing public ever reads an answer back.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  FEEDBACK_KEY_PREFIX,
  FEEDBACK_LIMITS,
  FEEDBACK_OPTION_KEY,
  FEEDBACK_THROTTLE,
  ERR_BAD,
  allowHit,
  feedbackKey,
  isHoneypotHit,
  parseStored,
  sortNewestFirst,
  toStored,
  tooManyRecent,
  validateFeedbackInput,
  type StoredFeedback,
} from "./client-feedback";

const ERR_OFF = "השאלון אינו פעיל כרגע.";
const ERR_BUSY = "יש כרגע הרבה פניות. אפשר לנסות שוב בעוד כמה דקות.";
const ERR_TEMP = "תקלה זמנית, אפשר לנסות שוב בעוד רגע.";

/** Per running instance memory of recent submissions per visitor address (best effort, see allowHit). */
const ipHits = new Map<string, number[]>();

async function visitorAddress(): Promise<string | null> {
  try {
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const h = getRequestHeader as unknown as (name: string) => string | undefined;
    const ip = h("cf-connecting-ip") || h("x-forwarded-for")?.split(",")[0]?.trim() || null;
    return ip ? ip.slice(0, 64) : null;
  } catch {
    return null;
  }
}

/**
 * Public: the feedback quiz. Refuses while the option `site_feedback` is off. Every question is optional, at least one answer is
 * required; lengths are capped, a hidden honeypot field catches bots, and a per-address and a global throttle slow floods.
 * Never returns anything but ok / a short message: no other answer is ever exposed.
 */
export const submitClientFeedback = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => d)
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; error: string }> => {
    try {
      const { isSiteOptionOn } = await import("./site-options.server");
      if (!(await isSiteOptionOn(FEEDBACK_OPTION_KEY))) return { ok: false, error: ERR_OFF };

      // Honeypot: pretend it worked, store nothing.
      if (isHoneypotHit(data)) return { ok: true };

      const checked = validateFeedbackInput(data);
      if (!checked.ok) return { ok: false, error: checked.error };

      const now = Date.now();
      const ip = await visitorAddress();
      if (ip && !allowHit(ipHits, ip, now)) return { ok: false, error: ERR_BUSY };

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const db = supabaseAdmin as any;

      // Global brake: the table is a small kv store, not a place for a flood.
      const { count } = await db.from("app_settings").select("key", { count: "exact", head: true }).like("key", `${FEEDBACK_KEY_PREFIX}%`);
      if ((count ?? 0) >= FEEDBACK_LIMITS.maxStored) return { ok: false, error: ERR_BUSY };
      const { data: recent } = await db
        .from("app_settings")
        .select("value")
        .like("key", `${FEEDBACK_KEY_PREFIX}%`)
        .order("updated_at", { ascending: false })
        .limit(FEEDBACK_THROTTLE.globalMax);
      const stamps = (recent ?? [])
        .map((r: { value: string | null }) => {
          try {
            return String(JSON.parse(r.value ?? "{}").createdAt ?? "");
          } catch {
            return "";
          }
        })
        .filter(Boolean);
      if (tooManyRecent(stamps, now)) return { ok: false, error: ERR_BUSY };

      const id = crypto.randomUUID();
      const nowIso = new Date(now).toISOString();
      const { error } = await db
        .from("app_settings")
        .insert({ key: feedbackKey(id), value: JSON.stringify(toStored(checked.value, id, nowIso)), updated_at: nowIso });
      if (error) throw error;

      // Best effort: Michal gets a mail about who answered. A mail problem never loses the saved answer.
      try {
        const { sendFeedbackMail } = await import("./client-feedback-mail.server");
        const sent = await sendFeedbackMail(checked.value);
        if (!sent) console.error("[SWEETBABY] client feedback mail was not sent");
      } catch (mailErr) {
        console.error("[SWEETBABY] client feedback mail failed", (mailErr as { message?: string } | null)?.message ?? "");
      }
      return { ok: true };
    } catch (e) {
      // No answers or personal data in the log.
      console.error("[SWEETBABY] client feedback save failed", (e as { code?: string } | null)?.code ?? "");
      return { ok: false, error: ERR_TEMP };
    }
  });

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

/** Admin role AND the option must be on: while it is off the results are not served either. */
async function assertAdminWithOption(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
  const { isSiteOptionOn } = await import("./site-options.server");
  if (!(await isSiteOptionOn(FEEDBACK_OPTION_KEY))) throw new Error("השאלון כבוי. אפשר להפעיל אותו במרכז האפשרויות.");
}

/** Admin: every answer, newest first (up to 1000). */
export const listClientFeedback = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ rows: StoredFeedback[] }> => {
    await assertAdminWithOption(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any)
      .from("app_settings")
      .select("key, value")
      .like("key", `${FEEDBACK_KEY_PREFIX}%`)
      .order("updated_at", { ascending: false })
      .limit(1000);
    if (error) throw new Error("לא הצלחתי לטעון את התשובות");
    const rows = (data ?? [])
      .map((r: { key: string; value: string | null }) => parseStored(r.key, r.value))
      .filter((r: StoredFeedback | null): r is StoredFeedback => r !== null);
    return { rows: sortNewestFirst(rows) };
  });

/** Admin: the "approved for publishing" flag. Only an answer whose author ticked the consent box can be approved. Feeds nothing yet. */
export const setFeedbackApproved = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), approved: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdminWithOption(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const key = feedbackKey(data.id);
    const { data: row, error } = await db.from("app_settings").select("value").eq("key", key).maybeSingle();
    if (error || !row) throw new Error(ERR_BAD);
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(row.value ?? "");
    } catch {
      throw new Error(ERR_BAD);
    }
    if (data.approved && json["consent"] !== true) throw new Error("אי אפשר לאשר פרסום בלי הסכמה של מי שענתה");
    json["approved"] = data.approved;
    const { error: upErr } = await db
      .from("app_settings")
      .update({ value: JSON.stringify(json), updated_at: new Date().toISOString() })
      .eq("key", key);
    if (upErr) throw new Error("השמירה נכשלה");
    return { ok: true as const, approved: data.approved };
  });

/** Admin: delete one answer. */
export const deleteClientFeedback = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdminWithOption(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).from("app_settings").delete().eq("key", feedbackKey(data.id));
    if (error) throw new Error("המחיקה נכשלה");
    return { ok: true as const };
  });
