import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

// Secret-protected twin of the admin button "העלאת קול" (/admin/voice-bot-text): uploads the recorded phone-bot phrases from
// /voice-prompts/ into the Yemot system, or lists what Yemot holds. Meant to be called from the database through pg_net, so
// the 42 files can be moved without anyone being logged in to the admin. Header `x-cron-secret` must equal
// app_settings.voice_audio_upload_secret (admin-only table, generated in the database, never stored in git).
//
// Body (JSON): { action: "upload", voice: "female" | "male" | "alma" | "maya", keys?: string[] }  -> uploads those keys (all keys when omitted)
//              { action: "list" }                                               -> names of the files at the Yemot root
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const Route = createFileRoute("/api/voice-audio-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const given = request.headers.get("x-cron-secret") ?? "";
        const { data } = await db.from("app_settings").select("value").eq("key", "voice_audio_upload_secret").maybeSingle();
        if (!sameSecret(given, String(data?.value ?? ""))) return json(401, { error: "unauthorized" });

        const started = Date.now();
        const body = (await request.json().catch(() => ({}))) as { action?: string; voice?: string; keys?: unknown };
        try {
          const { uploadVoiceRecording, listYemotRoot } = await import("@/lib/voice-audio-upload.server");
          if (body.action === "list") {
            const r = await listYemotRoot();
            const mine = r.names.filter((n) => n.startsWith("sbp_"));
            // Verification aid (2026-11-30): the file objects exactly as Yemot returns them for a few of ours (size / date
          // fields show whether an upload REPLACED a file) and what else sits at the root.
          const files = (r.files ?? []) as any[];
          const sample = files.filter((f) => ["sbp_greeting.wav", "sbp_m_greeting.wav", "sbp_a_greeting.wav", "sbp_my_greeting.wav", "sbp_no_choice.wav", "sbp_menu_prompt_dtmf.wav"].includes(String(f?.name)));
          const others = r.names.filter((n) => !n.startsWith("sbp_"));
          return json(200, { ok: r.ok, total: r.names.length, sbp: mine, sample, otherCount: others.length, others: others.slice(0, 30), message: r.message ?? null, raw: r.raw ?? null, ms: Date.now() - started });
          }
          if (body.action !== "upload") return json(400, { error: "action must be upload or list" });
          const { voiceAudioKeysFor, parseVoiceAudioVoice } = await import("@/lib/voice-audio");
          const voice = parseVoiceAudioVoice(body.voice);
          const known = voiceAudioKeysFor(voice);
          const keys = Array.isArray(body.keys) ? body.keys.map(String).filter((k) => known.includes(k)) : known;
          const results: { key: string; ok: boolean; message: string; field?: string }[] = [];
          // Sequential on purpose: one file at a time keeps the request small and the order predictable.
          for (const key of keys) {
            const r = await uploadVoiceRecording(key, voice);
            results.push({ key: r.key, ok: r.ok, message: r.message, field: r.field });
            if (Date.now() - started > 80_000) break; // leave time for the answer; the caller can ask for the rest
          }
          return json(200, {
            ok: results.every((r) => r.ok),
            voice,
            done: results.length,
            requested: keys.length,
            uploaded: results.filter((r) => r.ok).length,
            failed: results.filter((r) => !r.ok),
            field: results.find((r) => r.ok)?.field ?? null,
            ms: Date.now() - started,
          });
        } catch (e: any) {
          console.error("[SWEETBABY] voice-audio-upload failed", e);
          return json(500, { ok: false, error: String(e?.message ?? e).slice(0, 200), ms: Date.now() - started });
        }
      },
    },
  },
});
