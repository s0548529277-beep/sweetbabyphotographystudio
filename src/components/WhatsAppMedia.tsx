import { useRef, useState } from "react";
import { toSiteMediaUrl } from "@/lib/media-url";

/**
 * One file inside a WhatsApp conversation (admin /admin/whatsapp). Photos open large, videos play, voice notes and
 * audio play, PDFs and text files preview inside the page; every other type (Word, Excel, PowerPoint, ZIP...) shows a
 * card with its name and a download button. Files are served through the site's own /media proxy (NetFree-friendly).
 */
export type WhatsAppMediaProps = {
  url: string;
  type: "image" | "video" | "document" | "audio";
  filename: string | null;
  mime: string | null;
};

const PREVIEWABLE_DOC = /^(application\/pdf|text\/(plain|csv|html|xml)|application\/json)$/;

function extOf(name: string | null, url: string): string {
  const src = (name ?? url.split("?")[0]).toLowerCase();
  return src.match(/\.([a-z0-9]{1,8})$/)?.[1] ?? "";
}

function docIcon(ext: string): string {
  if (ext === "pdf") return "📕";
  if (["doc", "docx", "odt", "rtf", "txt"].includes(ext)) return "📝";
  if (["xls", "xlsx", "csv", "ods"].includes(ext)) return "📊";
  if (["ppt", "pptx"].includes(ext)) return "📽️";
  if (["zip", "rar", "7z"].includes(ext)) return "🗜️";
  if (ext === "vcf") return "👤";
  return "📎";
}

const SPEEDS = [1, 1.5, 2] as const;

/** A voice note / audio file that plays right inside the chat (native player: play, scrub, volume) + speed and a clear message when the file cannot be loaded. */
function VoiceNotePlayer({ src, filename }: { src: string; filename: string | null }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const speed = SPEEDS[speedIdx];

  function nextSpeed() {
    const i = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(i);
    if (ref.current) ref.current.playbackRate = SPEEDS[i];
  }

  return (
    <div className="mb-1 max-w-full" dir="ltr">
      {!failed ? (
        <div className="flex items-center gap-2">
          <audio
            key={attempt}
            ref={ref}
            src={src}
            controls
            preload="metadata"
            className="h-10 min-w-0 flex-1 max-w-full"
            onError={() => setFailed(true)}
            onPlay={() => {
              if (ref.current) ref.current.playbackRate = speed;
            }}
          />
          <button
            type="button"
            onClick={nextSpeed}
            className="shrink-0 rounded-full border border-current/20 px-2 py-1 text-[11px] font-semibold tabular-nums"
            title="מהירות השמעה"
            aria-label={`מהירות השמעה ${speed}`}
          >
            {speed}x
          </button>
        </div>
      ) : (
        <div dir="rtl" className="rounded-xl border border-current/15 bg-white/40 p-2 text-xs">
          <div className="font-medium">לא הצלחתי לטעון את ההקלטה להשמעה.</div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            <button
              type="button"
              className="underline"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              ניסיון נוסף
            </button>
            <a href={src} target="_blank" rel="noopener noreferrer" className="underline">
              פתיחה בלשונית חדשה
            </a>
          </div>
        </div>
      )}
      <a href={src} download={filename ?? undefined} dir="rtl" className="block text-[11px] underline mt-0.5">
        הורדת ההקלטה
      </a>
    </div>
  );
}

export function WhatsAppMedia({ url, type, filename, mime }: WhatsAppMediaProps) {
  const [open, setOpen] = useState(false);
  const src = toSiteMediaUrl(url);

  if (type === "image") {
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" className="block mb-1" title="פתיחת התמונה בגודל מלא">
        <img src={src} alt={filename ?? ""} className="rounded-xl max-h-64 max-w-full object-cover" />
      </a>
    );
  }
  if (type === "video") return <video src={src} controls preload="metadata" className="rounded-xl mb-1 max-h-64 max-w-full" />;
  if (type === "audio") return <VoiceNotePlayer src={src} filename={filename} />;

  const ext = extOf(filename, url);
  const name = filename || `קובץ${ext ? `.${ext}` : ""}`;
  const canPreview = !!mime && PREVIEWABLE_DOC.test(mime);
  return (
    <div className="mb-1 rounded-xl border border-current/15 bg-white/40 p-2.5 text-sm">
      <div className="flex items-center gap-2">
        <span className="text-xl leading-none">{docIcon(ext)}</span>
        <span className="font-medium break-all" dir="auto">
          {name}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 mt-1.5 text-xs">
        {canPreview && (
          <button type="button" className="underline" onClick={() => setOpen((v) => !v)}>
            {open ? "הסתרת התצוגה" : "צפייה כאן"}
          </button>
        )}
        <a href={src} target="_blank" rel="noopener noreferrer" className="underline">
          פתיחה בלשונית חדשה
        </a>
        <a href={src} download={name} className="underline">
          הורדה
        </a>
      </div>
      {open && canPreview && <iframe src={src} title={name} className="mt-2 w-full h-72 sm:h-80 rounded-lg bg-white" />}
    </div>
  );
}
