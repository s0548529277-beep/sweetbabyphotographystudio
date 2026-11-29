import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  VOICE_AUDIO_EXT_KEY,
  VOICE_AUDIO_KEYS,
  VOICE_AUDIO_MODE_KEY,
  VOICE_AUDIO_PREFIX_KEY,
  VOICE_AUDIO_VOICE_KEY,
  voiceAudioFileName,
  type VoiceAudioMode,
  type VoiceAudioVoice,
} from "@/lib/voice-audio";

// Admin controls for the recorded phone-bot phrases (src/lib/voice-audio.ts):
// which narrator (woman / man), the on/off/owner-only switch, the `f-` path
// format, and a one-click upload of the recordings from this site into the
// Yemot system (ivr2:/sbp_<key>.wav). Nothing here is spoken until the mode is
// switched from "off".

const SITE_URL = "https://sweetbabyphoto.shop";
const YEMOT_UPLOAD_URL = "https://www.call2all.co.il/ym/api/UploadFile";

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
      voice: byKey.get(VOICE_AUDIO_VOICE_KEY) === "male" ? "male" : "female",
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
        voice: z.enum(["female", "male"]),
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

export type VoiceAudioUploadResult = { ok: boolean; key: string; voice: VoiceAudioVoice; message: string };

/**
 * Uploads ONE recording (taken from this site's own /voice-prompts/ folder) into the
 * Yemot system as ivr2:/<file>.wav with automatic audio conversion. One file per call
 * so a single request stays short; the admin screen loops over all keys.
 */
export const uploadVoiceAudioToYemot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ key: z.string().min(1).max(60), voice: z.enum(["female", "male"]) }).parse(d))
  .handler(async ({ data, context }): Promise<VoiceAudioUploadResult> => {
    await assertAdmin(context.supabase, context.userId);
    const fail = (message: string): VoiceAudioUploadResult => ({ ok: false, key: data.key, voice: data.voice, message });
    if (!VOICE_AUDIO_KEYS.includes(data.key)) return fail("מפתח לא מוכר");
    const systemNumber = process.env.YEMOT_SYSTEM_NUMBER;
    const password = process.env.YEMOT_SYSTEM_PASSWORD;
    if (!systemNumber || !password) return fail("חסרים פרטי ההתחברות לימות בהגדרות האתר");

    const file = voiceAudioFileName(data.key, data.voice);
    const src = await fetch(`${SITE_URL}/voice-prompts/${file}.wav`);
    if (!src.ok) return fail(`הקובץ לא נמצא באתר (${src.status}) — צריך לפרסם את האתר קודם`);
    const bytes = await src.arrayBuffer();

    const query = new URLSearchParams({ token: `${systemNumber}:${password}`, path: `ivr2:/${file}.wav`, convertAudio: "1" });
    let lastMessage = "לא התקבלה תשובה מימות";
    // The multipart field name of the file isn't documented anywhere we could verify — try the likely ones.
    for (const field of ["file", "upload", "fileUpload"]) {
      try {
        const form = new FormData();
        form.append(field, new Blob([bytes], { type: "audio/wav" }), `${file}.wav`);
        const res = await fetch(`${YEMOT_UPLOAD_URL}?${query.toString()}`, { method: "POST", body: form });
        const json = (await res.json().catch(() => null)) as { responseStatus?: string; message?: string } | null;
        if (json?.responseStatus === "OK") return { ok: true, key: data.key, voice: data.voice, message: "הועלה" };
        lastMessage = json?.message ?? `HTTP ${res.status}`;
      } catch (e) {
        lastMessage = e instanceof Error ? e.message : String(e);
      }
    }
    return fail(`ימות לא קיבלה: ${lastMessage}`);
  });
