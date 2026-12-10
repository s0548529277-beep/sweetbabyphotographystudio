// Recording a voice note / a short video right inside /admin/whatsapp (like WhatsApp and Telegram).
// WhatsApp's Cloud API accepts only these containers, so the browser must record straight into one of them:
//   voice  : audio/ogg (opus only), audio/mp4 (AAC), audio/aac, audio/mpeg, audio/amr
//   video  : video/mp4 (H.264 + AAC), video/3gpp
// What the browsers really record (checked in Chrome 158): mp4 WITHOUT an explicit codec is Opus-in-mp4, which WhatsApp
// probably refuses, so mp4 is only used when the browser says it can write AAC (mp4a.40.2). Firefox writes ogg/opus (what
// WhatsApp voice notes are). Chrome always writes webm/opus for audio: that is re-wrapped into an .ogg file in the browser
// (see webm-opus-to-ogg.ts), nothing is re-encoded. A video has no such shortcut: without H.264 + AAC the camera button is
// hidden (a video file can still be attached with the paperclip).
// Pure functions (the browser check is passed in), tested in whatsapp-recording.test.ts.

export type RecordKind = "audio" | "video";

// Order matters. ogg/opus is the format of WhatsApp's own voice notes; Chrome's webm/opus is re-wrapped into ogg (needsOggRemux).
// mp4 with AAC is LAST: a recording that Chrome made as audio/mp4 was refused by Meta with "Media upload error" on 2026-12-10
// (browsers write FRAGMENTED mp4, which WhatsApp does not take), so it is only a last resort for browsers with no ogg / webm.
export const AUDIO_MIME_CANDIDATES = [
  "audio/ogg;codecs=opus",
  "audio/webm;codecs=opus",
  "audio/mp4;codecs=mp4a.40.2",
];

export const VIDEO_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4;codecs=avc3,mp4a.40.2",
];

/** True when the recorded blob is webm/opus and must be re-wrapped into ogg/opus before WhatsApp gets it. */
export function needsOggRemux(mime: string): boolean {
  return baseMime(mime) === "audio/webm";
}

/** The first recording format the browser supports AND WhatsApp accepts, or null when there is none. */
export function pickRecordingMime(kind: RecordKind, isSupported: (mime: string) => boolean): string | null {
  const list = kind === "audio" ? AUDIO_MIME_CANDIDATES : VIDEO_MIME_CANDIDATES;
  for (const mime of list) {
    try {
      if (isSupported(mime)) return mime;
    } catch {
      // isTypeSupported can throw on odd strings in old browsers — treat as unsupported
    }
  }
  return null;
}

/** "audio/ogg;codecs=opus" -> "audio/ogg". */
export function baseMime(mime: string): string {
  return mime.split(";")[0].trim().toLowerCase();
}

/** The mime type of the file that is actually sent (a webm voice recording leaves as ogg). */
export function outgoingMime(mime: string): string {
  return needsOggRemux(mime) ? "audio/ogg" : baseMime(mime);
}

export function recordingExtension(mime: string): string {
  const m = outgoingMime(mime);
  if (m === "audio/ogg") return "ogg";
  if (m === "audio/mp4") return "m4a";
  if (m === "audio/aac") return "aac";
  if (m === "audio/mpeg") return "mp3";
  if (m === "video/3gpp") return "3gp";
  if (m === "video/mp4") return "mp4";
  return "bin";
}

/** Plain-ASCII file name, unique per minute: voice-20261209-2230.m4a / video-20261209-2231.mp4 */
export function recordingFileName(kind: RecordKind, mime: string, at: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}`;
  return `${kind === "audio" ? "voice" : "video"}-${stamp}.${recordingExtension(mime)}`;
}

/** 83 -> "1:23" */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Hard limits so a forgotten recording cannot grow past what WhatsApp takes (video 16MB, audio 16MB). */
export const MAX_AUDIO_SECONDS = 15 * 60;
export const MAX_VIDEO_SECONDS = 90;
