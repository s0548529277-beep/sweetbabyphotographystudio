import { voiceAudioFileName, voiceAudioKeysFor, type VoiceAudioUploadResult, type VoiceAudioVoice } from "@/lib/voice-audio";

// Server-only helpers that move the recorded phone-bot phrases from this site's own /voice-prompts/ folder into the Yemot
// system (ivr2:/<file>.wav, automatic audio conversion) and list what Yemot holds. Shared by the admin button
// (admin-voice-audio.functions.ts) and the secret-protected route /api/voice-audio-upload (called by the database through pg_net).

const SITE_URL = "https://sweetbabyphoto.shop";
const YEMOT_API = "https://www.call2all.co.il/ym/api";

function yemotToken(): string | null {
  const systemNumber = process.env.YEMOT_SYSTEM_NUMBER;
  const password = process.env.YEMOT_SYSTEM_PASSWORD;
  if (!systemNumber || !password) return null;
  return `${systemNumber}:${password}`;
}

/** Uploads ONE recording. The multipart field name of the file is undocumented, so the likely ones are tried in turn. */
export async function uploadVoiceRecording(key: string, voice: VoiceAudioVoice): Promise<VoiceAudioUploadResult> {
  const fail = (message: string): VoiceAudioUploadResult => ({ ok: false, key, voice, message });
  if (!voiceAudioKeysFor(voice).includes(key)) return fail("מפתח לא מוכר, או שההקלטה הזו קיימת רק בקול של מאיה");
  const token = yemotToken();
  if (!token) return fail("חסרים פרטי ההתחברות לימות בהגדרות האתר");

  const file = voiceAudioFileName(key, voice);
  const src = await fetch(`${SITE_URL}/voice-prompts/${file}.wav`);
  if (!src.ok) return fail(`הקובץ לא נמצא באתר (${src.status}) — צריך לפרסם את האתר קודם`);
  const bytes = await src.arrayBuffer();

  const query = new URLSearchParams({ token, path: `ivr2:/${file}.wav`, convertAudio: "1" });
  let lastMessage = "לא התקבלה תשובה מימות";
  for (const field of ["file", "upload", "fileUpload"]) {
    try {
      const form = new FormData();
      form.append(field, new Blob([bytes], { type: "audio/wav" }), `${file}.wav`);
      const res = await fetch(`${YEMOT_API}/UploadFile?${query.toString()}`, { method: "POST", body: form });
      const json = (await res.json().catch(() => null)) as { responseStatus?: string; message?: string } | null;
      if (json?.responseStatus === "OK") return { ok: true, key, voice, message: "הועלה", field };
      lastMessage = json?.message ?? `HTTP ${res.status}`;
    } catch (e) {
      lastMessage = e instanceof Error ? e.message : String(e);
    }
  }
  return fail(`ימות לא קיבלה: ${lastMessage}`);
}

/** Lists the files at the Yemot root (ivr2:/) so an upload can be verified. Returns the raw JSON (trimmed) when its shape is unexpected. */
export async function listYemotRoot(): Promise<{ ok: boolean; names: string[]; files?: any[]; raw?: unknown; message?: string }> {
  const token = yemotToken();
  if (!token) return { ok: false, names: [], message: "חסרים פרטי ההתחברות לימות בהגדרות האתר" };
  try {
    const q = new URLSearchParams({ token, path: "ivr2:/" });
    const res = await fetch(`${YEMOT_API}/GetIVR2Dir?${q.toString()}`);
    const json = (await res.json().catch(() => null)) as any;
    const files: any[] = Array.isArray(json?.files) ? json.files : [];
    const names = files.map((f) => String(f?.name ?? "")).filter(Boolean);
    if (json?.responseStatus === "OK") return { ok: true, names, files };
    return { ok: false, names, raw: json, message: json?.message ?? `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, names: [], message: e instanceof Error ? e.message : String(e) };
  }
}
