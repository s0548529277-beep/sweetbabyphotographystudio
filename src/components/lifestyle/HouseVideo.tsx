// The lifestyle video of the house. Shown only when the file really exists: a same-site file is checked first (HEAD), and a
// load error hides the section again, so a missing file never leaves an empty player on the page.
import { useEffect, useState } from "react";

export function HouseVideo({ url, poster, title }: { url: string; poster: string; title: string }) {
  const [ok, setOk] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ratio, setRatio] = useState(16 / 9);

  useEffect(() => {
    setFailed(false);
    if (!url) {
      setOk(false);
      return;
    }
    if (!url.startsWith("/")) {
      setOk(true); // an external address cannot be probed; the player hides itself on a load error
      return;
    }
    let alive = true;
    fetch(url, { method: "HEAD" })
      .then((r) => {
        if (!alive) return;
        const type = r.headers.get("content-type") ?? "";
        setOk(r.ok && type.startsWith("video/"));
      })
      .catch(() => alive && setOk(false));
    return () => {
      alive = false;
    };
  }, [url]);

  if (!url || !ok || failed) return null;
  const portrait = ratio < 0.9;

  return (
    <section className="bg-[var(--h-cream)] py-16 md:py-28" aria-labelledby="house-video-title">
      <div className={`mx-auto grid w-full max-w-[1320px] gap-8 px-6 md:px-10 ${portrait ? "lg:grid-cols-12 lg:items-center lg:gap-14" : ""}`}>
        <h2
          id="house-video-title"
          className={`text-balance text-[clamp(2.1rem,4.6vw,3.8rem)] font-light leading-[1.04] tracking-[-0.01em] ${portrait ? "lg:col-span-6" : "max-w-[760px]"}`}
        >
          {title}
        </h2>
        <div className={portrait ? "lg:col-span-6 lg:justify-self-center" : ""}>
          <div
            className="mx-auto overflow-hidden bg-[var(--h-ink)]"
            style={{ aspectRatio: String(ratio), maxWidth: portrait ? "380px" : "1080px", width: "100%" }}
          >
            <video
              src={poster ? url : `${url}#t=0.1`}
              poster={poster || undefined}
              controls
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth && v.videoHeight) setRatio(v.videoWidth / v.videoHeight);
              }}
              onError={() => setFailed(true)}
              className="h-full w-full object-contain"
              aria-label={title}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
