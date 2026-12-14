// The lifestyle-house video right after the studio video.
//  - useLifestyleHomeConfig(): the saved page content (public server function, cached), shared by the home pieces.
//  - useLifestyleReel(): the house video (src / poster), or null while the part "video" is off, nothing is configured or it failed to load.
//  - ReelSequence: the home-hero player. Plays the studio reel to its end, then the house video, then starts again. Exactly today's
//    behaviour (studio reel looping) whenever the house video is off / missing / not loaded in time.
//  - ReelModalPlayer: the "סרטון הסטודיו" dialog of /studio-rental: studio first, then the house, with two small tabs.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getLifestyleHome } from "@/lib/lifestyle-home.functions";
import { DEFAULT_LIFESTYLE_HOME, type LifestyleHomeConfig } from "@/lib/lifestyle-home";
import { useLifestyleOn } from "./LifestyleGate";

export const LIFESTYLE_CONFIG_QUERY_KEY = ["lifestyle-home"] as const;

/** The saved content merged with the defaults (the defaults while it loads). Fetched only when `enabled`. */
export function useLifestyleHomeConfig(enabled = true): { config: LifestyleHomeConfig; loaded: boolean } {
  const q = useQuery({
    queryKey: LIFESTYLE_CONFIG_QUERY_KEY,
    queryFn: () => getLifestyleHome(),
    enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  return { config: q.data ?? DEFAULT_LIFESTYLE_HOME, loaded: !!q.data };
}

export type LifestyleReelInfo = { src: string; poster: string; title: string };

/**
 * The house video, or null when it must not be shown (switch off, no address saved, or the file is not on the site).
 * A site-relative file is checked once with a HEAD request, so a missing file never shows a tab or an empty player.
 */
export function useLifestyleReel(): LifestyleReelInfo | null {
  const { on } = useLifestyleOn("video");
  const { config, loaded } = useLifestyleHomeConfig(on);
  const src = config.videoUrl;
  const needsProbe = on && loaded && src.startsWith("/");
  const probe = useQuery({
    queryKey: ["lifestyle-reel-probe", src],
    enabled: needsProbe,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      try {
        const r = await fetch(src, { method: "HEAD" });
        return r.ok && (r.headers.get("content-type") || "").startsWith("video/");
      } catch {
        return false;
      }
    },
  });
  if (!on || !loaded || !src) return null;
  if (src.startsWith("/") && probe.data !== true) return null;
  return { src, poster: config.videoPoster, title: config.videoTitle || "הצצה אל הסטודיו" };
}

type SeqProps = { studioSrc: string; className?: string };

/** Studio reel -> house video -> studio reel ... without a black flash; falls back to the plain studio loop. */
export function ReelSequence({ studioSrc, className = "absolute inset-0 w-full h-full object-cover" }: SeqProps) {
  const reel = useLifestyleReel();
  const [houseFailed, setHouseFailed] = useState(false);
  const [phase, setPhase] = useState<"studio" | "house">("studio");
  const [studioStarted, setStudioStarted] = useState(false);
  const studioRef = useRef<HTMLVideoElement>(null);
  const houseRef = useRef<HTMLVideoElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const houseOn = !!reel && !houseFailed;

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clearTimer, []);

  // The house video is fetched only once the studio reel is already playing, so the first paint (LCP) is exactly as before.
  useEffect(() => {
    if (houseOn && studioStarted) houseRef.current?.load();
  }, [houseOn, studioStarted]);

  // If the house video turns out to be unusable, go back to the plain studio loop (also when the studio reel had already ended).
  useEffect(() => {
    if (houseOn) return;
    clearTimer();
    setPhase("studio");
    const s = studioRef.current;
    if (s && s.ended) {
      s.currentTime = 0;
      void s.play().catch(() => {});
    }
  }, [houseOn]);

  const backToStudio = () => {
    clearTimer();
    setPhase("studio");
    const s = studioRef.current;
    if (!s) return;
    s.currentTime = 0;
    void s.play().catch(() => {});
  };

  const onStudioEnded = () => {
    const h = houseRef.current;
    if (!houseOn || !h) return backToStudio();
    h.currentTime = 0;
    // Switch only once the house video really plays (onPlaying below); if it does not start in a few seconds, keep the studio reel.
    timer.current = setTimeout(() => {
      h.pause();
      backToStudio();
    }, 4000);
    void h.play().catch(() => backToStudio());
  };

  return (
    <>
      <video
        ref={studioRef}
        src={studioSrc}
        autoPlay
        muted
        loop={!houseOn}
        playsInline
        preload="auto"
        className={className}
        onPlaying={() => setStudioStarted(true)}
        onEnded={onStudioEnded}
      />
      {houseOn && reel && (
        <video
          ref={houseRef}
          src={reel.src}
          poster={reel.poster || undefined}
          muted
          playsInline
          preload="none"
          aria-label={reel.title}
          className={`${className} transition-opacity duration-700 ${phase === "house" ? "opacity-100" : "opacity-0 pointer-events-none"}`}
          onPlaying={() => {
            clearTimer();
            setPhase("house");
          }}
          onEnded={backToStudio}
          onError={() => setHouseFailed(true)}
        />
      )}
    </>
  );
}

/** The studio-video dialog: the studio reel, then (when on) the house video, with two small tabs to jump between them. */
export function ReelModalPlayer({ studioSrc }: { studioSrc: string }) {
  const reel = useLifestyleReel();
  const [which, setWhich] = useState<"studio" | "house">("studio");
  const [failed, setFailed] = useState(false);
  const houseOn = !!reel && !failed;
  const src = which === "house" && houseOn && reel ? reel.src : studioSrc;
  const tab = (id: "studio" | "house", label: string) => (
    <button
      type="button"
      onClick={() => setWhich(id)}
      aria-pressed={which === id}
      className={`h-9 px-5 rounded-full text-sm font-semibold transition-colors ${
        which === id ? "bg-white text-[#2d3d2b]" : "bg-white/15 text-white hover:bg-white/25"
      }`}
    >
      {label}
    </button>
  );
  return (
    <>
      <video
        key={which === "house" && houseOn ? "house" : "studio"}
        src={src}
        poster={which === "house" && houseOn ? reel?.poster || undefined : undefined}
        controls
        autoPlay
        playsInline
        className="w-full max-h-[80vh] rounded-2xl bg-black"
        onEnded={() => {
          if (which === "studio" && houseOn) setWhich("house");
        }}
        onError={() => {
          if (which === "house") {
            setFailed(true);
            setWhich("studio");
          }
        }}
      />
      {houseOn && (
        <div className="mt-3 flex items-center justify-center gap-2" dir="rtl">
          {tab("studio", "הסטודיו הקלאסי")}
          {tab("house", "סטודיו לייפסטייל")}
        </div>
      )}
    </>
  );
}
