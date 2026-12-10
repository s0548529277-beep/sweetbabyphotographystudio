// Records a voice note or a short video right in the browser and hands the finished file to the chat for sending
// (like WhatsApp / Telegram: record, listen / watch, then send or discard). Formats are chosen so WhatsApp accepts the file
// (see whatsapp-recording.ts); a browser that cannot record such a file does not show the buttons at all.
import { hebrewSendError } from "@/lib/whatsapp-errors";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Send, Square, Trash2, Mic, Video as VideoIcon, RotateCcw } from "lucide-react";
import {
  MAX_AUDIO_SECONDS,
  MAX_VIDEO_SECONDS,
  formatDuration,
  needsOggRemux,
  outgoingMime,
  pickRecordingMime,
  recordingFileName,
  type RecordKind,
} from "@/lib/whatsapp-recording";
import { webmOpusToOgg } from "@/lib/webm-opus-to-ogg";

/** What this browser can record for WhatsApp: the exact mime type to ask for, or null (button hidden). */
export function useRecordingSupport(): { audio: string | null; video: string | null } {
  const [support, setSupport] = useState<{ audio: string | null; video: string | null }>({ audio: null, video: null });
  useEffect(() => {
    if (typeof window === "undefined" || typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return;
    const ok = (m: string) => MediaRecorder.isTypeSupported(m);
    setSupport({ audio: pickRecordingMime("audio", ok), video: pickRecordingMime("video", ok) });
  }, []);
  return support;
}

type Phase = "starting" | "recording" | "review" | "converting";

export function WhatsAppRecorder({
  kind,
  mime,
  onSend,
  onClose,
}: {
  kind: RecordKind;
  /** The recording format from useRecordingSupport. */
  mime: string;
  /** Receives the finished file; the parent uploads and sends it. Resolves when the send is done. */
  onSend: (file: File) => Promise<void>;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("starting");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [preview, setPreview] = useState<{ url: string; file: File } | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const cancelledRef = useRef(false);
  const limit = kind === "audio" ? MAX_AUDIO_SECONDS : MAX_VIDEO_SECONDS;

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const finish = useCallback(async () => {
    stopTracks();
    if (cancelledRef.current) return;
    setPhase("converting");
    try {
      let blob = new Blob(chunksRef.current, { type: mime });
      let outMime = outgoingMime(mime);
      if (needsOggRemux(mime)) {
        const ogg = webmOpusToOgg(new Uint8Array(await blob.arrayBuffer()));
        blob = new Blob([ogg as BlobPart], { type: "audio/ogg" });
        outMime = "audio/ogg";
      }
      if (blob.size < 500) throw new Error("ההקלטה ריקה");
      const file = new File([blob], recordingFileName(kind, mime), { type: outMime });
      setPreview({ url: URL.createObjectURL(file), file });
      setPhase("review");
    } catch (e: any) {
      setError(hebrewSendError(e, "ההקלטה נכשלה"));
      setPhase("review");
    }
  }, [kind, mime]);

  const start = useCallback(async () => {
    setError(null);
    setSeconds(0);
    setPreview(null);
    chunksRef.current = [];
    cancelledRef.current = false;
    setPhase("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        kind === "audio" ? { audio: true } : { audio: true, video: { facingMode: "user", width: { ideal: 720 }, height: { ideal: 720 } } },
      );
      streamRef.current = stream;
      if (kind === "video" && liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        liveVideoRef.current.play().catch(() => {});
      }
      const rec = new MediaRecorder(stream, { mimeType: mime });
      recRef.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      rec.onstop = () => void finish();
      rec.start(1000);
      setPhase("recording");
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(s);
        if (s >= limit && recRef.current?.state === "recording") recRef.current.stop();
      }, 250);
    } catch (e: any) {
      stopTracks();
      setError(
        e?.name === "NotAllowedError"
          ? "הדפדפן חסם את המיקרופון / המצלמה. אפשר להתיר בסמל הנעילה שליד כתובת האתר."
          : e?.name === "NotFoundError"
            ? "לא נמצא מיקרופון או מצלמה במכשיר הזה."
            : hebrewSendError(e, "לא הצלחתי להתחיל הקלטה"),
      );
      setPhase("review");
    }
  }, [finish, kind, limit, mime]);

  useEffect(() => {
    void start();
    return () => {
      cancelledRef.current = true;
      if (recRef.current?.state === "recording") recRef.current.stop();
      stopTracks();
    };
    // start once when the panel opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview.url);
  }, [preview]);

  const stop = () => {
    if (recRef.current?.state === "recording") recRef.current.stop();
  };
  const discard = () => {
    cancelledRef.current = true;
    if (recRef.current?.state === "recording") recRef.current.stop();
    stopTracks();
    onClose();
  };
  const send = async () => {
    if (!preview) return;
    setSending(true);
    try {
      await onSend(preview.file);
      onClose();
    } catch {
      // the parent already showed the reason; the recording stays so she can try again
    } finally {
      setSending(false);
    }
  };

  const Icon = kind === "audio" ? Mic : VideoIcon;
  return (
    <div className="shrink-0 border-t border-[#e6dccd] bg-[#f1ebe2] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" dir="rtl">
      {kind === "video" && (phase === "starting" || phase === "recording") && (
        <video ref={liveVideoRef} muted playsInline className="mx-auto mb-2 max-h-56 w-full max-w-xs rounded-2xl bg-black object-cover" />
      )}
      {phase === "review" && preview && !error &&
        (kind === "audio" ? (
          <audio src={preview.url} controls className="mb-2 w-full" />
        ) : (
          <video src={preview.url} controls playsInline className="mx-auto mb-2 max-h-56 w-full max-w-xs rounded-2xl bg-black" />
        ))}
      {error && <p className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-900">{error}</p>}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={discard}
          aria-label="ביטול ההקלטה"
          title="ביטול"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-destructive hover:bg-destructive/10"
        >
          <Trash2 className="h-5 w-5" />
        </button>

        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 text-sm text-[#3e3029]">
          {phase === "starting" && (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> מתחילה…
            </>
          )}
          {phase === "recording" && (
            <>
              <span className="h-3 w-3 animate-pulse rounded-full bg-red-600" aria-hidden />
              <span className="font-mono tabular-nums" dir="ltr">
                {formatDuration(seconds)} / {formatDuration(limit)}
              </span>
              <span className="hidden text-xs text-muted-foreground sm:inline">{kind === "audio" ? "מקליטה הקלטה קולית" : "מצלמת סרטון"}</span>
            </>
          )}
          {phase === "converting" && (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> מכינה את הקובץ…
            </>
          )}
          {phase === "review" && preview && !error && (
            <span className="inline-flex items-center gap-1.5">
              <Icon className="h-4 w-4" /> <span dir="ltr">{formatDuration(seconds)}</span> · מוכן לשליחה
            </span>
          )}
        </div>

        {phase === "recording" && (
          <button
            type="button"
            onClick={stop}
            aria-label="עצירת ההקלטה"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-red-600 text-white"
          >
            <Square className="h-4 w-4 fill-current" />
          </button>
        )}
        {phase === "review" && (
          <>
            <button
              type="button"
              onClick={() => void start()}
              disabled={sending}
              aria-label="הקלטה מחדש"
              title="הקלטה מחדש"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#7a6b60] hover:bg-black/5 disabled:opacity-50"
            >
              <RotateCcw className="h-5 w-5" />
            </button>
            {preview && !error && (
              <button
                type="button"
                onClick={send}
                disabled={sending}
                aria-label="שליחה"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#7a5a44] text-white disabled:opacity-50"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
