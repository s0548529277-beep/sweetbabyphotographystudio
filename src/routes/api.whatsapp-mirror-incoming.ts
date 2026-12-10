import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import {
  CLAIM_KEEP_MS,
  CLAIM_PREFIX,
  cleanBody,
  claimKey,
  decideMirrorAnswer,
  isDuplicateKeyError,
  typeOfRow,
  type MirrorRow,
} from "@/lib/whatsapp-mirror-incoming";

// The studio answers WhatsApp for BOTH sites (owner, 2026-12-10: only the studio bot answers, and it tells studio / photography /
// personal conversations apart). The 053 line's webhook points to the photographer project, so an incoming message reaches the
// studio only as a row of `whatsapp_messages`, mirrored by `apply_remote_whatsapp_message` (migration 0057). A pg_net hook from that
// function calls this route once per NEW incoming row; the route reads the row and runs the same bot the studio webhook used to run.
//
// POST body: { id: <whatsapp_messages.id>, dryRun?: boolean }. Header `x-cron-secret` must equal app_settings.email_drafts_cron_secret
// (same secret as /api/run-email-drafts). `dryRun` returns only the decision (and the kind saved for that phone earlier); it calls no AI,
// claims nothing and sends nothing.
//
// Rules (src/lib/whatsapp-mirror-incoming.ts): an incoming row, not older than 10 minutes, on the 053 line, from a known phone, with no
// reply after it, no message from Michal / a handoff in the last 24 hours, the option `whatsapp_bot` on, and never answered twice (an
// atomic claim: an INSERT into app_settings with a key per message, which fails on the second call).
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const ROW_COLUMNS =
  "id, direction, phone, body, media_type, media_url, media_mime, media_filename, media_summary, wa_message_id, business_phone, contact_name, created_at";

export const Route = createFileRoute("/api/whatsapp-mirror-incoming")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const given = request.headers.get("x-cron-secret") ?? "";
        const { data: secretRow } = await db.from("app_settings").select("value").eq("key", "email_drafts_cron_secret").maybeSingle();
        if (!sameSecret(given, String(secretRow?.value ?? ""))) return json(401, { error: "unauthorized" });

        let payload: { id?: unknown; dryRun?: unknown; summaryOnly?: unknown } = {};
        try {
          payload = await request.json();
        } catch {
          return json(400, { error: "bad json" });
        }
        const id = typeof payload.id === "string" ? payload.id.trim() : "";
        const dryRun = payload.dryRun === true;
        if (!id) return json(400, { error: "missing id" });

        const started = Date.now();
        try {
          const now = new Date();
          const { data: row, error: rowError } = await db.from("whatsapp_messages").select(ROW_COLUMNS).eq("id", id).maybeSingle();
          if (rowError) throw rowError;
          const message = (row ?? null) as MirrorRow | null;

          // Only the text of the file (a transcript / a description), for ANY age of an incoming file row: no bot, no claim, nothing is
          // sent. Used to fill the text of messages that arrived before this existed and to see why a reading failed.
          if (payload.summaryOnly === true) {
            if (!message || message.direction !== "in" || !["image", "video", "audio", "document"].includes(typeOfRow(message))) {
              return json(200, { ok: true, summaryOnly: true, summary: null, reason: "not an incoming file" });
            }
            const { ensureMediaSummary } = await import("@/lib/whatsapp-media-summary.server");
            const summary = await ensureMediaSummary(db, message as any, { timeoutMs: 50_000 });
            let lastError: string | null = null;
            if (!summary) {
              const { data: errRow } = await db.from("app_settings").select("value").eq("key", "whatsapp_media_summary_last_error").maybeSingle();
              lastError = errRow?.value ? String(errRow.value) : null;
            }
            return json(200, { ok: true, summaryOnly: true, summary, lastError, ms: Date.now() - started });
          }

          // Text of the file, made as soon as it arrives (a transcript for a voice note, a description for a photo / video /
          // document) and saved on the row for the phone line, the admin screen and the bots. It does not depend on whether the
          // bot answers, so a conversation the bot stays silent on (personal) still gets its text. A dry run calls no AI.
          if (
            !dryRun &&
            message &&
            message.direction === "in" &&
            message.created_at &&
            now.getTime() - new Date(message.created_at).getTime() < 10 * 60 * 1000 &&
            ["image", "video", "audio", "document"].includes(typeOfRow(message))
          ) {
            try {
              const { ensureMediaSummary } = await import("@/lib/whatsapp-media-summary.server");
              await ensureMediaSummary(db, message as any);
            } catch (e) {
              console.error("[SWEETBABY] mirror: media summary failed", e);
            }
          }

          // Outgoing rows of this phone from the last 24 hours: "was it answered already" and "is Michal in the conversation".
          let outRows: Array<{ created_at: string | null; status: string | null; sent_by: string | null }> = [];
          if (message?.phone) {
            const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
            const { data: outs } = await db
              .from("whatsapp_messages")
              .select("created_at, status, sent_by")
              .eq("direction", "out")
              .eq("phone", message.phone)
              .gte("created_at", since)
              .order("created_at", { ascending: false })
              .limit(60);
            outRows = Array.isArray(outs) ? outs : [];
          }

          const { isSiteOptionOn } = await import("@/lib/site-options.server");
          const botOptionOn = await isSiteOptionOn("whatsapp_bot");

          // A dry run also looks at the claim (without taking it); a real run takes it only after the cheap rules passed.
          let alreadyHandled = false;
          if (dryRun && message) {
            const { data: claimed } = await db.from("app_settings").select("key").eq("key", claimKey(id)).maybeSingle();
            alreadyHandled = !!claimed;
          }

          const decision = decideMirrorAnswer(message, { outRows, botOptionOn, alreadyHandled, now });

          // The kind saved for this phone from earlier turns (information only; this turn may change it).
          let savedKind: string | null = null;
          if (message?.phone) {
            try {
              const { KIND_STATE_KEY, kindOfPhone, parseKindState } = await import("@/lib/whatsapp-conversation-kind");
              const { data: kindRow } = await db.from("app_settings").select("value").eq("key", KIND_STATE_KEY).maybeSingle();
              savedKind = kindOfPhone(parseKindState(kindRow?.value), message.phone);
            } catch {
              savedKind = null;
            }
          }

          if (!decision.answer || dryRun) {
            return json(200, {
              ok: true,
              dryRun,
              decision: decision.answer ? { answer: true } : { answer: false, reason: decision.reason },
              type: decision.type ?? null,
              savedKind,
              ms: Date.now() - started,
            });
          }

          // Atomic claim: the second call for the same message hits the primary key and stops here.
          const { error: claimError } = await db
            .from("app_settings")
            .insert({ key: claimKey(id), value: "1", updated_at: now.toISOString() });
          if (claimError) {
            if (isDuplicateKeyError(claimError)) {
              return json(200, { ok: true, dryRun, decision: { answer: false, reason: "already_handled" }, type: decision.type, savedKind, ms: Date.now() - started });
            }
            throw claimError;
          }
          // Old claims are not needed any more (best effort).
          try {
            await db
              .from("app_settings")
              .delete()
              .like("key", `${CLAIM_PREFIX}%`)
              .lt("updated_at", new Date(now.getTime() - CLAIM_KEEP_MS).toISOString());
          } catch {
            /* ignore */
          }

          const { runWhatsAppBotReply, runWhatsAppNonTextReply } = await import("@/lib/whatsapp-bot.server");
          const phone = String(message!.phone);
          const contactName = message!.contact_name ?? null;
          const type = typeOfRow(message!);
          const text = cleanBody(message!.body);
          if (type === "text") {
            await runWhatsAppBotReply(phone, contactName, text);
          } else if (type === "location" || type === "contacts") {
            await runWhatsAppNonTextReply(phone, contactName, type, null, null);
          } else {
            await runWhatsAppNonTextReply(
              phone,
              contactName,
              type,
              text || null,
              message!.media_url
                ? {
                    url: message!.media_url,
                    mime: message!.media_mime ?? "",
                    filename: message!.media_filename ?? null,
                    size: null,
                    wamid: message!.wa_message_id ?? null,
                  }
                : null,
            );
          }

          // The kind the bot decided on this turn (it saves it by itself, best effort).
          let kind: string | null = null;
          try {
            const { KIND_STATE_KEY, kindOfPhone, parseKindState } = await import("@/lib/whatsapp-conversation-kind");
            const { data: kindRow } = await db.from("app_settings").select("value").eq("key", KIND_STATE_KEY).maybeSingle();
            kind = kindOfPhone(parseKindState(kindRow?.value), phone);
          } catch {
            kind = null;
          }
          return json(200, { ok: true, dryRun: false, decision: { answer: true }, type, kind, ms: Date.now() - started });
        } catch (e: any) {
          console.error("[SWEETBABY] whatsapp-mirror-incoming failed", e);
          return json(500, { ok: false, error: String(e?.message ?? e).slice(0, 300), ms: Date.now() - started });
        }
      },
    },
  },
});
