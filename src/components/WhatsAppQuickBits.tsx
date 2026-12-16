// Small shared pieces of the ready-made WhatsApp buttons screens (the picker and the manager): the state query, the thumbnail of a
// button and the icon of each kind. Presentation only: every rule is in src/lib/whatsapp-quick-buttons.ts.
import { useQuery } from "@tanstack/react-query";
import { Image as ImageIcon, Images, Link2, MessageSquareText, Play } from "lucide-react";
import { getQuickButtons } from "@/lib/whatsapp-quick-buttons.functions";
import { buttonPreview, type PreviewSources, type QuickButton, type QuickKind } from "@/lib/whatsapp-quick-buttons";

export const QUICK_BUTTONS_QUERY_KEY = ["whatsapp-quick-buttons"] as const;

/** The list of buttons with thumbnails and category counts (admin only). Loads only while `enabled`. */
export function useQuickButtonsState(enabled: boolean) {
  return useQuery({
    queryKey: QUICK_BUTTONS_QUERY_KEY,
    queryFn: () => getQuickButtons(),
    enabled,
    staleTime: 30_000,
    retry: 1,
  });
}

export function QuickKindIcon({ kind, className }: { kind: QuickKind; className?: string }) {
  const Icon = kind === "image" ? ImageIcon : kind === "photos" ? Images : kind === "video" ? Play : kind === "link" ? Link2 : MessageSquareText;
  return <Icon className={className ?? "h-5 w-5"} aria-hidden />;
}

/** The picture of a button (its image, its first photo or the first photo of its category), or an icon when it has none. */
export function QuickThumb({
  button,
  sources,
  className = "",
  fit = "cover",
}: {
  button: QuickButton;
  sources: PreviewSources;
  className?: string;
  fit?: "cover" | "contain";
}) {
  const src = buttonPreview(button, sources);
  return (
    <div className={`relative overflow-hidden bg-[#efe4d3] flex items-center justify-center text-[#7a5a44] ${className}`}>
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className={`h-full w-full ${fit === "cover" ? "object-cover object-top" : "object-contain"}`}
        />
      ) : (
        <QuickKindIcon kind={button.kind} className="h-7 w-7 opacity-80" />
      )}
      {button.kind === "video" && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/20 text-white" aria-hidden>
          <Play className="h-7 w-7 fill-white" />
        </span>
      )}
    </div>
  );
}

/** A photo-sized square for a MediaRef list (the editor's own-photos strip). */
export function MediaThumb({ src, className = "" }: { src: string | null; className?: string }) {
  return (
    <div className={`overflow-hidden bg-[#efe4d3] flex items-center justify-center text-[#7a5a44] ${className}`}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" /> : <ImageIcon className="h-5 w-5 opacity-70" aria-hidden />}
    </div>
  );
}
