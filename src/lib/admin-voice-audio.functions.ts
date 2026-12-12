import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  VOICE_AUDIO_EXT_KEY,
  VOICE_AUDIO_KEYS,
  VOICE_AUDIO_MODE_KEY,
  VOICE_AUDIO_PREFIX_KEY,
  VOICE_AUDIO_VOICE_KEY,
  parseVoiceAudioVoice,
  type VoiceAudioMode,
  type VoiceAudioVoice,
} from "@/lib/voice-audio";

// Admin controls for the recorded phone-bot phrases (src/lib/voice-audio.ts):
// which narrator (woman / man), the on/off/owner-only switch, the `f-` path
// format, and a one-click upload of the recordings from this site into the
// Yemot system (ivr2:/sbp_<key>.wav). Nothing here is spoken until the mode is
// switched from "off".

async function assertAdmin(supabase: any, userId: string) {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (!data?.some((r: any) => r.role === "admin")) throw new Error("אין הרשאת ניהול");
}

export type VoiceAudioSettings = {
  mode: VoiceAudioMode;
  voice: VoiceAudioVoice;
  prefix: string;
  ext: string;
  keys: string[];
};

export const getVoiceAudioSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<VoiceAudioSettings> => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("voice_bot_phrases")
      .select("key, value")
      .in("key", [VOICE_AUDIO_MODE_KEY, VOICE_AUDIO_VOICE_KEY, VOICE_AUDIO_PREFIX_KEY, VOICE_AUDIO_EXT_KEY]);
    if (error) throw new Error(error.message);
    const byKey = new Map<string, string>((data ?? []).map((r: any) => [r.key, String(r.value ?? "")]));
    const mode = byKey.get(VOICE_AUDIO_MODE_KEY);
    return {
      mode: mode === "owner" || mode === "on" ? mode : "off",
      voice: parseVoiceAudioVoice(byKey.get(VOICE_AUDIO_VOICE_KEY)),
      prefix: byKey.get(VOICE_AUDIO_PREFIX_KEY) ?? "",
      ext: byKey.get(VOICE_AUDIO_EXT_KEY) ?? "",
      keys: VOICE_AUDIO_KEYS,
    };
  });

export const setVoiceAudioSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        mode: z.enum(["off", "owner", "on"]),
        voice: z.enum(["female", "male", "alma", "maya"]),
        prefix: z.string().max(60).regex(/^[A-Za-z0-9_\-/]*$/, "תווים לא חוקיים בנתיב"),
        ext: z.string().max(10).regex(/^(\.[A-Za-z0-9]{1,6})?$/, "סיומת לא חוקית"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const now = new Date().toISOString();
    const { error } = await context.supabase.from("voice_bot_phrases").upsert(
      [
        { key: VOICE_AUDIO_MODE_KEY, value: data.mode, updated_at: now },
        { key: VOICE_AUDIO_VOICE_KEY, value: data.voice, updated_at: now },
        // Empty values are stored as a single space, then trimmed on read (the column may reject "").
        { key: VOICE_AUDIO_PREFIX_KEY, value: data.prefix || " ", updated_at: now },
        { key: VOICE_AUDIO_EXT_KEY, value: data.ext || " ", updated_at: now },
      ],
      { onConflict: "key" },
    );
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export type { VoiceAudioUploadResult } from "@/lib/voice-audio";

/**
 * Uploads ONE recording (taken from this site's own /voice-prompts/ folder) into the
 * Yemot system as ivr2:/<file>.wav with automatic audio conversion. One file per call
 * so a single request stays short; the admin screen loops over all keys.
 * The upload logic itself lives in voice-audio-upload.server.ts (shared with /api/voice-audio-upload).
 */
export const uploadVoiceAudioToYemot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ key: z.string().min(1).max(60), voice: z.enum(["female", "male", "alma", "maya"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { uploadVoiceRecording } = await import("@/lib/voice-audio-upload.server");
    return uploadVoiceRecording(data.key, data.voice);
  });
