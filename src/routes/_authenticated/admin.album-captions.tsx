// Album captions library (/admin/album-captions): type a title + a line under it, pick an original style,
// download a transparent PNG to place in a printed album. Runs only in the browser; nothing is saved
// on the server (the last texts are kept in this browser for convenience).
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Download, Type, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPageHeader, AdminCard, AdminChips } from "@/components/admin/AdminUI";
import { requireAdminOption } from "@/lib/require-admin-option";
import {
  CAPTION_CATEGORIES,
  CAPTION_FONTS_URL,
  CAPTION_FONT_FACES,
  CAPTION_STYLES,
  captionFileName,
  renderCaption,
  type CaptionParams,
  type CaptionStyle,
} from "@/lib/album-captions";

export const Route = createFileRoute("/_authenticated/admin/album-captions")({
  beforeLoad: () => requireAdminOption("admin_album_captions"),
  component: AlbumCaptionsPage,
});

const STORE_KEY = "sb_album_captions_text";
type Bg = "checker" | "white" | "cream" | "dark";
const BG_CLASS: Record<Bg, string> = {
  checker: "",
  white: "bg-white",
  cream: "bg-[#f3ebdd]",
  dark: "bg-[#2b2724]",
};
const CHECKER = {
  backgroundImage:
    "linear-gradient(45deg,#e8e4df 25%,transparent 25%),linear-gradient(-45deg,#e8e4df 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e8e4df 75%),linear-gradient(-45deg,transparent 75%,#e8e4df 75%)",
  backgroundSize: "20px 20px",
  backgroundPosition: "0 0,0 10px,10px -10px,-10px 0",
  backgroundColor: "#f7f5f2",
};

function useCaptionFonts() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!document.querySelector(`link[data-caption-fonts]`)) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = CAPTION_FONTS_URL;
      l.dataset.captionFonts = "1";
      document.head.appendChild(l);
    }
    let alive = true;
    // Load the Hebrew subset of every face before drawing (canvas does not wait for web fonts by itself).
    Promise.allSettled(CAPTION_FONT_FACES.map((f) => document.fonts.load(f, "אבגדה abc 123"))).then(() => {
      if (alive) setReady(true);
    });
    const t = setTimeout(() => alive && setReady(true), 6000);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, []);
  return ready;
}

function loadStoredText(): { title: string; sub: string } {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (typeof v?.title === "string" && typeof v?.sub === "string") return v;
    }
  } catch {
    // browser storage can be blocked; fall back to the sample text
  }
  return { title: "הצילום הראשון", sub: "כסלו תשפ״ז" };
}

function downloadCanvas(canvas: HTMLCanvasElement, name: string) {
  canvas.toBlob((blob) => {
    if (!blob) {
      toast.error("לא הצלחנו ליצור את הקובץ");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, "image/png");
}

function AlbumCaptionsPage() {
  const fontsReady = useCaptionFonts();
  const [title, setTitle] = useState("הצילום הראשון");
  const [sub, setSub] = useState("כסלו תשפ״ז");
  const [cat, setCat] = useState<string>("all");
  const [selectedId, setSelectedId] = useState(CAPTION_STYLES[0].id);
  const [colors, setColors] = useState<Record<string, { color: string; accent: string }>>({});
  const [bg, setBg] = useState<Bg>("checker");
  const [scale, setScale] = useState(1);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ url: string; w: number; h: number } | null>(null);

  useEffect(() => {
    const v = loadStoredText();
    setTitle(v.title);
    setSub(v.sub);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ title, sub }));
    } catch {
      // ignore
    }
  }, [title, sub]);

  const style = CAPTION_STYLES.find((s) => s.id === selectedId) ?? CAPTION_STYLES[0];
  const paramsFor = (s: CaptionStyle): CaptionParams => ({
    title: title.trim(),
    sub: sub.trim(),
    color: colors[s.id]?.color ?? s.color,
    accent: colors[s.id]?.accent ?? s.accent,
  });

  const visible = useMemo(() => (cat === "all" ? CAPTION_STYLES : CAPTION_STYLES.filter((s) => s.cat === cat)), [cat]);

  // Thumbnails (small render), debounced while typing.
  useEffect(() => {
    if (!fontsReady) return;
    const t = setTimeout(() => {
      const next: Record<string, string> = {};
      for (const s of visible) {
        try {
          next[s.id] = renderCaption(s, paramsFor(s), 0.22).toDataURL("image/png");
        } catch {
          // a broken style must not break the page
        }
      }
      setThumbs((prev) => ({ ...prev, ...next }));
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontsReady, visible, title, sub, colors]);

  // Large preview of the chosen style.
  useEffect(() => {
    if (!fontsReady) return;
    const t = setTimeout(() => {
      const cv = renderCaption(style, paramsFor(style), 0.5);
      setPreview({ url: cv.toDataURL("image/png"), w: cv.width * 2, h: cv.height * 2 });
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontsReady, selectedId, title, sub, colors]);

  const download = () => {
    if (!title.trim()) {
      toast.error("כתבי כיתוב קודם");
      return;
    }
    const cv = renderCaption(style, paramsFor(style), scale);
    downloadCanvas(cv, captionFileName(style, paramsFor(style)));
    toast.success(`הורד PNG שקוף · ${cv.width}×${cv.height}`);
  };

  const setColor = (key: "color" | "accent", v: string) =>
    setColors((prev) => ({ ...prev, [style.id]: { color: prev[style.id]?.color ?? style.color, accent: prev[style.id]?.accent ?? style.accent, [key]: v } }));

  const chipItems = [
    { key: "all", label: "הכל", count: CAPTION_STYLES.length },
    ...CAPTION_CATEGORIES.map((c) => ({ key: c.id, label: c.label, count: CAPTION_STYLES.filter((s) => s.cat === c.id).length })),
  ];

  const bgStyle = bg === "checker" ? CHECKER : undefined;

  return (
    <div dir="rtl">
      <AdminPageHeader
        icon={Type}
        eyebrow="תמונות וגלריות"
        title="כיתובים לאלבום"
        description="כותבים כותרת ושורה מתחתיה, בוחרים עיצוב ומורידים PNG שקוף להנחה על עמוד באלבום."
      />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <AdminCard title="התצוגה">
            <div className={`grid min-h-[220px] place-items-center overflow-hidden rounded-2xl border border-primary/10 p-4 ${BG_CLASS[bg]}`} style={bgStyle}>
              {!fontsReady ? (
                <p className="text-sm text-muted-foreground">טוענת גופנים…</p>
              ) : preview ? (
                <img src={preview.url} alt={title} className="max-h-[320px] w-auto max-w-full" />
              ) : null}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>רקע לתצוגה בלבד:</span>
              {(["checker", "white", "cream", "dark"] as Bg[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBg(b)}
                  className={`rounded-full border px-3 py-1 ${bg === b ? "border-primary bg-primary text-primary-foreground" : "border-primary/10 bg-card"}`}
                >
                  {b === "checker" ? "שקוף" : b === "white" ? "לבן" : b === "cream" ? "קרם" : "כהה"}
                </button>
              ))}
            </div>
          </AdminCard>

          <AdminCard title="ספריית העיצובים">
            <AdminChips items={chipItems} value={cat} onChange={setCat} wrap />
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {visible.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`group overflow-hidden rounded-2xl border text-right transition ${
                    s.id === selectedId ? "border-primary ring-2 ring-primary/30" : "border-primary/10 hover:border-primary/40"
                  }`}
                >
                  <div className={`grid h-28 place-items-center p-2 ${BG_CLASS[bg]}`} style={bgStyle}>
                    {thumbs[s.id] ? <img src={thumbs[s.id]} alt="" className="max-h-full max-w-full" /> : <span className="text-xs text-muted-foreground">…</span>}
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-card px-3 py-2">
                    <span className="truncate text-sm">{s.name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{CAPTION_CATEGORIES.find((c) => c.id === s.cat)?.label}</span>
                  </div>
                </button>
              ))}
            </div>
          </AdminCard>
        </div>

        <div className="space-y-5 lg:sticky lg:top-4 lg:self-start">
          <AdminCard title="הטקסט">
            <label className="block text-sm">
              כותרת
              <Input className="mt-1 text-base" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="mt-3 block text-sm">
              שורה מתחת (לא חובה)
              <Input className="mt-1 text-base" value={sub} maxLength={80} onChange={(e) => setSub(e.target.value)} />
            </label>
            <p className="mt-2 text-xs text-muted-foreground">בעיצובי "תאריכים" השורה השנייה היא התאריך הגדול.</p>
          </AdminCard>

          <AdminCard title={`צבעים · ${style.name}`}>
            {style.fixedColors ? (
              <p className="text-sm text-muted-foreground">בעיצוב הזה הצבעים קבועים (גוון זהב).</p>
            ) : (
              <div className="flex flex-wrap gap-4">
                <label className="flex items-center gap-2 text-sm">
                  <input type="color" className="h-9 w-12 cursor-pointer rounded border border-primary/10" value={paramsFor(style).color} onChange={(e) => setColor("color", e.target.value)} />
                  צבע ראשי
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="color" className="h-9 w-12 cursor-pointer rounded border border-primary/10" value={paramsFor(style).accent} onChange={(e) => setColor("accent", e.target.value)} />
                  צבע משני
                </label>
                {colors[style.id] && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setColors((prev) => {
                        const n = { ...prev };
                        delete n[style.id];
                        return n;
                      })
                    }
                  >
                    <RotateCcw className="ml-1 h-4 w-4" /> צבעי ברירת מחדל
                  </Button>
                )}
              </div>
            )}
          </AdminCard>

          <AdminCard title="הורדה">
            <div className="flex flex-wrap gap-2 text-sm">
              {[
                { v: 0.75, l: "בינוני" },
                { v: 1, l: "גדול" },
                { v: 1.5, l: "גדול מאוד" },
              ].map((o) => (
                <button
                  key={o.v}
                  type="button"
                  onClick={() => setScale(o.v)}
                  className={`rounded-full border px-3 py-1 ${scale === o.v ? "border-primary bg-primary text-primary-foreground" : "border-primary/10 bg-card"}`}
                >
                  {o.l}
                </button>
              ))}
            </div>
            {preview && (
              <p className="mt-2 text-xs text-muted-foreground">
                בערך {Math.round(preview.w * scale)}×{Math.round(preview.h * scale)} פיקסלים, רקע שקוף.
              </p>
            )}
            <Button className="mt-3 w-full" onClick={download} disabled={!fontsReady}>
              <Download className="ml-2 h-4 w-4" /> הורדת PNG
            </Button>
          </AdminCard>
        </div>
      </div>
    </div>
  );
}
